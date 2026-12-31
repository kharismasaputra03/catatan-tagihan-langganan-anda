import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createApp } from '../src/server.js';

async function start(t, mailbox = {}, logos) {
  const store = { data: { accounts: [], events: [], overrides: {}, manual: [], payments: [] }, save() {} };
  const server = createApp({
    store, logos, today: () => '2026-12-22',
    mailbox: {
      verify: async () => {},
      scan: async (a, { seen }) => ({ seen: new Set([...seen, '1']), truncated: false, events: seen.has('1') ? [] : [{ messageId: '1', kind: 'charge', date: '2026-12-03', serviceKey: 'netflix', serviceName: 'Netflix', amount: 120000, currency: 'IDR', cycle: 'monthly', nextDate: '2027-01-03', recurring: true }] }),
      ...mailbox,
    },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body) => {
    const r = await fetch(`${base}/api/${path}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return { call, base, store, port: server.address().port };
}
const login = { email: 'A@gmail.com', password: 'abcd efgh', provider: 'gmail' };

test('hubungkan, pindai ulang tanpa duplikat, koreksi, hapus', async (t) => {
  const { call, store } = await start(t);
  await call('POST', 'accounts', login);
  let { body } = await call('GET', 'state');
  assert.equal(body.subscriptions.length, 1);
  assert.ok(!JSON.stringify(body).includes('abcdefgh'), 'app password tidak boleh keluar');
  const account = body.accounts[0].id;
  await call('POST', `scan/${account}`);
  assert.equal(store.data.events.length, 1);

  const id = encodeURIComponent(body.subscriptions[0].id);
  ({ body } = await call('PATCH', `subscriptions/${id}`, { amount: 99000 }));
  assert.equal(body.subscriptions[0].amount, 99000);
  ({ body } = await call('DELETE', `overrides/${id}`));
  assert.equal(body.subscriptions[0].amount, 120000);
  ({ body } = await call('DELETE', `subscriptions/${id}`));
  assert.equal(body.subscriptions.length, 0);
  ({ body } = await call('DELETE', `accounts/${account}`));
  assert.deepEqual([body.accounts.length, store.data.events.length, Object.keys(store.data.overrides).length], [0, 0, 0]);
});

test('login ditolak: akun tidak tersimpan', async (t) => {
  const { call, store } = await start(t, { verify: async () => { throw new Error('ditolak'); } });
  const r = await call('POST', 'accounts', login);
  assert.deepEqual([r.status, r.body.error, store.data.accounts.length], [400, 'ditolak', 0]);
});

test('kegagalan pemindaian terlihat di state', async (t) => {
  const { call } = await start(t, { scan: async () => { throw new Error('putus'); } });
  await call('POST', 'accounts', login);
  const { body } = await call('GET', 'state');
  assert.equal(body.accounts[0].scan.error, 'putus');
});

test('masukan tidak sah ditolak', async (t) => {
  const { call } = await start(t);
  assert.equal((await call('POST', 'subscriptions', { name: 'X', amount: 'banyak' })).status, 400);
  assert.equal((await call('POST', 'subscriptions', { name: ' ', amount: 1 })).status, 400);
  assert.equal((await call('PATCH', 'subscriptions/tidak-ada', { amount: 1 })).status, 404);
});

test('situs lain dan jalur di luar public ditolak', async (t) => {
  const { base, port } = await start(t);
  assert.equal((await fetch(`${base}/api/state`, { headers: { origin: 'https://jahat.example' } })).status, 403);
  const raw = (path, host) => new Promise((ok) => http.get({ port, host: '127.0.0.1', path, headers: { host } }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(await raw('/api/state', 'jahat.example'), 403);
  assert.equal(await raw('/..%2fsrc/main.js', 'localhost'), 404);
});

test('koreksi lama yang sudah gugur tidak hidup lagi saat kolom lain diubah', async (t) => {
  const { call, store } = await start(t);
  await call('POST', 'accounts', login);
  const id = (await call('GET', 'state')).body.subscriptions[0].id;
  store.data.overrides[id] = { status: 'cancelled', nextDate: '2026-12-01', updatedAt: '2026-11-20' };
  const { body } = await call('PATCH', `subscriptions/${encodeURIComponent(id)}`, { name: 'Netflix Keluarga' });
  assert.deepEqual([body.subscriptions[0].status, body.subscriptions[0].name], ['active', 'Netflix Keluarga']);
});

test('logo hanya dilayani untuk layanan yang ada di daftar', async (t) => {
  const asked = [];
  const { call, base } = await start(t, {}, { get: async (d) => { asked.push(d); return { type: 'image/png', body: Buffer.from('x') }; } });
  await call('POST', 'subscriptions', { name: 'Canva', amount: 1 });
  const r = await fetch(`${base}/api/logo/canva.com`);
  assert.deepEqual([r.status, r.headers.get('content-type')], [200, 'image/png']);
  assert.equal((await fetch(`${base}/api/logo/intranet.local`)).status, 404);
  assert.deepEqual(asked, ['canva.com']);
});

test('atur metode, bayar sekali, batalkan, dan kembalikan hasil email', async (t) => {
  const { call, store } = await start(t);
  await call('POST', 'accounts', login);
  const sub = (await call('GET', 'state')).body.subscriptions[0];
  const id = encodeURIComponent(sub.id);
  let { body } = await call('PATCH', `subscriptions/${id}`, { method: ' DANA ', auto: false, payNumber: '8801 2345', payUrl: 'https://contoh.id/bayar', amount: 130000 });
  assert.deepEqual([body.subscriptions[0].method, body.subscriptions[0].auto, body.subscriptions[0].site], ['DANA', false, 'https://netflix.com']);
  ({ body } = await call('POST', `payments/${id}`, { due: '2027-01-03' }));
  assert.equal(body.subscriptions[0].nextDate, '2027-02-03');
  assert.equal((await call('POST', `payments/${id}`, { due: '2027-01-03' })).status, 409, 'klik ganda tidak membayar dua periode');
  ({ body } = await call('DELETE', `payments/${store.data.payments[0].id}`));
  assert.equal(body.subscriptions[0].nextDate, '2027-01-03');
  ({ body } = await call('DELETE', `overrides/${id}`));
  assert.deepEqual([body.subscriptions[0].amount, body.subscriptions[0].method], [120000, 'DANA']);
});

test('tautan pembayaran yang tidak aman ditolak', async (t) => {
  const { call } = await start(t);
  for (const payUrl of ['javascript:alert(1)', 'http://contoh.id', 'bukan tautan']) {
    assert.equal((await call('POST', 'subscriptions', { name: 'X', amount: 1, payUrl })).status, 400);
  }
});

test('pemindaian yang terputus: hasil per tahap tersimpan lalu dilanjutkan, tetapi tidak tanpa akhir', async (t) => {
  const { createApi } = await import('../src/api.js');
  const event = (n) => ({ messageId: `${n}`, kind: 'charge', date: '2026-12-03', serviceKey: `s${n}`, serviceName: `S${n}`, amount: 1000, currency: 'IDR', cycle: 'monthly', nextDate: '2027-01-03', recurring: true });
  let disk = { accounts: [{ id: 'a', email: 'a@gmail.com', password: 'x', provider: 'gmail', seen: [], pending: 1 }], events: [], overrides: {}, manual: [], payments: [] };
  const settle = () => new Promise((r) => { setTimeout(r, 20); });
  const open = (scan) => {
    const data = structuredClone(disk);
    return createApi({ data, save: async () => { disk = structuredClone(data); }, mailbox: { scan }, today: () => '2026-12-22' });
  };
  // Mesin mati setelah tahap pertama.
  await open(async (_, { onBatch }) => { await onBatch({ events: [event(1)], seen: new Set(['1']) }); return new Promise(() => {}); }).call('GET', 'state');
  await settle();
  assert.deepEqual([disk.events.length, disk.accounts[0].seen], [1, ['1']]);
  // Mesin baru melanjutkan tanpa mengulang yang sudah dibaca.
  let given;
  await open(async (_, { seen }) => { given = [...seen]; return { events: [event(2)], seen: new Set([...seen, '2']), cursors: {}, truncated: false }; }).call('GET', 'state');
  await settle();
  assert.deepEqual([given, disk.events.length, disk.accounts[0].pending], [['1'], 2, undefined]);
  // Terus mati tanpa kemajuan: berhenti mencoba dan memberi tahu.
  disk.accounts[0].pending = 1;
  let starts = 0;
  const dead = async () => { starts++; return new Promise(() => {}); };
  for (let i = 0; i < 5; i++) { await open(dead).call('GET', 'state'); await settle(); }
  assert.equal(starts, 2);
  const { accounts } = await open(dead).call('GET', 'state');
  assert.match(accounts[0].scan.error, /terhenti/);
});
