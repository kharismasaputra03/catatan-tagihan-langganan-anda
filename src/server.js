import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSubscriptions, isStale, PAY_FIELDS } from './subscriptions.js';
import { logoDomain } from './logos.js';
import { SERVICES } from './catalog.js';
import { PARSER_VERSION } from './parser.js';
import { localToday } from '../public/core.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const CYCLES = ['weekly', 'monthly', 'quarterly', 'yearly', null];

// Hanya domain dari katalog. Tautan di dalam email tidak pernah dipakai karena bisa palsu.
const siteOf = (domain) => (SERVICES.some((s) => s.domains[0] === domain) ? `https://${domain}` : null);

class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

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
  if ('payNumber' in body) out.payNumber = String(body.payNumber ?? '').trim().slice(0, 40) || null;
  if ('payUrl' in body) {
    out.payUrl = String(body.payUrl ?? '').trim().slice(0, 500) || null;
    if (out.payUrl && (!URL.canParse(out.payUrl) || new URL(out.payUrl).protocol !== 'https:')) throw new Bad('Tautan pembayaran harus diawali https://');
  }
  return out;
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Bad('Permintaan terlalu besar.', 413);
  }
  try { return Object(JSON.parse(raw || '{}')); } catch { throw new Bad('Permintaan tidak bisa dibaca.'); }
}

