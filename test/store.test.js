import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.js';

test('data tersimpan terenkripsi dan terbaca lagi', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nota-'));
  const s = openStore(dir);
  s.data.accounts.push({ email: 'a@gmail.com', password: 'rahasia-sekali' });
  s.save();
  assert.ok(!readFileSync(join(dir, 'data.enc')).includes('rahasia-sekali'));
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'kunci')).mode & 0o777, 0o600);
  assert.equal(openStore(dir).data.accounts[0].password, 'rahasia-sekali');
  rmSync(join(dir, 'kunci'));
  assert.throws(() => openStore(dir), /kunci hilang/);
});
