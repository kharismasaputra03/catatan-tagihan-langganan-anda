import test from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../cloudflare/app.js';

const key = 'kunci-uji';
function memory(init = {}) {
  const map = new Map(Object.entries(init));
  return { map, get: async (k) => map.get(k) ?? null, delete: async (k) => map.delete(k), put: async (k, v) => { for (const [a, b] of typeof k === 'object' ? Object.entries(k) : [[k, v]]) map.set(a, structuredClone(b)); } };
}
// Format yang ditulis versi lama ke KV.
async function oldData(data) {
  const enc = new TextEncoder();
  const aes = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`nota-data:${key}`)), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return Buffer.concat([iv, Buffer.from(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(JSON.stringify(data))))]).toString('base64');
}
const mailbox = { verify: async () => {}, scan: async (_, { seen }) => ({ events: [], seen, cursors: {}, truncated: false }) };
const caller = (handle) => async (method, path, body, headers = {}) => {
  const res = await handle(new Request(`https://nota.test/api/${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }));
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
};

test('Cloudflare: kata sandi, sesi, dan batas percobaan', async () => {
  const storage = memory();
  const call = caller(await openApp({ storage, kv: memory(), key, mailbox }));
  assert.equal((await call('GET', 'state')).status, 401);
  assert.equal((await call('GET', 'auth')).body.setup, true);
  const { cookie } = await call('POST', 'auth/setup', { password: 'rahasia-123' });
  assert.equal((await call('POST', 'auth/setup', { password: 'perebut-123' })).status, 409);
  assert.equal((await call('GET', 'state', undefined, { cookie })).status, 200);
  assert.equal((await call('GET', 'state', undefined, { cookie: `${cookie}x` })).status, 401);
  assert.equal((await call('POST', 'auth/login', { password: 'rahasia-123' }, { origin: 'https://jahat.test' })).status, 403);
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', 'auth/login', { password: 'salah' })).status, 401);
  assert.equal((await call('POST', 'auth/login', { password: 'rahasia-123' })).status, 429);
  assert.equal((await call('POST', 'auth/login', { password: 'rahasia-123' }, { 'cf-connecting-ip': '1.1.1.1' })).status, 200);
});

test('Cloudflare: data versi lama dipindahkan, terenkripsi, dan bertahan setelah mesin mati', async () => {
  const first = caller(await openApp({ storage: memory(), kv: memory(), key, mailbox }));
  const { cookie } = await first('POST', 'auth/setup', { password: 'rahasia-123' });
  const padding = Array.from({ length: 30000 }, (_, i) => `<${i}-contoh-id-email-yang-panjang@mail.contoh.id>`); // lebih dari 1 MB
  const kv = memory({ data: await oldData({ accounts: [{ id: 'a', email: 'a@gmail.com', password: 'app-password', provider: 'gmail', seen: padding }], events: [], overrides: {}, manual: [], payments: [] }) });
  const storage = memory();
  let scans = 0;
  const box = { ...mailbox, scan: async () => { scans++; return { events: [], seen: new Set(padding), cursors: {}, truncated: false }; } };
  let call = caller(await openApp({ storage, kv, key, mailbox: box }));
  assert.equal((await call('GET', 'state', undefined, { cookie })).body.accounts[0].email, 'a@gmail.com');
  const { body } = await call('POST', 'subscriptions', { name: 'Gym', amount: 300000 }, { cookie });
  assert.equal(body.subscriptions.length, 1);
  assert.equal(scans, 1, 'pemindaian versi lama yang belum selesai langsung dilanjutkan');
  assert.ok(storage.map.get('data:n') > 1);
  assert.ok(![...storage.map.values()].some((v) => Buffer.from(v.buffer ?? String(v)).includes('app-password')));

  call = caller(await openApp({ storage, kv, key, mailbox: box }));
  const again = await call('GET', 'state', undefined, { cookie });
  assert.deepEqual([again.body.accounts.length, again.body.subscriptions[0].name], [1, 'Gym']);
  await call('DELETE', 'accounts/a', undefined, { cookie });
  assert.equal(kv.map.has('data'), false);
  await assert.rejects(openApp({ storage, kv, key: 'kunci-lain', mailbox }), 'kunci salah tidak boleh menimpa data');
});
