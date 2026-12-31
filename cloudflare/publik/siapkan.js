// Sekali jalan di komputer pengelola: membuat rahasia untuk mesin nota-publik.
// Rahasia yang sudah ada tidak pernah diganti, karena data lama akan terkunci.
import { spawnSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const config = fileURLToPath(new URL('wrangler.toml', import.meta.url));
const cli = fileURLToPath(new URL('../../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const run = (args, input) => spawnSync(process.execPath, [cli, ...args, '-c', config], { input, encoding: 'utf8' });
const list = run(['secret', 'list', '--format', 'json']);
if (list.status !== 0) { console.error(list.stderr || list.stdout); process.exit(1); }
const have = new Set(JSON.parse(list.stdout.slice(list.stdout.indexOf('['))).map((s) => s.name));
const put = (name, value) => { const r = run(['secret', 'put', name], value); if (r.status !== 0) { console.error(`Gagal memasang ${name}`); process.exit(1); } console.log(`${name} terpasang`); };
if (have.has('NOTA_KEY')) console.log('NOTA_KEY sudah ada, tidak diubah'); else put('NOTA_KEY', randomBytes(32).toString('base64url'));
if (!have.has('MASTER_CODE') || process.argv.includes('--kode-baru')) {
  const letters = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  const code = Array.from({ length: 20 }, () => letters[randomInt(30)]).join('').replace(/.{5}(?=.)/g, '$&-');
  put('MASTER_CODE', code);
  const file = fileURLToPath(new URL('../../KODE-MASTER.txt', import.meta.url));
  writeFileSync(file, `Kode master Cek Tagihanmu (sekali pakai):\r\n\r\n${code}\r\n\r\nCara memakai: daftar dan masuk di Cek Tagihanmu, buka Akun, pilih "Masukkan kode master".\r\nHapus berkas ini setelah dipakai.\r\n`);
  console.log('Kode master disimpan di KODE-MASTER.txt');
} else console.log('MASTER_CODE sudah ada, tidak diubah');
