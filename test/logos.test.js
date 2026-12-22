import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogos, logoDomain } from '../src/logos.js';

const png = Buffer.from('89504e470d0a1a0a', 'hex');
const setup = (body, ok = true) => {
  const calls = [];
  const logos = createLogos({ dir: mkdtempSync(join(tmpdir(), 'logo-')), fetch: async (url) => { calls.push(url); return { ok, arrayBuffer: async () => body }; } });
  return { logos, calls };
};

test('domain logo dari pengirim', () => {
  assert.equal(logoDomain({ sender: 'x@engage.canva.com' }), 'canva.com');
  assert.equal(logoDomain({ sender: 'billing@mail.contoh.co.id' }), 'contoh.co.id');
  assert.equal(logoDomain({ sender: 'a@news.acme.io' }), 'acme.io');
  assert.equal(logoDomain({ sender: 'invoice@stripe.com' }), null);
  assert.equal(logoDomain({ sender: null, name: 'Canva' }), 'canva.com');
  assert.equal(logoDomain({ sender: null, name: 'Gym' }), null);
});

test('logo diambil sekali, lalu dari simpanan', async () => {
  const { logos, calls } = setup(png);
  await Promise.all([logos.get('canva.com'), logos.get('canva.com')]);
  assert.equal((await logos.get('canva.com')).type, 'image/png');
  assert.equal(calls.length, 1);
});

test('jawaban bukan gambar dan domain tidak sah ditolak', async () => {
  const { logos, calls } = setup(Buffer.from('<html>'));
  assert.equal(await logos.get('canva.com'), null);
  assert.equal(await logos.get('../kunci'), null);
  await logos.get('canva.com');
  assert.equal(calls.length, 1);
  assert.equal(await setup(png, false).logos.get('canva.com'), null);
});
