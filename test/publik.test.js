import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { openDirectory, SCHEMA } from '../cloudflare/publik/direktori.js';
import { directoryHandler, gateway, userHandler } from '../cloudflare/publik/layanan.js';

const MASTER = 'ABCDE-FGHJK-LMNPQ-RSTVW';
const SITE = 'https://nota.test';
async function world() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const stores = new Map(), rooms = new Map();
  let clock = Date.parse('2026-12-31T05:00:00Z');
  const now = () => clock;
  const store = (uid) => {
    if (!stores.has(uid)) {
      const map = new Map();
      stores.set(uid, { map, setAlarm: async (t) => { map.alarm = t; }, deleteAlarm: async () => { map.alarm = null; }, get: async (k) => map.get(k), delete: async (k) => map.delete(k), put: async (k, v) => { for (const [a, b] of typeof k === 'object' ? Object.entries(k) : [[k, v]]) map.set(a, structuredClone(b)); } });
    }
    return stores.get(uid);
  };
  const handler = directoryHandler(await openDirectory({
    sql: (q, ...v) => { const s = db.prepare(q); return /^\s*SELECT/i.test(q) ? s.all(...v) : (s.run(...v), []); },
    key: 'kunci', masterCode: MASTER, now, mute: async (uid) => (await rooms.get(uid))?.mute(), erase: async (uid) => { stores.delete(uid); rooms.delete(uid); },
  }));
  const pushed = [], mail = { verify: [], scan: [] };
  const remote = {
    verify: async (a) => { mail.verify.push(a); if (a.password !== 'abcdabcdabcdabcd') throw new Error('Email atau app password ditolak.'); },
    scan: async (a) => { mail.scan.push(a); return { events: [], seen: new Set(), cursors: {}, truncated: false }; },
  };
  const push = { status: 201 };
  const user = (uid) => ({ fetch: async (r, vault) => { if (!rooms.has(uid)) rooms.set(uid, userHandler({ storage: store(uid), key: 'kunci', uid, mailbox: remote, now, today: () => new Date(clock + 7 * 3600e3).toISOString().slice(0, 10), fetch: async (url, o) => { pushed.push({ url, ...o }); return new Response(null, { status: push.status }); } })); return (await rooms.get(uid))(r, vault); } });
  function browser(ip = '1.1.1.1') {
    let cookie = '';
    const call = async (method, path, body, headers = {}) => {
      const res = await gateway(new Request(`${SITE}/api/${path}`, { method, headers: { 'content-type': 'application/json', origin: SITE, 'cf-connecting-ip': ip, ...(cookie && { cookie }), ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }), { directory: { fetch: handler }, user });
      const set = res.headers.get('set-cookie');
      if (set) { cookie = set.split(';')[0]; call.attributes = set; }
      return { status: res.status, body: await res.json() };
    };
    call.cookie = () => cookie;
    return call;
  }
  const join = async (name, password = 'kopi susu pagi', ip) => {
    const call = browser(ip);
    const r = await call('POST', 'auth/daftar', { name, password, setuju: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return Object.assign(call, { code: r.body.code });
  };
  return { mail, restart: () => rooms.clear(), pushed, push, wake: async (uid) => (await rooms.get(uid)).alarm(), db, stores, browser, join, forward: (ms) => { clock += ms; } };
}
const bill = { name: 'Rahasia Ani', amount: 100000, nextDate: '2027-01-05', cycle: 'monthly' };

test('pendaftaran: isian lemah ditolak, sandi dan kode tidak tersimpan apa adanya', async () => {
  const { db, browser, join } = await world();
  const call = browser();
  const tries = [
    [{ name: 'ab', password: 'kopi susu pagi', setuju: true }, 400], [{ name: "a'; DROP TABLE users;--", password: 'kopi susu pagi', setuju: true }, 400],
    [{ name: 'admin', password: 'kopi susu pagi', setuju: true }, 400], [{ name: 'ani.w', password: 'pendek', setuju: true }, 400],
    [{ name: 'ani.w', password: 'password123', setuju: true }, 400], [{ name: 'ani.w', password: 'xani.w2026', setuju: true }, 400],
    [{ name: 'ani.w', password: 'kopi susu pagi' }, 400],
  ];
  for (const [body, status] of tries) assert.equal((await call('POST', 'auth/daftar', body)).status, status, JSON.stringify(body));
  const ani = await join('Ani.W');
  assert.match(ani.code, /^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/);
  assert.match(ani.attributes, /^__Host-nota=.*; Path=\/; HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await browser()('POST', 'auth/daftar', { name: 'ani.w', password: 'kopi susu pagi', setuju: true })).status, 409);
  const dump = JSON.stringify(['users', 'sessions', 'limits', 'log'].map((t) => db.prepare(`SELECT * FROM ${t}`).all()));
  for (const secret of ['kopi susu', ani.code, ani.code.replaceAll('-', ''), ani.cookie().split('=')[1], '1.1.1.1']) assert.ok(!dump.includes(secret), secret);
});

test('data tiap orang terpisah, terenkripsi, dan tidak bisa dijangkau orang lain', async () => {
  const { db, stores, browser, join } = await world();
  const ani = await join('ani'), budi = await join('budi');
  const mine = (await ani('POST', 'subscriptions', bill)).body.subscriptions[0];
  assert.equal((await budi('GET', 'state')).body.subscriptions.length, 0);
  const id = encodeURIComponent(mine.id);
  for (const [m, p, b] of [['PATCH', `subscriptions/${id}`, { amount: 1 }], ['DELETE', `subscriptions/${id}`], ['POST', `payments/${id}`, { due: mine.nextDate }]]) assert.equal((await budi(m, p, b)).status, 404, p);
  // Menyamar lewat header internal.
  const uid = db.prepare("SELECT id FROM users WHERE name = 'ani'").get().id;
  assert.equal((await budi('GET', 'state', null, { 'x-nota-uid': uid, 'X-Nota-Key': 'x' })).body.subscriptions.length, 0);
  assert.equal((await browser()('GET', 'state', null, { 'x-nota-uid': uid })).status, 401);
  for (const path of ['periksa', 'ekspor', 'state', 'logo/x', 'master', 'akun/hapus']) assert.equal((await browser()('GET', path)).status, 401, path);
  const raw = Buffer.concat([...stores.get(uid).map.values()].filter((v) => v instanceof Uint8Array).map((v) => Buffer.from(v)));
  assert.ok(raw.length > 50 && !raw.includes('Rahasia'));
  assert.equal((await ani('GET', 'ekspor')).body.catatan[0].name, 'Rahasia Ani');
});

test('permintaan dari situs lain, format lain, dan nama rute ajaib ditolak', async () => {
  const { join, browser } = await world();
  const ani = await join('ani');
  assert.equal((await ani('POST', 'subscriptions', bill, { origin: 'https://jahat.test' })).status, 403);
  assert.equal((await ani('POST', 'subscriptions', bill, { origin: '' })).status, 403);
  assert.equal((await ani('POST', 'subscriptions', bill, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await ani('POST', 'subscriptions', { name: 'x'.repeat(60_000) })).status, 413);
  for (const p of ['auth/constructor', 'auth/__proto__', 'akun/toString', 'master/constructor', 'subscriptions/%E0%A4%A']) assert.equal((await ani('POST', p, {})).status, 404, p);
  assert.equal((await ani('DELETE', 'subscriptions/__proto__')).status, 404);
  assert.equal((await ani('POST', 'subscriptions', { ...bill, payUrl: 'javascript:alert(1)' })).status, 400);
  assert.equal((await browser()('GET', 'state', null, { cookie: `__Host-nota=${'A'.repeat(43)}` })).status, 401);
});

test('tebak sandi dibatasi, juga serentak; pemilik di jaringan lain tetap bisa masuk', async () => {
  const { browser, join, forward } = await world();
  await join('ani');
  const thief = browser('6.6.6.6');
  const tries = await Promise.all(Array.from({ length: 20 }, (_, i) => thief('POST', 'auth/masuk', { name: 'ani', password: `tebakan ke ${i}` })));
  assert.equal(tries.filter((r) => r.status === 401).length, 8);
  assert.equal((await thief('POST', 'auth/masuk', { name: 'ani', password: 'kopi susu pagi' })).status, 429);
  assert.equal((await browser('2.2.2.2')('POST', 'auth/masuk', { name: 'ANI ', password: 'kopi susu pagi' })).status, 200);
  const [no, wrong] = [await browser('3.3.3.3')('POST', 'auth/masuk', { name: 'tidakada', password: 'x' }), await browser('3.3.3.3')('POST', 'auth/masuk', { name: 'ani', password: 'x' })];
  assert.deepEqual(no, wrong, 'pesan tidak membocorkan nama yang terdaftar');
  forward(16 * 60e3);
  assert.equal((await thief('POST', 'auth/masuk', { name: 'ani', password: 'kopi susu pagi' })).status, 200);
});

test('sesi: keluar, ganti sandi, kedaluwarsa, dan kode pemulihan sekali pakai', async () => {
  const { browser, join, forward } = await world();
  const hp = await join('ani'), laptop = browser('2.2.2.2');
  await laptop('POST', 'auth/masuk', { name: 'ani', password: 'kopi susu pagi' });
  const stolen = laptop.cookie();
  await laptop('POST', 'auth/keluar');
  assert.equal((await browser()('GET', 'state', null, { cookie: stolen })).status, 401, 'cookie lama mati setelah keluar');
  await laptop('POST', 'auth/masuk', { name: 'ani', password: 'kopi susu pagi' });
  assert.equal((await hp('POST', 'akun/sandi', { old: 'salah', password: 'teh manis sore' })).status, 403);
  assert.equal((await hp('POST', 'akun/sandi', { old: 'kopi susu pagi', password: 'teh manis sore' })).status, 200);
  assert.deepEqual([(await hp('GET', 'state')).status, (await laptop('GET', 'state')).status], [200, 401]);
  const lost = browser('4.4.4.4');
  assert.equal((await lost('POST', 'auth/pulihkan', { name: 'ani', code: 'AAAAA-AAAAA-AAAAA-AAAAA', password: 'air putih malam' })).status, 401);
  const both = await Promise.all([1, 2].map(() => browser('4.4.4.4')('POST', 'auth/pulihkan', { name: 'ani', code: hp.code.toLowerCase(), password: 'air putih malam' })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await hp('GET', 'state')).status, 401);
  assert.equal((await lost('POST', 'auth/masuk', { name: 'ani', password: 'air putih malam' })).status, 200);
  forward(31 * 86400e3);
  assert.equal((await lost('GET', 'state')).status, 401);
});

test('master: hanya lewat kode sekali pakai, melihat angka tanpa isi tagihan, bisa memblokir', async () => {
  const { stores, browser, join, forward } = await world();
  const bos = await join('bos.nota'), ani = await join('ani'), budi = await join('budi');
  await ani('POST', 'subscriptions', bill);
  for (const m of ['GET', 'POST']) assert.equal((await ani(m, m === 'GET' ? 'master' : 'master/pendaftaran', { open: false })).status, 404);
  assert.equal((await ani('POST', 'akun/master', { code: 'SALAH' })).status, 403);
  assert.equal((await bos('POST', 'akun/master', { code: MASTER })).status, 200);
  assert.equal((await budi('POST', 'akun/master', { code: MASTER })).status, 409);
  const { body } = await bos('GET', 'master?q=an');
  assert.deepEqual([body.total, body.activeToday, body.new7, body.found, body.users[0].name], [3, 3, 3, 1, 'ani']);
  assert.ok(!/Rahasia|100000|hash|salt|recovery/.test(JSON.stringify(body)));
  assert.equal((await bos('GET', 'master?q=%25')).body.found, 0);
  const id = body.users[0].id;
  assert.equal((await bos('POST', 'master/blokir', { id, blocked: true })).body.blocked, 1);
  assert.equal((await ani('GET', 'state')).status, 401);
  assert.equal((await ani('POST', 'auth/masuk', { name: 'ani', password: 'kopi susu pagi' })).status, 403);
  assert.equal((await ani('POST', 'master/hapus', { id })).status, 401);
  await bos('POST', 'master/blokir', { id, blocked: false });
  assert.equal((await bos('POST', 'master/hapus', { id })).status, 409, 'harus diblokir dulu');
  assert.equal((await ani('POST', 'auth/masuk', { name: 'ani', password: 'kopi susu pagi' })).status, 200);
  const citra = () => browser()('POST', 'auth/daftar', { name: 'citra', password: 'kopi susu pagi', setuju: true });
  assert.equal((await citra()).status, 403, 'tertutup begitu master aktif');
  assert.equal((await bos('POST', 'master/pendaftaran', { open: true })).body.open, true);
  assert.equal((await citra()).status, 200);
  await bos('POST', 'master/pendaftaran', { open: false });
  const budiId = (await bos('GET', 'master?q=budi')).body.users[0].id;
  await budi('POST', 'subscriptions', bill);
  await bos('POST', 'master/blokir', { id: budiId, blocked: true });
  assert.equal((await bos('POST', 'master/hapus', { id: budiId })).body.found, 3);
  assert.ok(!stores.has(budiId), 'datanya ikut terhapus');
  forward(8 * 86400e3);
  const later = (await bos('GET', 'master')).body;
  assert.deepEqual([later.activeToday, later.active7, later.active30, later.new7], [1, 1, 2, 0]); // citra mendaftar tapi belum pernah membuka Nota
});

test('hapus akun: akun dan datanya hilang', async () => {
  const { db, stores, join } = await world();
  const ani = await join('ani');
  await ani('POST', 'subscriptions', bill);
  assert.equal(stores.size, 1);
  assert.equal((await ani('POST', 'akun/hapus', { password: 'salah' })).status, 403);
  assert.equal((await ani('POST', 'akun/hapus', { password: 'kopi susu pagi' })).status, 200);
  assert.equal(stores.size, 0);
  for (const t of ['users', 'sessions', 'active']) assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
  assert.equal((await ani('GET', 'state')).status, 401);
});

test('pengingat: terkirim tepat hari, tanpa isi tagihan, hanya ke layanan push resmi', async () => {
  const { db, stores, pushed, push, wake, join, forward } = await world();
  const ani = await join('ani'), budi = await join('budi');
  const uid = db.prepare("SELECT id FROM users WHERE name = 'ani'").get().id;
  await ani('POST', 'subscriptions', bill); // jatuh tempo 5 Januari, hari ini 31 Desember 12.00 WIB
  const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
  const on = (e, more) => ani('POST', 'pengingat', { endpoint: e, days: [3, 0], hour: 8, amount: false, ...more });
  for (const bad of ['http://fcm.googleapis.com/x', 'https://jahat.test/x', 'https://fcm.googleapis.com.jahat.test/', 'https://127.0.0.1/', 'https://fcm.googleapis.com:8443/', 'x']) assert.equal((await on(bad)).status, 400, bad);
  assert.equal((await on(endpoint, { days: [] })).status, 400);
  assert.equal((await on(endpoint, { hour: 99 })).status, 400);
  const set = await on(endpoint);
  assert.equal(set.body.devices, 1);
  assert.ok(!JSON.stringify(set.body).includes('private') && !JSON.stringify((await ani('GET', 'ekspor')).body).includes('fcm'));
  assert.equal(new Date(stores.get(uid).map.alarm).toISOString(), '2027-01-01T01:00:00.000Z');
  forward(20 * 3600e3); await wake(uid);
  assert.equal(pushed.length, 0, 'H-4 tidak diingatkan');
  forward(24 * 3600e3); await wake(uid);
  assert.equal(pushed.length, 1, 'H-3 diingatkan');
  const { headers, body, url } = pushed[0];
  assert.equal(url, endpoint);
  assert.equal(body, undefined);
  const [, jwt, k] = headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);
  const [h, p, sig] = jwt.split('.');
  const key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(sig, 'base64url'), Buffer.from(`${h}.${p}`)));
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud, 'https://fcm.googleapis.com');
  assert.deepEqual((await ani('GET', 'pengingat')).body.pesan, { title: 'Tagihan Rahasia Ani 3 hari lagi', body: 'Ketuk untuk melihat rinciannya.' });
  assert.match((await on(endpoint, { amount: true })).body.pesan.body, /Rp 100\.000/);
  assert.equal((await budi('GET', 'pengingat')).body.pesan.title, 'Pengingat sudah aktif');
  assert.equal((await budi('POST', 'pengingat/uji')).status, 400);
  push.status = 410; // perangkat sudah mencabut izin
  await ani('POST', 'pengingat/uji');
  assert.equal((await ani('GET', 'state')).body.pengingat, 0);
  push.status = 201; await on(endpoint);
  assert.equal((await ani('POST', 'pengingat/mati', { endpoint })).body.devices, 0);
  assert.equal(stores.get(uid).map.alarm, null);
});

