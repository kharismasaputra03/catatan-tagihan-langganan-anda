import { Bad, createApi } from '../../src/api.js';
import { createReminder } from './pengingat.js';
import { b64, openData, openLogos, unb64, wib } from '../app.js';
import { lock, unlock } from './brankas.js';

const json = (status, body, extra) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
async function guard(run) {
  try { return await run(); } catch (error) {
    if (!error.status) console.error(error);
    return json(error.status ?? 500, { error: error.status ? error.message : 'Terjadi kesalahan di aplikasi. Coba lagi sebentar lagi.' });
  }
}
async function readBody(request) {
  if (request.method === 'GET') return {};
  const raw = await request.text();
  if (raw.length > 50_000) throw new Bad('Permintaan terlalu besar.', 413);
  try { return Object(JSON.parse(raw || '{}')); } catch { throw new Bad('Permintaan tidak bisa dibaca.'); }
}
// Satu rumah biasanya memegang satu blok /64 di IPv6.
const network = (ip) => (ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip);

/* ---------- Gerbang: memeriksa asal dan sesi, lalu meneruskan ---------- */
export function gateway(request, { directory, user }) {
  return guard(async () => {
    const url = new URL(request.url);
    const [, , name] = url.pathname.split('/');
    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(request.method)) throw new Bad('Cara permintaan tidak dikenal.', 405);
    if (request.method !== 'GET') {
      if (request.headers.get('origin') !== url.origin) throw new Bad('Asal permintaan ditolak.', 403);
      if (!/^application\/json/.test(request.headers.get('content-type') || '')) throw new Bad('Permintaan harus JSON.', 415);
    }
    // Header internal dari luar tidak pernah dipercaya.
    const headers = new Headers(request.headers);
    for (const h of [...headers.keys()]) if (h.startsWith('x-nota-')) headers.delete(h);
    if (['auth', 'akun', 'master'].includes(name)) return directory.fetch(new Request(request, { headers }));

    // Tanpa cookie sesi, tidak perlu membangunkan apa pun.
    if (!/__Host-nota=/.test(request.headers.get('cookie') ?? '')) throw new Bad('Masuk dulu.', 401);
    const check = await directory.fetch(new Request(new URL('/periksa', url), { headers: { cookie: request.headers.get('cookie') ?? '' } }));
    if (!check.ok) return check;
    const { uid, account, vault } = await check.json();
    headers.delete('cookie');
    headers.set('x-nota-uid', uid);
    const res = await user(uid).fetch(new Request(request, { headers }), vault);
    if (!res.ok || ['logo', 'ekspor', 'pengingat'].includes(name)) return res;
    return json(200, { ...(await res.json()), login: true, publik: true, user: account });
  });
}

export const directoryHandler = (directory) => (request) => guard(async () => {
  const url = new URL(request.url);
  if (url.pathname === '/periksa') {
    const user = await directory.who(request);
    if (!user) throw new Bad('Masuk dulu.', 401);
    const vault = await directory.vaultOf(request, user.id);
    return json(200, { uid: user.id, vault: vault && b64(vault), account: { name: user.name, master: user.role === 'master', created: user.created } });
  }
  const [, , name, action] = url.pathname.split('/');
  const [result, headers] = await directory.route({ request, name, action, params: url.searchParams, body: await readBody(request), ip: network(request.headers.get('cf-connecting-ip') || 'x') });
  return json(200, result, headers);
});