export function createApp({ store, mailbox, logos, today = localToday }) {
  const { data } = store;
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

  async function scan(account) {
    if (scans.get(account.id)?.running) return;
    const progress = { running: true, phase: 'connect', done: 0, total: 0, error: null };
    scans.set(account.id, progress);
    const fresh = account.parserVersion !== PARSER_VERSION;
    try {
      const result = await mailbox.scan(account, { seen: new Set(fresh ? [] : account.seen), onProgress: (p) => Object.assign(progress, p) });
      if (!data.accounts.includes(account)) return; // akun diputus saat pemindaian berjalan
      if (fresh) data.events = data.events.filter((e) => e.accountId !== account.id);
      data.events.push(...result.events.map((e) => ({ ...e, accountId: account.id, account: account.email })));
      Object.assign(account, { seen: [...result.seen], parserVersion: PARSER_VERSION, lastScan: new Date().toISOString(), truncated: result.truncated });
      store.save();
    } catch (error) {
      progress.error = error.message;
    } finally { progress.running = false; }
  }

  const find = (list, id) => list.find((x) => x.id === id) ?? (() => { throw new Bad('Data tidak ditemukan.', 404); })();

  const routes = {
    'GET state': () => state(),
    'POST accounts': async (_, body) => {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '').replace(/\s/g, '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Bad('Alamat email belum lengkap.');
      if (!['gmail', 'icloud'].includes(body.provider)) throw new Bad('Pilih Gmail atau iCloud.');
      if (!password) throw new Bad('Isi app password.');
      try { await mailbox.verify({ email, password, provider: body.provider }); } catch (e) { throw new Bad(e.message); }
      const id = createHash('sha256').update(email).digest('hex').slice(0, 12);
      let account = data.accounts.find((a) => a.id === id);
      if (account) Object.assign(account, { password, provider: body.provider });
      else data.accounts.push(account = { id, email, password, provider: body.provider, seen: [] });
      store.save();
      scan(account);
      return state();
    },
    'DELETE accounts': (id) => {
      find(data.accounts, id);
      data.accounts = data.accounts.filter((a) => a.id !== id);
      data.events = data.events.filter((e) => e.accountId !== id);
      for (const key of Object.keys(data.overrides)) if (key.startsWith(id + ':')) delete data.overrides[key];
      data.payments = data.payments.filter((p) => !p.subId.startsWith(id + ':'));
      scans.delete(id);
      store.save();
      return state();
    },
    'POST scan': (id) => { scan(find(data.accounts, id)); return state(); },
    'POST subscriptions': (_, body) => {
      const fields = cleanFields({ name: '', amount: null, currency: 'IDR', cycle: null, nextDate: null, status: 'active', ...body });
      data.manual.push({ id: `m:${randomUUID()}`, ...fields });
      store.save();
      return state();
    },
    'PATCH subscriptions': (id, body) => {
      const fields = cleanFields(body);
      const own = data.manual.find((m) => m.id === id);
      if (own) Object.assign(own, fields);
      else {
        const sub = find(state().subscriptions, id);
        const old = { ...data.overrides[id] };
        if (isStale(sub, old)) { delete old.nextDate; delete old.status; }
        data.overrides[id] = { ...old, ...fields, updatedAt: today() };
      }
      store.save();
      return state();
    },
    // Hasil email disembunyikan, supaya tidak muncul lagi pada pemindaian berikutnya.
    'DELETE subscriptions': (id) => {
      find(state().subscriptions, id);
      if (data.manual.some((m) => m.id === id)) {
        data.manual = data.manual.filter((m) => m.id !== id);
        data.payments = data.payments.filter((p) => p.subId !== id);
      }
      else data.overrides[id] = { ...data.overrides[id], hidden: true, updatedAt: today() };
      store.save();
      return state();
    },
    // Koreksi dibuang, pengaturan pembayaran tetap.
    'DELETE overrides': (id) => {
      const keep = Object.entries(data.overrides[id] ?? {}).filter(([k]) => PAY_FIELDS.includes(k));
      if (keep.length) data.overrides[id] = { ...Object.fromEntries(keep), updatedAt: today() };
      else delete data.overrides[id];
      store.save();
      return state();
    },
    'POST payments': (id, body) => {
      const sub = find(state().subscriptions, id);
      if (sub.amount == null) throw new Bad('Isi nominalnya dulu.');
      if ((body.due ?? null) !== sub.nextDate) throw new Bad('Tagihan ini sudah ditandai dibayar.', 409);
      data.payments.push({ id: randomUUID(), subId: id, due: sub.nextDate, date: today(), amount: sub.amount, currency: sub.currency });
      store.save();
      return state();
    },
    'DELETE payments': (id) => {
      find(data.payments, id);
      data.payments = data.payments.filter((p) => p.id !== id);
      store.save();
      return state();
    },
  };

  return http.createServer(async (req, res) => {
    const send = (status, body, type = 'application/json; charset=utf-8', cache = 'no-store') => {
      res.writeHead(status, {
        'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
      });
      res.end(body);
    };
    try {
      // Tolak situs lain yang mencoba menjangkau server lokal ini.
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1'].includes(host)) throw new Bad('Host ditolak.', 403);
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) throw new Bad('Asal permintaan ditolak.', 403);

      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && !/^application\/json/.test(req.headers['content-type'] || '')) throw new Bad('Permintaan harus JSON.', 415);
        const [name, id] = pathname.slice(5).split('/');
        if (req.method === 'GET' && name === 'logo') {
          // Hanya untuk layanan yang ada di daftar, bukan perantara bebas.
          const listed = state().subscriptions.some((s) => s.logo === id);
          const logo = listed ? await logos?.get(id) : null;
          if (!logo) throw new Bad('Logo tidak ditemukan.', 404);
          return send(200, logo.body, logo.type, 'private, max-age=86400');
        }
        const route = routes[`${req.method} ${name}`];
        if (!route) throw new Bad('Alamat tidak ditemukan.', 404);
        const body = req.method === 'GET' ? {} : await readJson(req);
        return send(200, JSON.stringify(await route(decodeURIComponent(id ?? ''), body)));
      }
      const file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
      if (!file.startsWith(PUBLIC)) throw new Bad('Alamat tidak ditemukan.', 404);
      const content = await readFile(file).catch(() => { throw new Bad('Alamat tidak ditemukan.', 404); });
      send(200, content, TYPES[extname(file)] ?? 'application/octet-stream');
    } catch (error) {
      if (!error.status) console.error(error);
      send(error.status ?? 500, JSON.stringify({ error: error.status ? error.message : 'Terjadi kesalahan di aplikasi. Lihat jendela terminal untuk rinciannya.' }));
    }
  });
}
