import { Bad } from '../../src/api.js';
import { b64url } from '../app.js';
import { addDays, daysBetween } from '../../public/core.js';

// Pengingat lewat Web Push. Push-nya kosong: isi tagihan tidak pernah lewat server Google, Apple, atau Mozilla.
// Perangkat yang dibangunkan mengambil teksnya sendiri dengan sesi pengguna.
const SITE = 'https://cek-tagihanmu.pages.dev';
const HOSTS = /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;
const enc = new TextEncoder();
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

export function dueNow(subs, today, days) {
  return subs.filter((s) => ['active', 'trial'].includes(s.status) && s.nextDate)
    .map((s) => ({ s, left: daysBetween(today, s.nextDate) }))
    .filter(({ left }) => days.includes(left) || left === -1)
    .sort((a, b) => a.left - b.left);
}
const when = (n) => (n < 0 ? 'terlambat sehari' : n === 0 ? 'hari ini' : n === 1 ? 'besok' : `${n} hari lagi`);
const cash = (s) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: s.currency, maximumFractionDigits: s.currency === 'IDR' ? 0 : 2 }).format(s.amount).replace(/\u00a0/g, ' ');

export function message(due, amount) {
  if (!due.length) return { title: 'Pengingat sudah aktif', body: 'Kami kabari sebelum tagihan jatuh tempo.' };
  const line = ({ s, left }) => `${s.name} ${when(left)}${amount && s.amount != null ? `, ${cash(s)}` : ''}`;
  if (due.length === 1) return { title: `Tagihan ${due[0].s.name} ${when(due[0].left)}`, body: amount && due[0].s.amount != null ? cash(due[0].s) : 'Ketuk untuk melihat rinciannya.' };
  return { title: `${due.length} tagihan perlu dicek`, body: due.slice(0, 4).map(line).join('\n') + (due.length > 4 ? `\ndan ${due.length - 4} lainnya` : '') };
}
// Pukul sekian WIB berikutnya, dalam milidetik.
export function nextAlarm(now, hour) {
  const day = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
  const at = (d) => Date.parse(`${d}T${String(hour).padStart(2, '0')}:00:00+07:00`);
  return at(day) > now ? at(day) : at(addDays(day, 1));
}

export function createReminder({ data, save, storage, uid, subscriptions, today, fetch, now }) {
  const box = () => data.pengingat;
  async function ensure() {
    if (box()) return;
    const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    const made = {
      days: [3, 1, 0], hour: 8, amount: false, devices: [],
      public: b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), private: await crypto.subtle.exportKey('jwk', pair.privateKey),
    };
    data.pengingat ??= made;
    await save();
  }
  const view = async () => ({ ...(({ days, hour, amount, public: key }) => ({ days, hour, amount, key }))(box()), devices: box().devices.length, pesan: message(dueNow(await subscriptions(), today(), box().days), box().amount) });
  async function schedule() {
    if (!box()?.devices.length) return storage.deleteAlarm();
    await storage.put('uid', uid);
    await storage.setAlarm(nextAlarm(now(), box().hour));
  }
  async function push(endpoint) {
    const key = await crypto.subtle.importKey('jwk', box().private, EC, false, ['sign']);
    const part = (o) => b64url(enc.encode(JSON.stringify(o)));
    const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now() / 1000) + 12 * 3600, sub: SITE })}`;
    const sign = b64url(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head))));
    const res = await fetch(endpoint, { method: 'POST', redirect: 'manual', headers: { Authorization: `vapid t=${head}.${sign}, k=${box().public}`, TTL: '43200', Urgency: 'normal' } });
    await res.body?.cancel();
    return res.status;
  }
  async function sendAll() {
    let sent = 0;
    const gone = [];
    await Promise.all(box().devices.map(async (endpoint) => {
      const status = await push(endpoint).catch(() => 0);
      if (status >= 200 && status < 300) sent++;
      else if (status === 404 || status === 410) gone.push(endpoint);
      else console.error('push gagal', status);
    }));
    if (gone.length) { box().devices = box().devices.filter((d) => !gone.includes(d)); await save(); }
    return sent;
  }
  let lastTest = 0;
  return {
    count: () => box()?.devices.length ?? 0,
    async alarm() {
      if (!box()) return;
      if (dueNow(await subscriptions(), today(), box().days).length) await sendAll();
      await schedule();
    },
    async mute() { if (box()) { box().devices = []; await save(); await schedule(); } },
    async route(method, action, body) {
      await ensure();
      if (method === 'GET') return view();
      if (method !== 'POST') throw new Bad('Alamat tidak ditemukan.', 404);
      if (action === 'uji') {
        if (!box().devices.length) throw new Bad('Nyalakan pengingat dulu.');
        if (now() - lastTest < 5000) throw new Bad('Tunggu beberapa detik lagi.', 429);
        lastTest = now();
        if (!await sendAll()) throw new Bad('Notifikasi tidak terkirim. Matikan lalu nyalakan lagi pengingatnya.', 502);
        return view();
      }
      const endpoint = String(body.endpoint ?? '');
      if (action === 'mati') box().devices = box().devices.filter((d) => d !== endpoint);
      else if (!action) {
        const { days, hour, amount } = body;
        if (!Array.isArray(days) || !days.length || days.some((d) => ![7, 3, 1, 0].includes(d))) throw new Bad('Pilih minimal satu waktu pengingat.');
        if (!Number.isInteger(hour) || hour < 5 || hour > 22) throw new Bad('Jam pengingat tidak sah.');
        if (endpoint) {
          const url = URL.canParse(endpoint) ? new URL(endpoint) : null;
          if (url?.protocol !== 'https:' || url.port || url.username || !HOSTS.test(url.hostname) || endpoint.length > 1000) throw new Bad('Layanan notifikasi browser ini belum didukung.');
          box().devices = [...box().devices.filter((d) => d !== endpoint), endpoint].slice(-10);
        }
        Object.assign(box(), { days: [...new Set(days)].sort((a, b) => b - a), hour, amount: amount === true });
      } else throw new Bad('Alamat tidak ditemukan.', 404);
      await save();
      await schedule();
      return view();
    },
  };
}