const box = { email: 'ani@contoh.id', password: 'abcd abcd abcd abcd', provider: 'gmail', setuju: true };
const settle = () => new Promise((r) => setTimeout(r, 20));
test('email: app password tidak bisa dibuka dari isi penyimpanan, bahkan dengan kunci server', async () => {
  const { db, stores, mail, restart, join, browser, forward } = await world();
  const ani = await join('ani'), budi = await join('budi');
  assert.equal((await ani('POST', 'accounts', { ...box, setuju: false })).status, 400);
  assert.equal((await ani('POST', 'accounts', { ...box, password: 'salah' })).status, 400);
  const linked = await ani('POST', 'accounts', box);
  assert.equal(linked.status, 200, JSON.stringify(linked.body));
  await settle();
  assert.equal(mail.scan[0].password, 'abcdabcdabcdabcd');
  // Penyerang memegang semua tabel DAN kunci server: isi ruang pengguna terbaca, app password tetap terkunci.
  const uid = db.prepare("SELECT id FROM users WHERE name = 'ani'").get().id;
  const { openData } = await import('../cloudflare/app.js');
  const { data } = await openData({ storage: stores.get(uid), kv: { get: async () => null }, key: `kunci:${uid}` });
  assert.equal(data.accounts[0].email, 'ani@contoh.id');
  const dump = JSON.stringify([data, ...['users', 'sessions'].map((t) => db.prepare(`SELECT * FROM ${t}`).all())]);
  assert.ok(!dump.includes('abcdabcd') && !dump.includes('kopi susu'));
  // Tidak pernah dikirim balik ke browser, juga lewat ekspor.
  const out = JSON.stringify([linked.body, (await ani('GET', 'state')).body, (await ani('GET', 'ekspor')).body]);
  assert.ok(!out.includes('abcdabcd') && !out.includes(data.accounts[0].password) && !out.includes('vault'));
  const id = data.accounts[0].id;
  for (const [m, p] of [['POST', `scan/${id}`], ['DELETE', `accounts/${id}`]]) assert.equal((await budi(m, p)).status, 404);

  // Tetap terbuka setelah mesin dinyalakan ulang, masuk lagi, ganti sandi, dan pemulihan.
  const works = async (who, label) => { const n = mail.scan.length; restart(); await who('POST', `scan/${id}`); await settle(); assert.equal(mail.scan.length, n + 1, label); assert.equal(mail.scan.at(-1).password, 'abcdabcdabcdabcd', label); };
  await works(ani, 'mesin baru');
  await ani('POST', 'akun/sandi', { old: 'kopi susu pagi', password: 'teh manis sore' });
  await works(ani, 'ganti sandi');
  await ani('POST', 'akun/keluar-semua');
  await works(ani, 'keluar semua');
  const { code } = (await ani('POST', 'akun/kode', { password: 'teh manis sore' })).body;
  const baru = browser('5.5.5.5');
  assert.equal((await baru('POST', 'auth/pulihkan', { name: 'ani', code, password: 'air putih malam' })).status, 200);
  await works(baru, 'pemulihan');
  // Membuka aplikasi keesokan harinya memindai sendiri, sekali saja.
  forward(25 * 3600e3);
  const n = mail.scan.length;
  await baru('GET', 'state'); await settle(); await baru('GET', 'state'); await settle();
  assert.ok(mail.scan.length <= n + 1);
});

