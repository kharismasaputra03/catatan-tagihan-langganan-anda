import { createHash, randomUUID } from 'node:crypto';
import { buildSubscriptions, isStale, PAY_FIELDS } from './subscriptions.js';
import { logoDomain } from './logos.js';
import { SERVICES } from './catalog.js';
import { PARSER_VERSION } from './parser.js';
import { parseMessage } from './message.js';
import { localToday } from '../public/core.js';

// Inti aplikasi, dipakai bersama oleh versi komputer (server.js) dan Cloudflare (cloudflare/).
const MAX_MANUAL = 500, MAX_PAYMENTS = 10_000; // batas wajar per orang
const CYCLES = ['weekly', 'monthly', 'quarterly', 'yearly', null];

// Hanya domain dari katalog. Tautan di dalam email tidak pernah dipakai karena bisa palsu.
const siteOf = (domain) => (SERVICES.some((s) => s.domains[0] === domain) ? `https://${domain}` : null);

export class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

// Hanya kolom yang dikenal dan bernilai sah yang boleh tersimpan.
function cleanFields(body) {
  const out = {};
  if ('name' in body) {
    out.name = String(body.name ?? '').trim().slice(0, 80);
    if (!out.name) throw new Bad('Isi nama langganan.');
  }
  if ('amount' in body) {
    out.amount = body.amount;
    if (typeof out.amount !== 'number' || !Number.isFinite(out.amount) || out.amount < 0) throw new Bad('Nominal harus berupa angka.');
  }
  if ('currency' in body) {
    out.currency = body.currency;
    if (!/^[A-Z]{3}$/.test(out.currency)) throw new Bad('Mata uang tidak dikenal.');
  }
  if ('cycle' in body) {
    out.cycle = body.cycle;
    if (!CYCLES.includes(out.cycle)) throw new Bad('Siklus tidak dikenal.');
  }
  if ('nextDate' in body) {
    out.nextDate = body.nextDate || null;
    if (out.nextDate && (!/^\d{4}-\d\d-\d\d$/.test(out.nextDate) || Number.isNaN(Date.parse(out.nextDate)))) throw new Bad('Tanggal tidak sah.');
  }
  if ('status' in body) {
    out.status = body.status;
    if (!['active', 'cancelled'].includes(out.status)) throw new Bad('Status tidak dikenal.');
  }
  if ('method' in body) out.method = String(body.method ?? '').trim().slice(0, 40) || null;
  if ('auto' in body) {
    out.auto = body.auto;
    if (![true, false, null].includes(out.auto)) throw new Bad('Cara bayar tidak dikenal.');
  }
  if ('phone' in body) {
    out.phone = String(body.phone ?? '').replace(/[\s().-]/g, '').replace(/^(?:\+?62)(?=8)/, '0') || null;
    if (out.phone && !/^\+?\d{8,15}$/.test(out.phone)) throw new Bad('Nomor HP tidak sah.');
  }
  if ('installments' in body) {
    out.installments = body.installments;
    if (out.installments !== null && !(Number.isInteger(out.installments) && out.installments >= 1 && out.installments <= 360)) throw new Bad('Jumlah cicilan harus 1 sampai 360.');
  }
  if ('paidCount' in body) {
    out.paidCount = body.paidCount;
    if (!(Number.isInteger(out.paidCount) && out.paidCount >= 0 && out.paidCount <= 360)) throw new Bad('Cicilan yang sudah dibayar tidak sah.');
  }
  if ('payNumber' in body) out.payNumber = String(body.payNumber ?? '').trim().slice(0, 40) || null;
  if ('payUrl' in body) {
    out.payUrl = String(body.payUrl ?? '').trim().slice(0, 500) || null;
    if (out.payUrl && (!URL.canParse(out.payUrl) || new URL(out.payUrl).protocol !== 'https:')) throw new Bad('Tautan pembayaran harus diawali https://');
  }
  return out;
}