/* ---------- Ruang satu pengguna ---------- */
const MAX_ACCOUNTS = 5;
const AGAIN = 'Untuk keamanan, keluar lalu masuk lagi sekali, kemudian ulangi.';
export async function userHandler({ storage, key, uid, mailbox: remote = null, fetch = globalThis.fetch.bind(globalThis), today = () => wib(), now = () => Date.now() }) {
  if (!key || !uid) throw new Error('Kunci atau pengguna tidak ada');
  const { data, save } = await openData({ storage, kv: { get: async () => null }, key: `${key}:${uid}` });
  // Kunci brankas ikut di tiap permintaan pemiliknya dan hanya dipegang di memori.
  let vault = null;
  const mailbox = remote && {
    verify: remote.verify,
    async protect(password) {
      if (!vault) throw new Bad(AGAIN, 409);
      return lock(vault, new TextEncoder().encode(password), `${uid}:email`);
    },
    async scan(account, options) {
      if (!vault) throw new Error(AGAIN);
      let password;
      try { password = new TextDecoder().decode(await unlock(vault, account.password, `${uid}:email`)); } catch { throw new Error('Kunci akun berubah. Putuskan email ini, lalu hubungkan lagi.'); }
      return remote.scan({ email: account.email, provider: account.provider, password }, options);
    },
  };
  const tries = new Map(); // batas di memori, per pengguna
  const limit = (k, max, ms, text) => {
    const old = tries.get(k), t = old && old.until > now() ? old : { n: 0, until: now() + ms };
    if (t.n >= max) throw new Bad(text, 429);
    tries.set(k, { ...t, n: t.n + 1 });
  };
  async function beforeEmail(method, name, id, body) {
    if (method === 'POST' && name === 'accounts') {
      if (body.setuju !== true) throw new Bad('Baca dan setujui dulu penjelasan risikonya.');
      if (!vault) throw new Bad(AGAIN, 409);
      const email = String(body.email ?? '').trim().toLowerCase();
      if (data.accounts.length >= MAX_ACCOUNTS && !data.accounts.some((a) => a.email === email)) throw new Bad(`Paling banyak ${MAX_ACCOUNTS} email.`);
      limit('hubung', 10, 3600e3, 'Terlalu banyak percobaan menghubungkan email. Coba lagi satu jam lagi.');
      data.persetujuanEmail = { at: new Date(now()).toISOString(), versi: 1 };
    }
    if (method === 'POST' && name === 'scan') limit(`pindai:${id}`, 5, 600e3, 'Baru saja dipindai. Coba lagi beberapa menit lagi.');
  }
  // Tanpa kunci di server, email baru dibaca saat pemiliknya membuka aplikasi.
  async function refreshStale() {
    if (!vault || !remote) return;
    for (const a of data.accounts) {
      if (a.pending || now() - Date.parse(a.lastScan ?? 0) < 12 * 3600e3) continue;
      try { limit(`otomatis:${a.id}`, 1, 3600e3, ''); } catch { continue; }
      await api.call('POST', 'scan', a.id, {});
    }
  }
  const api = createApi({ data, save, mailbox, today, logos: openLogos(storage, fetch) });
  const reminder = createReminder({ data, save, storage, uid, today, fetch, now, subscriptions: async () => (await api.call('GET', 'state')).subscriptions });
  let spent = { until: 0, n: 0 };
  const handle = (request, key64 = null) => guard(async () => {
    if (request.headers.get('x-nota-uid') !== uid) throw new Bad('Alamat tidak ditemukan.', 404);
    vault = key64 ? unb64(key64) : null;
    if (spent.until < now()) spent = { until: now() + 60e3, n: 0 };
    if (++spent.n > 240) throw new Bad('Terlalu banyak permintaan. Tunggu sebentar.', 429);
    const [, , name, id] = new URL(request.url).pathname.split('/');
    if (request.method === 'GET' && name === 'logo') {
      const logo = await api.logo(id);
      return new Response(logo.body, { headers: { 'Content-Type': logo.type, 'Cache-Control': 'private, max-age=86400' } });
    }
    if (request.method === 'GET' && name === 'ekspor') {
      const { overrides, manual, payments, accounts, events } = data;
      return json(200, { dibuat: today(), catatan: manual, pembayaran: payments, koreksi: overrides, email: accounts.map((a) => a.email), hasilEmail: events }, { 'Content-Disposition': `attachment; filename="nota-${today()}.json"` });
    }
    if (name === 'pengingat') return json(200, await reminder.route(request.method, id, await readBody(request)));
    const body = await readBody(request);
    await beforeEmail(request.method, name, id, body);
    if (request.method === 'GET' && name === 'state') await refreshStale();
    return json(200, { ...(await api.call(request.method, name, id, body)), pengingat: reminder.count() });
  });
  return Object.assign(handle, { alarm: reminder.alarm, mute: reminder.mute });
}