test('email: percobaan dan jumlahnya dibatasi, dan akun lama diminta masuk ulang', async () => {
  const { db, join } = await world();
  const ani = await join('ani');
  db.exec('UPDATE users SET vault = NULL, vault_code = NULL; UPDATE sessions SET vault = NULL;'); // seperti akun sebelum ada brankas
  assert.equal((await ani('POST', 'accounts', box)).status, 409);
  await ani('POST', 'auth/masuk', { name: 'ani', password: 'kopi susu pagi' });
  assert.equal((await ani('POST', 'accounts', box)).status, 200);
  for (let i = 0; i < 4; i++) assert.equal((await ani('POST', 'accounts', { ...box, email: `a${i}@contoh.id` })).status, 200);
  assert.equal((await ani('POST', 'accounts', { ...box, email: 'lebih@contoh.id' })).status, 400);
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await ani('POST', 'accounts', { ...box, password: 'tebak' })).status);
  assert.ok(codes.includes(429));
  const bos = await join('bos.nota', 'kopi susu pagi', '8.8.8.8');
  await bos('POST', 'akun/master', { code: MASTER });
  const d = (await bos('GET', 'master')).body;
  assert.deepEqual([d.loginToday, d.failedToday, d.online], [1, 0, 2]);
  assert.ok(!/vault|contoh\.id/.test(JSON.stringify(d)));
});

test('tabel lama ditambah kolom baru tanpa kehilangan pengguna', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  db.exec("INSERT INTO users (id, name, salt, hash, recovery, created, consent) VALUES ('1', 'lama', 's', 'h', 'r', '2026-12-31', 'x')");
  const sql = (q, ...v) => { const s = db.prepare(q); return /^\s*SELECT/i.test(q) ? s.all(...v) : (s.run(...v), []); };
  for (let i = 0; i < 2; i++) await openDirectory({ sql, key: 'kunci', masterCode: MASTER, erase: async () => {} });
  assert.deepEqual({ ...db.prepare('SELECT name, vault FROM users').get() }, { name: 'lama', vault: null });
});
