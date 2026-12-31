import { Bad } from '../../src/api.js';
import { b64, b64url, same, unb64, wib } from '../app.js';
import { lock, newVault, unlock, wrapper } from './brankas.js';

// Daftar pengguna, sesi, dan data untuk halaman master. Tidak menyimpan tagihan apa pun.
const DAY = 86400e3, MINUTE = 60e3;
const SESSION_DAYS = 30;
const ROUNDS = 3; // 3 x 100.000 putaran; 100.000 adalah batas sekali panggil di Cloudflare
const NAME = /^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$/;
const RESERVED = new Set(['admin', 'administrator', 'master', 'nota', 'root', 'support', 'bantuan', 'moderator', 'resmi', 'official', 'system']);
const COMMON = /^(?:(?:password|sandi|rahasia|qwerty|admin|indonesia|bismillah|sayang|iloveyou|welcome|kata ?sandi)[\d!@#.]*|(.)\1+|0?1234567\d*|987654321?0?|abcd1234|1q2w3e4r|qwertyuiop|asdfghjkl)$/i;
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // tanpa huruf yang mirip angka
const enc = new TextEncoder();

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, recovery TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'active', created TEXT NOT NULL, seen TEXT, consent TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_uid ON sessions (uid);
CREATE TABLE IF NOT EXISTS limits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS active (day TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (day, uid)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, target TEXT);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visitors (day TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (day, h)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS stats (day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, k)) WITHOUT ROWID;`;
// Kolom yang ditambahkan setelah versi pertama tayang.
const COLUMNS = [['users', 'vault', 'TEXT'], ['users', 'vault_code', 'TEXT'], ['users', 'last', 'INTEGER'], ['sessions', 'vault', 'TEXT']];

// sql(query, ...nilai) -> baris; erase(uid) menghapus ruang data milik satu pengguna.
export async function openDirectory({ sql, key, masterCode, erase, mute = async () => {}, now = () => Date.now() }) {
  if (!key) throw new Error('NOTA_KEY belum dipasang');
  for (const [table, column, type] of COLUMNS) if (!sql(`SELECT name FROM pragma_table_info('${table}')`).some((c) => c.name === column)) sql(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  const mac = await crypto.subtle.importKey('raw', enc.encode(`nota-direktori:${key}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const seal = async (kind, value) => b64url(new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(`${kind}:${value}`))));
  const one = (q, ...v) => sql(q, ...v)[0];
  const today = () => wib(new Date(now()));
  const log = (who, what, target = null) => sql('INSERT INTO log (at, who, what, target) VALUES (?, ?, ?, ?)', new Date(now()).toISOString(), who, what, target);

  async function hash(password, salt) {
    let bits = enc.encode(password);
    for (let i = 0; i < ROUNDS; i++) {
      const base = await crypto.subtle.importKey('raw', bits, 'PBKDF2', false, ['deriveBits']);
      bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, base, 256));
    }
    // hash: tanpa NOTA_KEY, isi tabel saja tidak bisa ditebak. kek: pembuka brankas, tidak pernah disimpan.
    return { hash: await seal('sandi', b64(bits)), kek: await wrapper(bits, 'sandi') };
  }
  const NOBODY = { salt: b64(new Uint8Array(16)), hash: 'x'.repeat(43) };
  async function matches(user, password) {
    const got = await hash(password, unb64((user ?? NOBODY).salt));
    return same(enc.encode(got.hash), enc.encode((user ?? NOBODY).hash)) && user ? got.kek : null;
  }
  // Akun lama belum punya brankas; dibuat saat pertama kali masuk dengan kata sandi.
  async function openVault(id, kek) {
    if (!one('SELECT vault FROM users WHERE id = ?', id)?.vault) {
      const made = await lock(kek, newVault(), id);
      sql('UPDATE users SET vault = ? WHERE id = ? AND vault IS NULL', made, id);
    }
    return unlock(kek, one('SELECT vault FROM users WHERE id = ?', id).vault, id);
  }
  const plain = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const codeKey = (code) => wrapper(plain(code), 'kode');
  const tally = (k, day = today()) => sql('INSERT INTO stats (day, k, n) VALUES (?, ?, 1) ON CONFLICT (day, k) DO UPDATE SET n = n + 1', day, k);

  /* ---------- Batas percobaan ---------- */
  const left = async (kind, value, max) => {
    const k = await seal('batas', `${kind}:${value}`); // alamat IP tidak disimpan apa adanya
    return { k, full: (one('SELECT n FROM limits WHERE k = ? AND until > ?', k, now())?.n ?? 0) >= max };
  };
  async function spend(rules, message = 'Terlalu banyak percobaan. Coba lagi beberapa saat lagi.') {
    const keys = [];
    for (const [kind, value, max, ms] of rules) keys.push({ ...(await left(kind, value, max)), ms });
    // Tanpa jeda di antara memeriksa dan mencatat, jadi percobaan serentak tetap terhitung.
    for (const { k } of keys) sql('DELETE FROM limits WHERE k = ? AND until <= ?', k, now());
    if (keys.some(({ k }, i) => (one('SELECT n FROM limits WHERE k = ?', k)?.n ?? 0) >= rules[i][2])) throw new Bad(message, 429);
    for (const { k, ms } of keys) sql('INSERT INTO limits (k, n, until) VALUES (?, 1, ?) ON CONFLICT (k) DO UPDATE SET n = n + 1', k, now() + ms);
    return () => { for (const { k } of keys) sql('UPDATE limits SET n = n - 1 WHERE k = ? AND n > 0', k); };
  }

  /* ---------- Sesi ---------- */
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  const cookie = (value, age) => ({ 'Set-Cookie': `__Host-nota=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}` });
  const tokenOf = (request) => /(?:^|;\s*)__Host-nota=([\w-]{43})(?:;|$)/.exec(request.headers.get('cookie') || '')?.[1];
  async function session(uid, vault) {
    const token = b64url(random(32));
    const row = [await seal('sesi', token), uid, now() + SESSION_DAYS * DAY, vault ? await lock(await wrapper(token, 'sesi'), vault, uid) : null];
    sql('INSERT INTO sessions (token, uid, expires, vault) VALUES (?, ?, ?, ?)', ...row);
    // Paling banyak 10 perangkat; yang paling lama keluar sendiri.
    sql('DELETE FROM sessions WHERE uid = ? AND token NOT IN (SELECT token FROM sessions WHERE uid = ? ORDER BY expires DESC LIMIT 10)', uid, uid);
    return cookie(token, SESSION_DAYS * 86400);
  }
  // Kunci brankas pemilik sesi ini; null untuk sesi lama yang dibuat sebelum ada brankas.
  async function vaultOf(request, uid) {
    const token = tokenOf(request);
    const kept = one('SELECT vault FROM sessions WHERE token = ? AND uid = ?', await seal('sesi', token), uid)?.vault;
    return kept ? unlock(await wrapper(token, 'sesi'), kept, uid) : null;
  }
  let cleaned = '';
  function touch(user) {
    const day = today();
    if (user.seen !== day) {
      sql('UPDATE users SET seen = ? WHERE id = ?', day, user.id);
      sql('INSERT OR IGNORE INTO active (day, uid) VALUES (?, ?)', day, user.id);
    }
    if (now() - (user.last ?? 0) > 2 * MINUTE) sql('UPDATE users SET last = ? WHERE id = ?', now(), user.id);
    if (cleaned === day) return;
    cleaned = day;
    sql('DELETE FROM sessions WHERE expires <= ?', now());
    sql('DELETE FROM limits WHERE until <= ?', now());
    sql('DELETE FROM active WHERE day < ?', wib(new Date(now() - 90 * DAY)));
    sql("INSERT OR REPLACE INTO stats (day, k, n) SELECT day, 'pengunjung', COUNT(*) FROM visitors WHERE day < ? GROUP BY day", day);
    sql('DELETE FROM visitors WHERE day < ?', day);
    sql('DELETE FROM stats WHERE day < ?', wib(new Date(now() - 90 * DAY)));
    sql('DELETE FROM log WHERE at < ?', new Date(now() - 365 * DAY).toISOString());
  }
  async function who(request) {
    const token = tokenOf(request);
    if (!token) return null;
    const user = one("SELECT u.* FROM sessions s JOIN users u ON u.id = s.uid WHERE s.token = ? AND s.expires > ? AND u.status = 'active'", await seal('sesi', token), now());
    if (user) touch(user);
    return user ?? null;
  }

  /* ---------- Aturan isian ---------- */
  const nameOf = (v) => String(v ?? '').trim().toLowerCase();
  function goodPassword(value, name, min = 10) {
    const p = String(value ?? '');
    if (p.length < min) throw new Bad(`Kata sandi minimal ${min} karakter.`);
    if (p.length > 200) throw new Bad('Kata sandi terlalu panjang.');
    if (COMMON.test(p) || p.toLowerCase().replaceAll(name, '').length < 6) throw new Bad('Kata sandi ini mudah ditebak. Pakai gabungan beberapa kata, jangan hanya nama pengguna.');
    return p;
  }
  function newCode() {
    // Buang nilai yang membuat sebagian huruf lebih sering muncul.
    const out = [];
    while (out.length < 20) for (const v of random(32)) if (v < 240 && out.length < 20) out.push(ALPHABET[v % 30]);
    return out.join('').replace(/.{5}(?=.)/g, '$&-');
  }
  const codeSeal = (code) => seal('pulih', plain(code));
  const view = (u) => ({ name: u.name, master: u.role === 'master', created: u.created });
  // Terbuka sampai master aktif, lalu tertutup sampai master membukanya sendiri.
  const setting = (k) => one('SELECT v FROM settings WHERE k = ?', k)?.v;
  const isOpen = () => (setting('open') ?? (setting('master-dipakai') ? '0' : '1')) === '1';

  /* ---------- Rute ---------- */
  const guest = {
    async daftar(body, ip) {
      if (!isOpen()) throw new Bad('Pendaftaran sedang ditutup.', 403);
      const name = nameOf(body.name);
      if (!NAME.test(name) || /[._]{2}/.test(name)) throw new Bad('Nama pengguna 3 sampai 30 karakter: huruf, angka, titik, atau garis bawah.');
      if (RESERVED.has(name)) throw new Bad('Nama pengguna itu tidak bisa dipakai.');
      const password = goodPassword(body.password, name);
      if (body.setuju !== true) throw new Bad('Setujui dulu syarat dan kebijakan privasinya.');
      await spend([['daftar', ip, 20, 60 * MINUTE], ['daftar-semua', '', 500, DAY]], 'Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti.');
      if (one('SELECT 1 FROM users WHERE name = ?', name)) throw new Bad('Nama pengguna itu sudah dipakai.', 409);
      const salt = b64(random(16)), code = newCode(), id = crypto.randomUUID();
      const made = await hash(password, unb64(salt)), vault = newVault();
      const values = [id, name, salt, made.hash, await codeSeal(code), today(), new Date(now()).toISOString(), await lock(made.kek, vault, id), await lock(await codeKey(code), vault, id)];
      if (one('SELECT 1 FROM users WHERE name = ?', name)) throw new Bad('Nama pengguna itu sudah dipakai.', 409);
      sql('INSERT INTO users (id, name, salt, hash, recovery, created, consent, vault, vault_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', ...values);
      return [{ code, user: view({ name, created: today() }) }, await session(id, vault)];
    },
    async masuk(body, ip) {
      const name = nameOf(body.name).slice(0, 60);
      const refund = await spend([['masuk-ip', ip, 30, 15 * MINUTE], ['masuk-pasang', `${ip}|${name}`, 8, 15 * MINUTE], ['masuk-nama', name, 60, 15 * MINUTE]], 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.');
      const user = one('SELECT * FROM users WHERE name = ?', name);
      const kek = await matches(user, String(body.password ?? '').slice(0, 200));
      if (!kek) { tally('gagal'); throw new Bad('Nama pengguna atau kata sandi salah.', 401); }
      refund();
      if (user.status !== 'active') throw new Bad('Akun ini dinonaktifkan pengelola.', 403);
      tally('masuk');
      return [{ user: view(user) }, await session(user.id, await openVault(user.id, kek))];
    },
    async pulihkan(body, ip) {
      const name = nameOf(body.name).slice(0, 60);
      await spend([['pulih-ip', ip, 10, 60 * MINUTE], ['pulih-nama', name, 10, 60 * MINUTE]]);
      const user = one("SELECT * FROM users WHERE name = ? AND status = 'active'", name);
      const given = await codeSeal(body.code);
      if (!same(enc.encode(given), enc.encode(user?.recovery ?? 'x'.repeat(43))) || !user) throw new Bad('Nama pengguna atau kode pemulihan salah.', 401);
      // Kode lama yang dibuat sebelum ada brankas tidak bisa membukanya; email perlu dihubungkan ulang.
      const vault = user.vault_code ? await unlock(await codeKey(body.code), user.vault_code, user.id) : newVault();
      const code = await setPassword(user, body.password, vault, given);
      return [{ code, user: view(user) }, await session(user.id, vault)];
    },
  };
  // expect: kode pemulihan yang sedang dipakai; kode baru dibuat untuk menggantikannya.
  async function setPassword(user, value, vault, expect) {
    const password = goodPassword(value, user.name, user.role === 'master' ? 12 : 10);
    const salt = b64(random(16)), made = await hash(password, unb64(salt));
    const code = expect ? newCode() : null, sealed = code && await codeSeal(code);
    const locked = await lock(made.kek, vault, user.id), lockedCode = code && await lock(await codeKey(code), vault, user.id);
    // Kode pemulihan hanya berlaku sekali, walau dikirim dua kali bersamaan.
    if (expect && one('SELECT recovery FROM users WHERE id = ?', user.id)?.recovery !== expect) throw new Bad('Kode pemulihan sudah dipakai.', 409);
    sql('UPDATE users SET salt = ?, hash = ?, recovery = COALESCE(?, recovery), vault = ?, vault_code = COALESCE(?, vault_code) WHERE id = ?', salt, made.hash, sealed, locked, lockedCode, user.id);
    sql('DELETE FROM sessions WHERE uid = ?', user.id);
    return code;
  }
  async function confirm(user, password) {
    const refund = await spend([['pastikan', user.id, 10, 15 * MINUTE]]);
    const kek = await matches(user, String(password ?? '').slice(0, 200));
    if (!kek) throw new Bad('Kata sandi salah.', 403);
    refund();
    return kek;
  }

  async function remove(uid) {
    await erase(uid); // data dulu; bila gagal, akun masih ada untuk mencoba lagi
    for (const [table, column] of [['sessions', 'uid'], ['active', 'uid'], ['users', 'id']]) sql(`DELETE FROM ${table} WHERE ${column} = ?`, uid);
  }

  const account = {
    async sandi(user, body) {
      const vault = await openVault(user.id, await confirm(user, body.old));
      await setPassword(user, body.password, vault);
      return [{ ok: true }, await session(user.id, vault)];
    },
    async kode(user, body) {
      const vault = await openVault(user.id, await confirm(user, body.password));
      const code = newCode();
      sql('UPDATE users SET recovery = ?, vault_code = ? WHERE id = ?', await codeSeal(code), await lock(await codeKey(code), vault, user.id), user.id);
      return [{ code }];
    },
    async 'keluar-semua'(user, body, request) {
      const vault = await vaultOf(request, user.id);
      sql('DELETE FROM sessions WHERE uid = ?', user.id);
      return [{ ok: true }, await session(user.id, vault)];
    },
    async hapus(user, body) {
      await confirm(user, body.password);
      if (user.role === 'master') throw new Bad('Akun master tidak bisa dihapus dari sini.', 403);
      await remove(user.id);
      return [{ ok: true }, cookie('', 0)];
    },
    async master(user, body) {
      await spend([['kode-master', user.id, 5, 60 * MINUTE], ['kode-master-semua', '', 50, DAY]]);
      const clean = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const given = await seal('master', clean(body.code)), want = await seal('master', clean(masterCode));
      if (clean(masterCode).length < 16 || !same(enc.encode(given), enc.encode(want))) throw new Bad('Kode master salah.', 403);
      if (one("SELECT 1 FROM settings WHERE k = 'master-dipakai' AND v = ?", want)) throw new Bad('Kode master sudah pernah dipakai.', 409);
      sql("INSERT INTO settings (k, v) VALUES ('master-dipakai', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", want);
      sql("UPDATE users SET role = 'master' WHERE id = ?", user.id);
      log(user.name, 'menjadi master');
      return [{ user: view({ ...user, role: 'master' }) }];
    },
  };

  const PAGE = 50;
  function dashboard(params) {
    const day = today(), ago = (n) => wib(new Date(now() - n * DAY));
    const count = (q, ...v) => one(`SELECT COUNT(*) AS n FROM ${q}`, ...v).n;
    const stat = (d, k) => one('SELECT n FROM stats WHERE day = ? AND k = ?', d, k)?.n ?? 0;
    const byDay = (q) => Object.fromEntries(sql(q, ago(29)).map((r) => [r.day, r.n]));
    const joined = byDay('SELECT created AS day, COUNT(*) AS n FROM users WHERE created >= ? GROUP BY created');
    const used = byDay('SELECT day, COUNT(*) AS n FROM active WHERE day >= ? GROUP BY day');
    const find = `%${nameOf(params.get('q')).replace(/[\\%_]/g, '\\$&')}%`;
    const page = Math.max(0, Math.min(1e6, Number.parseInt(params.get('page'), 10) || 0));
    return {
      today: day, open: isOpen(),
      total: count('users'), blocked: count("users WHERE status = 'blocked'"),
      activeToday: count('active WHERE day = ?', day),
      active7: count('(SELECT DISTINCT uid FROM active WHERE day >= ?)', ago(6)),
      active30: count('(SELECT DISTINCT uid FROM active WHERE day >= ?)', ago(29)),
      new7: count('users WHERE created >= ?', ago(6)),
      online: count('users WHERE last > ?', now() - 5 * MINUTE),
      loginToday: stat(day, 'masuk'), failedToday: stat(day, 'gagal'), visitorsToday: count('visitors WHERE day = ?', day),
      days: Array.from({ length: 30 }, (_, i) => ago(29 - i)).map((d) => ({ day: d, joined: joined[d] ?? 0, active: used[d] ?? 0, login: stat(d, 'masuk'), failed: stat(d, 'gagal'), visitors: d === day ? count('visitors WHERE day = ?', day) : stat(d, 'pengunjung') })),
      found: count("users WHERE name LIKE ? ESCAPE '\\'", find), page, size: PAGE,
      users: sql(`SELECT id, name, role, status, created, seen FROM users WHERE name LIKE ? ESCAPE '\\' ORDER BY created DESC, name LIMIT ${PAGE} OFFSET ?`, find, page * PAGE),
      log: sql('SELECT at, who, what, target FROM log ORDER BY id DESC LIMIT 30'),
    };
  }
  const master = {
    async blokir(user, body) {
      const target = one('SELECT * FROM users WHERE id = ?', String(body.id ?? ''));
      if (!target) throw new Bad('Pengguna tidak ditemukan.', 404);
      if (target.role === 'master') throw new Bad('Akun master tidak bisa diblokir.', 403);
      const blocked = body.blocked === true;
      sql('UPDATE users SET status = ? WHERE id = ?', blocked ? 'blocked' : 'active', target.id);
      if (blocked) { sql('DELETE FROM sessions WHERE uid = ?', target.id); await mute(target.id); }
      log(user.name, blocked ? 'memblokir' : 'membuka blokir', target.name);
    },
    // Untuk permintaan hapus dari orang yang tidak bisa masuk. Harus diblokir dulu supaya tidak terjadi karena salah tekan.
    async hapus(user, body) {
      const target = one("SELECT * FROM users WHERE id = ? AND role = 'user'", String(body.id ?? ''));
      if (!target) throw new Bad('Pengguna tidak ditemukan.', 404);
      if (target.status !== 'blocked') throw new Bad('Blokir dulu pengguna ini.', 409);
      await remove(target.id);
      log(user.name, 'menghapus akun', target.name);
    },
    pendaftaran(user, body) {
      const open = body.open === true;
      sql("INSERT INTO settings (k, v) VALUES ('open', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", open ? '1' : '0');
      log(user.name, open ? 'membuka pendaftaran' : 'menutup pendaftaran');
    },
  };

  const own = (table, key) => (Object.hasOwn(table, key ?? '') ? table[key] : null);
  return {
    who, vaultOf,
    // Mengembalikan [isi, header tambahan].
    async route({ request, name, action, body, params, ip }) {
      const get = request.method === 'GET';
      if (name === 'auth') {
        if (get) {
          const user = await who(request);
          if (!user) sql('INSERT OR IGNORE INTO visitors (day, h) VALUES (?, ?)', today(), await seal('pengunjung', `${today()}|${ip}`));
          return [{ publik: true, open: isOpen(), user: user && view(user) }];
        }
        if (action === 'keluar') {
          const token = tokenOf(request);
          if (token) sql('DELETE FROM sessions WHERE token = ?', await seal('sesi', token));
          return [{ ok: true }, cookie('', 0)];
        }
        const run = own(guest, action);
        if (run) return run(body, ip);
      }
      const user = await who(request);
      if (!user) throw new Bad('Masuk dulu.', 401);
      if (name === 'akun' && !get && own(account, action)) return account[action](user, body, request);
      if (name === 'master') {
        if (user.role !== 'master') throw new Bad('Alamat tidak ditemukan.', 404);
        if (!get) {
          const run = own(master, action);
          if (!run) throw new Bad('Alamat tidak ditemukan.', 404);
          await run(user, body);
        }
        return [dashboard(params)];
      }
      throw new Bad('Alamat tidak ditemukan.', 404);
    },
  };
}
