import { Bad, createApi } from '../../src/api.js';
import { createReminder } from './pengingat.js';
import { openData, openLogos, wib } from '../app.js';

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
    const { uid, account } = await check.json();
    headers.delete('cookie');
    headers.set('x-nota-uid', uid);
    const res = await user(uid).fetch(new Request(request, { headers }));
    if (!res.ok || ['logo', 'ekspor', 'pengingat'].includes(name)) return res;
    return json(200, { ...(await res.json()), login: true, publik: true, user: account });
  });
}

export const directoryHandler = (directory) => (request) => guard(async () => {
  const url = new URL(request.url);
  if (url.pathname === '/periksa') {
    const user = await directory.who(request);
    if (!user) throw new Bad('Masuk dulu.', 401);
    return json(200, { uid: user.id, account: { name: user.name, master: user.role === 'master', created: user.created } });
  }
  const [, , name, action] = url.pathname.split('/');
  const [result, headers] = await directory.route({ request, name, action, params: url.searchParams, body: await readBody(request), ip: network(request.headers.get('cf-connecting-ip') || 'x') });
  return json(200, result, headers);
});

/* ---------- Ruang satu pengguna ---------- */
export async function userHandler({ storage, key, uid, fetch = globalThis.fetch.bind(globalThis), today = () => wib(), now = () => Date.now() }) {
  if (!key || !uid) throw new Error('Kunci atau pengguna tidak ada');
  const { data, save } = await openData({ storage, kv: { get: async () => null }, key: `${key}:${uid}` });
  const api = createApi({ data, save, mailbox: null, today, logos: openLogos(storage, fetch) });
  const reminder = createReminder({ data, save, storage, uid, today, fetch, now, subscriptions: async () => (await api.call('GET', 'state')).subscriptions });
  let spent = { until: 0, n: 0 };
  const handle = (request) => guard(async () => {
    if (request.headers.get('x-nota-uid') !== uid) throw new Bad('Alamat tidak ditemukan.', 404);
    if (spent.until < now()) spent = { until: now() + 60e3, n: 0 };
    if (++spent.n > 240) throw new Bad('Terlalu banyak permintaan. Tunggu sebentar.', 429);
    const [, , name, id] = new URL(request.url).pathname.split('/');
    if (request.method === 'GET' && name === 'logo') {
      const logo = await api.logo(id);
      return new Response(logo.body, { headers: { 'Content-Type': logo.type, 'Cache-Control': 'private, max-age=86400' } });
    }
    if (request.method === 'GET' && name === 'ekspor') {
      const { overrides, manual, payments } = data;
      return json(200, { dibuat: today(), catatan: manual, pembayaran: payments, koreksi: overrides }, { 'Content-Disposition': `attachment; filename="nota-${today()}.json"` });
    }
    if (name === 'pengingat') return json(200, await reminder.route(request.method, id, await readBody(request)));
    return json(200, { ...(await api.call(request.method, name, id, await readBody(request))), pengingat: reminder.count() });
  });
  return Object.assign(handle, { alarm: reminder.alarm, mute: reminder.mute });
}
