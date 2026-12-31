import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { isCandidate, parseEmail } from './parser.js';
import { addDays, localToday } from '../public/core.js';

export const PROVIDERS = {
  gmail: { host: 'imap.gmail.com', port: 993, secure: true },
  icloud: { host: 'imap.mail.me.com', port: 993, secure: true },
};
const MAX_MESSAGES = 2000;
// Isi tagihan ada di awal email; sisanya lampiran yang memang tidak dibaca.
const MAX_BYTES = 256 * 1024;
const BATCH = 50;

function friendly(error) {
  if (error.authenticationFailed) return new Error('Email atau app password ditolak. Pastikan Anda memakai app password, bukan kata sandi biasa.');
  if (/ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|timeout|NoConnection/i.test(`${error.code} ${error.message}`)) return new Error('Tidak bisa terhubung ke server email. Periksa koneksi internet, lalu coba lagi.');
  return new Error(`Server email menolak permintaan: ${error.responseText || error.message}`);
}

async function connect(account, providers) {
  // iCloud kadang hanya menerima bagian sebelum "@" sebagai nama pengguna.
  const users = account.provider === 'icloud' ? [account.email, account.email.split('@')[0]] : [account.email];
  for (const [i, user] of users.entries()) {
    const client = new ImapFlow({ ...providers[account.provider], auth: { user, pass: account.password }, logger: false });
    client.on('error', () => {}); // kegagalan koneksi sudah sampai lewat promise yang sedang ditunggu
    try {
      await client.connect();
      return client;
    } catch (error) {
      client.close();
      if (!error.authenticationFailed || i === users.length - 1) throw friendly(error);
    }
  }
}

async function pickFolders(client) {
  const list = await client.list();
  const all = list.find((f) => f.specialUse === '\\All');
  if (all) return [all.path];
  const archive = list.find((f) => f.specialUse === '\\Archive');
  return ['INBOX', ...(archive ? [archive.path] : [])];
}

// toDate: tanggal kalender dari sebuah waktu. Di Cloudflare jamnya UTC, jadi diisi versi WIB.
export function createMailbox(providers = PROVIDERS, { toDate = localToday } = {}) {
  return {
    async verify(account) {
      const client = await connect(account, providers);
      await client.logout();
    },

    // seen: Set id email yang sudah dibaca. cursors: UID terakhir per folder, supaya pindai
    // ulang hanya melihat email baru. onBatch dipanggil tiap 50 email agar hasilnya bisa
    // langsung disimpan. Mengembalikan { events, seen, cursors, truncated }.
    async scan(account, { seen = new Set(), cursors = {}, onProgress = () => {}, onBatch, today = toDate(new Date()) } = {}) {
      const client = await connect(account, providers);
      try {
        const candidates = [];
        const known = new Set(seen);
        const nextCursors = {};
        const folders = await pickFolders(client);
        for (const folder of folders) {
          // readOnly membuka folder dengan EXAMINE: status email tidak berubah.
          const lock = await client.getMailboxLock(folder, { readOnly: true });
          try {
            const uidValidity = String(client.mailbox.uidValidity);
            const last = cursors[folder]?.uidValidity === uidValidity ? cursors[folder].uid : 0;
            nextCursors[folder] = { uidValidity, uid: last };
            const query = { since: addDays(today, -365), ...(last && { uid: `${last + 1}:*` }) };
            // "n:*" selalu menyertakan email terakhir, jadi disaring lagi.
            const uids = (await client.search(query, { uid: true }) || []).filter((uid) => uid > last);
            if (!uids.length) continue;
            nextCursors[folder].uid = uids.reduce((a, b) => Math.max(a, b));
            const wanted = new Set(uids);
            const range = `${uids.reduce((a, b) => Math.min(a, b))}:${uids.reduce((a, b) => Math.max(a, b))}`;
            let read = 0;
            for await (const m of client.fetch(range, { uid: true, envelope: true, internalDate: true }, { uid: true })) {
              if (!wanted.has(m.uid)) continue;
              if (++read % 200 === 0) onProgress({ phase: 'list', done: read, total: uids.length });
              const from = m.envelope?.from?.[0] ?? {};
              const id = m.envelope?.messageId || `${folder}:${client.mailbox.uidValidity}:${m.uid}`;
              const subject = m.envelope?.subject ?? '';
              if (known.has(id) || !isCandidate({ from, subject })) continue;
              known.add(id);
              const when = new Date(m.envelope?.date || m.internalDate);
              const date = toDate(Number.isNaN(when.getTime()) ? new Date(m.internalDate) : when);
              candidates.push({ folder, uid: m.uid, id, from, subject, date });
            }
          } finally { lock.release(); }
        }

        candidates.sort((a, b) => (a.date < b.date ? 1 : -1));
        const chosen = candidates.slice(0, MAX_MESSAGES);
        const events = [];
        const nextSeen = new Set(seen);
        let done = 0;
        for (const folder of folders) {
          const mine = new Map(chosen.filter((c) => c.folder === folder).map((c) => [c.uid, c]));
          if (!mine.size) continue;
          const lock = await client.getMailboxLock(folder, { readOnly: true });
          try {
            const queue = [...mine.keys()];
            while (queue.length) {
              // Bertahap, supaya baris perintah tidak melewati batas server.
              const batch = queue.splice(0, BATCH).join(',');
              for await (const m of client.fetch(batch, { uid: true, source: { start: 0, maxLength: MAX_BYTES } }, { uid: true })) {
                const c = mine.get(m.uid);
                if (!c || !m.source) continue;
                try {
                  const parsed = await simpleParser(m.source, { skipImageLinks: true, skipTextToHtml: true });
                  events.push(...parseEmail({ ...c, text: textOf(parsed) }));
                } catch { /* satu email rusak tidak menghentikan pemindaian */ }
                nextSeen.add(c.id);
                onProgress({ phase: 'read', done: ++done, total: chosen.length });
              }
              if (onBatch) await onBatch({ events: events.splice(0), seen: nextSeen });
            }
          } finally { lock.release(); }
        }
        const truncated = candidates.length > chosen.length;
        // Bila terpotong, penanda tidak dimajukan supaya sisanya terbaca pada pindaian berikutnya.
        return { events, seen: nextSeen, cursors: truncated ? cursors : nextCursors, truncated };
      } catch (error) {
        throw friendly(error);
      } finally {
        await client.logout().catch(() => client.close());
      }
    },
  };
}

// Versi teks sering hanya "buka di browser". Pakai HTML bila teksnya tidak memuat angka.
function textOf({ text = '', html }) {
  if (!html || (text.length > 80 && /\d/.test(text) && !/<(?:td|div)\b/i.test(text))) return text;
  return htmlToLines(html);
}
const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", euro: '€', pound: '£', ndash: '–', mdash: '—', copy: '©' };
export function htmlToLines(html) {
  return html.replace(/<!--[\s\S]*?-->|<(style|script|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<(?:br|\/?(?:p|div|td|th|tr|table|li|h\d))\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}