export function createApi({ data, save, mailbox, logos, today = localToday }) {
  const scans = new Map(); // id akun -> { running, phase, done, total, error }

  function state() {
    return {
      today: today(),
      accounts: data.accounts.map((a) => ({ id: a.id, email: a.email, provider: a.provider, lastScan: a.lastScan ?? null, truncated: Boolean(a.truncated), scan: scans.get(a.id) ?? null })),
      subscriptions: buildSubscriptions({ ...data, today: today() }).map((s) => {
        const logo = logoDomain({ sender: s.source?.sender, name: s.name });
        return { ...s, logo, site: siteOf(logo) };
      }),
    };
  }

  // Hasil disimpan per tahap. pending menghitung percobaan sejak kemajuan terakhir, supaya
  // pindaian yang terputus dilanjutkan, tetapi tidak berulang tanpa akhir.
  async function scan(account) {
    if (scans.get(account.id)?.running) return;
    const progress = { running: true, phase: 'connect', done: 0, total: 0, error: null };
    scans.set(account.id, progress);
    const fresh = account.parserVersion !== PARSER_VERSION;
    let started = false;
    const keep = async ({ events, seen }) => {
      if (!data.accounts.includes(account)) return; // akun diputus saat pemindaian berjalan
      if (fresh && !started) data.events = data.events.filter((e) => e.accountId !== account.id);
      started = true;
      data.events.push(...events.map((e) => ({ ...e, accountId: account.id, account: account.email })));
      Object.assign(account, { seen: [...seen], parserVersion: PARSER_VERSION, pending: 1 });
      if (fresh) delete account.cursors;
    };
    try {
      account.pending = (account.pending ?? 0) + 1;
      await save();
      const result = await mailbox.scan(account, {
        seen: new Set(fresh ? [] : account.seen),
        cursors: fresh ? {} : account.cursors ?? {},
        onProgress: (p) => Object.assign(progress, p),
        onBatch: async (batch) => { await keep(batch); await save(); },
      });
      await keep(result);
      Object.assign(account, { cursors: result.cursors ?? {}, lastScan: new Date().toISOString(), truncated: result.truncated });
    } catch (error) {
      progress.error = error.message;
    }
    delete account.pending;
    try { await save(); } catch (error) { progress.error ??= error.message; } finally { progress.running = false; }
  }
  function resume() {
    for (const account of data.accounts) {
      if (!account.pending || scans.get(account.id)?.running) continue;
      if (account.pending < 3) scan(account);
      else scans.set(account.id, { running: false, phase: 'read', done: 0, total: 0, error: 'Pemindaian terhenti berulang kali. Pilih "Pindai ulang" untuk mencoba lagi.' });
    }
  }

  const find = (list, id) => list.find((x) => x.id === id) ?? (() => { throw new Bad('Data tidak ditemukan.', 404); })();

  const routes = {
    'GET state': () => state(),
    'POST accounts': async (_, body) => {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '').replace(/\s/g, '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Bad('Alamat email belum lengkap.');
      if (!mailbox) throw new Bad('Hubungkan email belum tersedia di sini.', 404);
      if (!['gmail', 'icloud'].includes(body.provider)) throw new Bad('Pilih Gmail atau iCloud.');
      if (!password) throw new Bad('Isi app password.');
      try { await mailbox.verify({ email, password, provider: body.provider }); } catch (e) { throw new Bad(e.message); }
      const id = createHash('sha256').update(email).digest('hex').slice(0, 12);
      let account = data.accounts.find((a) => a.id === id);
      // Versi umum mengunci app password dengan kunci milik pengguna sebelum disimpan.
      const kept = mailbox.protect ? await mailbox.protect(password) : password;
      if (account) Object.assign(account, { password: kept, provider: body.provider });
      else data.accounts.push(account = { id, email, password: kept, provider: body.provider, seen: [] });
      await save();
      scan(account);
      return state();
    },
    'DELETE accounts': async (id) => {
      find(data.accounts, id);
      data.accounts = data.accounts.filter((a) => a.id !== id);
      data.events = data.events.filter((e) => e.accountId !== id);
      for (const key of Object.keys(data.overrides)) if (key.startsWith(id + ':')) delete data.overrides[key];
      data.payments = data.payments.filter((p) => !p.subId.startsWith(id + ':'));
      scans.delete(id);
      await save();
      return state();
    },
    'POST scan': (id) => {
      const account = find(data.accounts, id);
      delete account.pending;
      scan(account);
      return state();
    },
    'POST parse': (_, body) => parseMessage(body.text, today()),
    'POST subscriptions': async (_, body) => {
      const fields = cleanFields({ name: '', amount: null, currency: 'IDR', cycle: null, nextDate: null, status: 'active', ...body });
      if (data.manual.length >= MAX_MANUAL) throw new Bad(`Paling banyak ${MAX_MANUAL} catatan.`);
      data.manual.push({ id: `m:${randomUUID()}`, ...fields });
      await save();
      return state();
    },
    'PATCH subscriptions': async (id, body) => {
      const fields = cleanFields(body);
      const own = data.manual.find((m) => m.id === id);
      if (own) Object.assign(own, fields);
      else {
        const sub = find(state().subscriptions, id);
        const old = { ...data.overrides[id] };
        if (isStale(sub, old)) { delete old.nextDate; delete old.status; }
        data.overrides[id] = { ...old, ...fields, updatedAt: today() };
      }
      await save();
      return state();
    },
    // Hasil email disembunyikan, supaya tidak muncul lagi pada pemindaian berikutnya.
    'DELETE subscriptions': async (id) => {
      find(state().subscriptions, id);
      if (data.manual.some((m) => m.id === id)) {
        data.manual = data.manual.filter((m) => m.id !== id);
        data.payments = data.payments.filter((p) => p.subId !== id);
      }
      else data.overrides[id] = { ...data.overrides[id], hidden: true, updatedAt: today() };
      await save();
      return state();
    },
    // Koreksi dibuang, pengaturan pembayaran tetap.
    'DELETE overrides': async (id) => {
      const keep = Object.entries(data.overrides[id] ?? {}).filter(([k]) => PAY_FIELDS.includes(k));
      if (keep.length) data.overrides[id] = { ...Object.fromEntries(keep), updatedAt: today() };
      else delete data.overrides[id];
      await save();
      return state();
    },
    'POST payments': async (id, body) => {
      const sub = find(state().subscriptions, id);
      if (sub.done) throw new Bad('Cicilan ini sudah lunas.', 409);
      if (data.payments.length >= MAX_PAYMENTS) throw new Bad('Riwayat pembayaran sudah penuh.');
      if (sub.amount == null) throw new Bad('Isi nominalnya dulu.');
      if ((body.due ?? null) !== sub.nextDate) throw new Bad('Tagihan ini sudah ditandai dibayar.', 409);
      data.payments.push({ id: randomUUID(), subId: id, due: sub.nextDate, date: today(), amount: sub.amount, currency: sub.currency });
      await save();
      return state();
    },
    'DELETE payments': async (id) => {
      find(data.payments, id);
      data.payments = data.payments.filter((p) => p.id !== id);
      await save();
      return state();
    },
  };

  return {
    async call(method, name, id, body) {
      const route = routes[`${method} ${name}`];
      if (!route) throw new Bad('Alamat tidak ditemukan.', 404);
      resume();
      let key;
      try { key = decodeURIComponent(id ?? ''); } catch { throw new Bad('Alamat tidak ditemukan.', 404); }
      return route(key, body);
    },
    // Hanya untuk layanan yang ada di daftar, bukan perantara bebas.
    async logo(domain) {
      const listed = state().subscriptions.some((s) => s.logo === domain);
      const logo = listed ? await logos?.get(domain) : null;
      if (!logo) throw new Bad('Logo tidak ditemukan.', 404);
      return logo;
    },
  };
}
