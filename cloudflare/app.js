import { Bad, createApi } from '../src/api.js';
import { DOMAIN, MAX_BYTES, imageType } from '../src/logos.js';
import { localToday } from '../public/core.js';

const SESSION_DAYS = 30;
const PIECE = 1_000_000; // satu nilai di penyimpanan Durable Object maksimal 2 MB
const enc = new TextEncoder();
// Server Cloudflare memakai jam UTC; tanggal dihitung menurut WIB (UTC+7).
export const wib = (d = new Date()) => localToday(new Date(d.getTime() + 7 * 3600e3));

export const b64 = (u8) => Buffer.from(u8).toString('base64');
export const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
export const b64url = (u8) => Buffer.from(u8).toString('base64url');
const unb64url = (s) => new Uint8Array(Buffer.from(s, 'base64url'));
export const same = (a, b) => a.length === b.length && a.reduce((d, v, i) => d | (v ^ b[i]), 0) === 0;

async function hashPassword(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, base, 256));
}

/* ---------- Data: satu dokumen AES-256-GCM, [iv 12][isi], dipotong per 1 MB ---------- */
export async function openData({ storage, kv, key }) {
  const aes = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`nota-data:${key}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const open = async (bytes) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, aes, bytes.subarray(12))));
  const data = { accounts: [], events: [], overrides: {}, manual: [], payments: [] };
  const count = await storage.get('data:n');
  if (count) {
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => storage.get(`data:${i}`)));
    Object.assign(data, await open(new Uint8Array(Buffer.concat(parts))));
  } else {
    // Pindahan dari versi lama yang menyimpan di KV.
    const old = await kv.get('data');
    if (old) Object.assign(data, await open(unb64(old)));
    for (const a of data.accounts) if (!a.lastScan) a.pending = 1;
  }

  let queue = Promise.resolve();
  async function write() {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(JSON.stringify(data)));
    const bytes = Buffer.concat([iv, Buffer.from(body)]);
    const entries = {};
    let n = 0;
    for (let at = 0; at < bytes.length; at += PIECE) entries[`data:${n++}`] = new Uint8Array(bytes.subarray(at, at + PIECE));
    await storage.put({ ...entries, 'data:n': n }); // satu put: tersimpan semua atau tidak sama sekali
  }
  // Berurutan, supaya simpanan lama tidak menimpa yang baru.
  const save = () => { const next = queue.then(write); queue = next.catch(() => {}); return next; };
  return { data, save };
}

/* ---------- Logo: disimpan 30 hari ---------- */
export function openLogos(storage, fetch) {
  return {
    async get(domain) {
      if (!DOMAIN.test(domain)) return null;
      const hit = await storage.get(`logo:${domain}`);
      if (hit && hit.until > Date.now()) return hit.body && { type: hit.type, body: hit.body };
      let logo = { body: null, until: Date.now() + 3600e3 };
      try {
        const res = await fetch(`https://www.google.com/s2/favicons?domain=${domain}&sz=128`, { signal: AbortSignal.timeout(8000) });
        const body = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
        const type = body && body.length <= MAX_BYTES && imageType(body);
        if (type) logo = { type, body: new Uint8Array(body), until: Date.now() + 30 * 86400e3 };
      } catch { /* layanan ikon tidak terjangkau: tampilkan huruf awal */ }
      await storage.put(`logo:${domain}`, logo);
      return logo.body && { type: logo.type, body: logo.body };
    },
  };
}

