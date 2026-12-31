// Menyusun dist-publik untuk Cloudflare Pages.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const at = (p) => new URL(p, import.meta.url);
const out = (p) => at(`../../dist-publik/${p}`);
const read = (p) => readFileSync(at(p), 'utf8');
rmSync(out(''), { recursive: true, force: true });
cpSync(at('../../public'), out(''), { recursive: true });
cpSync(at('statis'), out(''), { recursive: true });
cpSync(at('pages.js'), out('_worker.js'));

const head = `<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/ikon/ikon-180.png">
<meta name="theme-color" content="#eaf3ff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#10131f" media="(prefers-color-scheme: dark)">
<meta name="description" content="Catat langganan, paylater, dan cicilan dalam satu tempat.">
`;
const index = read('../../public/index.html');
if (!index.includes('<script src="theme.js">')) throw new Error('index.html berubah, sesuaikan build.js');
writeFileSync(out('index.html'), index.replace('<script src="theme.js">', `${head}<script src="theme.js">`).replace('Memuat langganan…', 'Memuat catatan…'));

const id = JSON.parse(read('identitas.json'));
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fill = (html) => html.replaceAll('{{pengelola}}', esc(id.pengelola || 'pengelola Nota')).replaceAll('{{berlaku}}', esc(id.berlaku))
  .replaceAll('{{kontak}}', id.kontak ? `Hubungi ${esc(id.kontak)}.` : 'Alamat kontak pengelola akan dicantumkan di sini sebelum Nota dibuka untuk umum.');
mkdirSync(out(''), { recursive: true });
for (const [file, title] of [['privasi', 'Kebijakan privasi'], ['syarat', 'Syarat penggunaan'], ['hapus-akun', 'Hapus akun']]) {
  writeFileSync(out(`${file}.html`), `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Nota</title>
${head}<link rel="icon" href="/ikon/ikon-192.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/halaman.css"></head>
<body><header class="bar"><a class="brand" href="/">Nota</a></header><main class="page"><h1>${title}</h1>
${fill(read(`halaman/${file}.html`))}
<p class="foot-links"><a href="/">Buka Nota</a> <a href="/privasi">Kebijakan privasi</a> <a href="/syarat">Syarat penggunaan</a> <a href="/hapus-akun">Hapus akun</a></p></main></body></html>
`);
}
if (!id.kontak) console.warn('Perhatian: kontak di identitas.json masih kosong. Isi sebelum dibuka untuk umum.');
