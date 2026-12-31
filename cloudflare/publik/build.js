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
<meta name="theme-color" content="#dbe9ff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#10131f" media="(prefers-color-scheme: dark)">
<meta name="description" content="Catat langganan, paylater, dan cicilan dalam satu tempat.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Cek Tagihanmu">
<meta property="og:title" content="Cek Tagihanmu: semua tagihan di satu tempat">
<meta property="og:description" content="Catat langganan, paylater, dan cicilan. Diingatkan sebelum jatuh tempo. Gratis.">
<meta property="og:url" content="https://cek-tagihanmu.pages.dev/">
<meta property="og:image" content="https://cek-tagihanmu.pages.dev/ikon/pratinjau.jpg">
<meta property="og:image:width" content="1024">
<meta property="og:image:height" content="500">
<meta name="twitter:card" content="summary_large_image">
`;
const index = read('../../public/index.html');
if (!index.includes('<script src="theme.js">')) throw new Error('index.html berubah, sesuaikan build.js');
writeFileSync(out('index.html'), index.replace('<script src="theme.js">', `${head}<script src="theme.js">`).replace('Memuat langganan…', 'Memuat catatan…'));

const id = JSON.parse(read('identitas.json'));
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const wa = `0${id.whatsapp.slice(2)}`.replace(/(\d{4})(?=\d)/g, '$1-');
const KENDALA = [
  ['Tidak bisa masuk', 'Saya tidak bisa masuk ke akun saya.'],
  ['Kode pemulihan hilang', 'Kode pemulihan saya hilang.'],
  ['Pesan tagihan salah terbaca', 'Pesan tagihan yang saya tempel terbaca salah.'],
  ['Nominal atau cicilan tidak sesuai', 'Nominal atau hitungan cicilan saya tidak sesuai.'],
  ['Pengingat tidak muncul', 'Notifikasi pengingat tidak muncul di perangkat saya.'],
  ['Tidak bisa memasang aplikasi', 'Saya kesulitan memasang aplikasinya.'],
  ['Akun dinonaktifkan', 'Akun saya dinonaktifkan dan saya ingin tahu alasannya.'],
  ['Minta hapus akun', 'Saya ingin akun saya dihapus karena tidak bisa masuk.'],
  ['Saran atau hal lain', 'Saya ingin menyampaikan hal lain.'],
];
const link = (topic, text) => `https://wa.me/${id.whatsapp}?text=${encodeURIComponent(`Halo Cek Tagihanmu.\nKendala: ${topic}\n${text}\n\nNama pengguna: \nHP atau browser: \nPenjelasan: `)}`;
const kendala = `<ul class="kendala">${KENDALA.map(([t, x]) => `<li><a href="${esc(link(t, x))}" target="_blank" rel="noopener">${t}</a></li>`).join('')}</ul>`;
const fill = (html) => html.replaceAll('{{kendala}}', kendala).replaceAll('{{pengelola}}', esc(id.pengelola || 'pengelola Cek Tagihanmu')).replaceAll('{{berlaku}}', esc(id.berlaku))
  .replaceAll('{{kontak}}', `Hubungi kami lewat WhatsApp ${wa} di <a href="/bantuan">halaman Bantuan</a>.`);
mkdirSync(out(''), { recursive: true });
for (const [file, title] of [['privasi', 'Kebijakan privasi'], ['syarat', 'Syarat penggunaan'], ['hapus-akun', 'Hapus akun'], ['bantuan', 'Ada kendala apa?']]) {
  writeFileSync(out(`${file}.html`), `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Cek Tagihanmu</title>
${head}<link rel="icon" href="/ikon/ikon-192.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/halaman.css"></head>
<body><header class="bar"><a class="brand" href="/"><img src="/ikon/ikon-192.png" alt="" width="32" height="32">Cek Tagihanmu</a></header><main class="page"><h1>${title}</h1>
${fill(read(`halaman/${file}.html`))}
<p class="foot-links"><a href="/">Buka Cek Tagihanmu</a> <a href="/bantuan">Bantuan</a> <a href="/privasi">Kebijakan privasi</a> <a href="/syarat">Syarat penggunaan</a> <a href="/hapus-akun">Hapus akun</a></p></main></body></html>
`);
}