/* ---------- Kata sandi dan sesi ---------- */
async function openAuth({ storage, kv, key }) {
  const hmac = await crypto.subtle.importKey('raw', enc.encode(`nota-session:${key}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  let stored = (await storage.get('auth')) ?? JSON.parse((await kv.get('auth')) || 'null');
  const cookie = (value, maxAge) => ({ 'Set-Cookie': `nota_s=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}` });
  async function session() {
    const payload = b64url(enc.encode(JSON.stringify({ exp: Date.now() + SESSION_DAYS * 86400e3 })));
    const sig = await crypto.subtle.sign('HMAC', hmac, enc.encode(payload));
    return cookie(`${payload}.${b64url(sig)}`, SESSION_DAYS * 86400);
  }
  async function valid(request) {
    const m = /(?:^|;\s*)nota_s=([\w-]+)\.([\w-]+)/.exec(request.headers.get('cookie') || '');
    if (!m) return false;
    try {
      return await crypto.subtle.verify('HMAC', hmac, unb64url(m[2]), enc.encode(m[1])) && JSON.parse(new TextDecoder().decode(unb64url(m[1]))).exp > Date.now();
    } catch { return false; }
  }
  async function route(request, action, body) {
    if (request.method === 'GET') return [{ setup: !stored, authed: await valid(request) }];
    const password = String(body.password ?? '');
    if (action === 'logout') return [{ ok: true }, cookie('', 0)];
    if (action === 'setup') {
      if (password.length < 8) throw new Bad('Kata sandi minimal 8 karakter.');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const next = { salt: b64(salt), hash: b64(await hashPassword(password, salt)) };
      if (stored) throw new Bad('Kata sandi sudah dibuat.', 409);
      stored = next;
      await storage.put('auth', stored);
      return [{ ok: true }, await session()];
    }
    if (action === 'login') {
      if (!stored) throw new Bad('Buat kata sandi dulu.', 409);
      const ip = request.headers.get('cf-connecting-ip') || 'x';
      const now = Date.now();
      const fails = Object.fromEntries(Object.entries((await storage.get('fails')) ?? {}).filter(([, f]) => f.until > now));
      if (fails[ip]?.n >= 5) throw new Bad('Terlalu banyak percobaan. Coba lagi dalam 10 menit.', 429);
      // Dihitung sebelum diperiksa, supaya percobaan serentak tidak lolos dari batas.
      fails[ip] = { n: (fails[ip]?.n ?? 0) + 1, until: now + 600e3 };
      await storage.put('fails', fails);
      if (!same(await hashPassword(password, unb64(stored.salt)), unb64(stored.hash))) throw new Bad('Kata sandi salah.', 401);
      const { [ip]: _, ...rest } = (await storage.get('fails')) ?? {};
      await storage.put('fails', rest);
      return [{ ok: true }, await session()];
    }
    throw new Bad('Alamat tidak ditemukan.', 404);
  }
  return { valid, route };
}

/* ---------- Aplikasi ---------- */
export async function openApp({ storage, kv, key, mailbox, fetch = globalThis.fetch.bind(globalThis), today = () => wib() }) {
  if (!key) throw new Error('NOTA_KEY belum dipasang');
  const [{ data, save }, auth] = await Promise.all([openData({ storage, kv, key }), openAuth({ storage, kv, key })]);
  const api = createApi({ data, save, mailbox, today, logos: openLogos(storage, fetch) });

  return async function handle(request) {
    const json = (status, body, extra) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
    try {
      const url = new URL(request.url);
      const [, , name, id] = url.pathname.split('/');
      let body = {};
      if (request.method !== 'GET') {
        const origin = request.headers.get('origin');
        if (origin && origin !== url.origin) throw new Bad('Asal permintaan ditolak.', 403);
        if (!/^application\/json/.test(request.headers.get('content-type') || '')) throw new Bad('Permintaan harus JSON.', 415);
        const raw = await request.text();
        if (raw.length > 100_000) throw new Bad('Permintaan terlalu besar.', 413);
        try { body = Object(JSON.parse(raw || '{}')); } catch { throw new Bad('Permintaan tidak bisa dibaca.'); }
      }
      if (name === 'auth') {
        const [result, headers] = await auth.route(request, id, body);
        return json(200, result, headers);
      }
      if (!(await auth.valid(request))) throw new Bad('Masuk dulu.', 401);
      if (request.method === 'GET' && name === 'logo') {
        const logo = await api.logo(id);
        return new Response(logo.body, { headers: { 'Content-Type': logo.type, 'Cache-Control': 'private, max-age=86400' } });
      }
      const result = await api.call(request.method, name, id, body);
      // Akun yang diputus tidak boleh tertinggal di salinan versi lama.
      if (request.method === 'DELETE' && name === 'accounts') await kv.delete('data');
      return json(200, { ...result, login: true });
    } catch (error) {
      if (!error.status) console.error(error);
      return json(error.status ?? 500, { error: error.status ? error.message : 'Terjadi kesalahan di aplikasi.' });
    }
  };
}
