import { addCycle, addDays, daysBetween, monthlyTotals, needByMethod, timesLeft } from './core.js';
import { createDemo } from './demo.js';
import { LOGOS } from './logos.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hosted = document.documentElement.hasAttribute('data-demo'); // versi contoh tanpa server
const app = $('#app'), panel = $('#panel'), sheet = $('#sheet');

let state = { today: '', accounts: [], subscriptions: [] };
let demo = null;
let publik = null; // modul akun, hanya di versi untuk umum
let timer = 0;
const view = { status: 'active', query: '', account: '', sort: 'date', method: '' };
const METHODS = ['DANA', 'GoPay', 'OVO', 'ShopeePay', 'BCA', 'Mandiri', 'BRI', 'BNI', 'Jago', 'SeaBank', 'Kartu kredit', 'Kartu debit', 'Potong pulsa'];

/* ---------- Data ---------- */
async function request(method, path, body) {
  if (demo) return demo(method, path, body);
  let res;
  try {
    res = await fetch(`/api/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  } catch { throw new Error(['localhost', '127.0.0.1'].includes(location.hostname) ? 'Cek Tagihanmu tidak berjalan. Jalankan "npm start" di terminal, lalu muat ulang halaman ini.' : 'Tidak bisa menghubungi server. Periksa koneksi internet, lalu muat ulang halaman ini.'); }
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { auth: res.status === 401 && path !== 'auth/login' });
  return data;
}
function accept(next) {
  const changed = JSON.stringify(next) !== JSON.stringify(state);
  state = next;
  $('#logout').hidden = !state.login;
  if (state.publik) $('#logout').textContent = 'Akun';
  if (changed) render();
  clearTimeout(timer);
  if (state.accounts.some((a) => a.scan?.running)) timer = setTimeout(refresh, 1000);
}
async function refresh() {
  try {
    const next = await request('GET', 'state');
    if (next.publik) await openPublik();
    accept(next);
    if (next.publik) publik.ready();
  } catch (e) { if (e.auth) showAuth(); else toast(e.message); }
}
/* ---------- Versi untuk umum ---------- */
async function openPublik() {
  if (publik) return publik;
  const { createPublik } = await import('./akun.js');
  $('#connect').textContent = 'Tambah tagihan';
  $('#add').hidden = true;
  publik = createPublik({ $, app, esc, request, toast, act, openSheet, sheetTop, dateText, sheet, logo, money,
    reset() { state = { today: '', accounts: [], subscriptions: [] }; Object.assign(view, { status: 'active', query: '', account: '', method: '' }); },
    home() { state = { ...state, today: '' }; return refresh(); },
    demo: enterDemo, paste: openPaste, form: () => openForm(), connect: openConnect });
  return publik;
}

/* ---------- Masuk ---------- */
async function showAuth() {
  clearTimeout(timer);
  let setup = false;
  try {
    const auth = await request('GET', 'auth');
    if (auth.publik) return (await openPublik()).showAuth(auth);
    setup = auth.setup;
  } catch (e) { toast(e.message); return; }
  document.querySelector('.bar nav').hidden = true;
  app.innerHTML = `<form class="auth" id="auth" style="max-width:360px;margin:12vh auto;display:grid;gap:14px">
    <h1 style="font-size:1.4rem;margin:0">${setup ? 'Buat kata sandi Cek Tagihanmu' : 'Masuk ke Cek Tagihanmu'}</h1>
    <p style="margin:0;opacity:.75">${setup ? 'Kata sandi ini melindungi akses ke email yang nanti Anda hubungkan. Minimal 8 karakter, dan simpan baik-baik.' : 'Masukkan kata sandi Anda.'}</p>
    <input id="auth-pw" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" placeholder="Kata sandi" required minlength="${setup ? 8 : 1}">
    <button class="main" type="submit">${setup ? 'Simpan dan masuk' : 'Masuk'}</button>
    <p id="auth-err" style="margin:0;color:#c0392b" role="alert"></p></form>`;
  $('#auth').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await request('POST', setup ? 'auth/setup' : 'auth/login', { password: $('#auth-pw').value });
      document.querySelector('.bar nav').hidden = false;
      app.innerHTML = '<p class="loading">Memuat langganan…</p>';
      state = { today: '', accounts: [], subscriptions: [] }; // paksa tampilan digambar ulang
      refresh();
    } catch (e) { $('#auth-err').textContent = e.message; }
  });
}
async function act(method, path, body, message) {
  try {
    accept(await request(method, path, body));
    if (message) toast(message);
    return true;
  } catch (e) { if (e.auth) showAuth(); else toast(e.message); return false; }
}
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 4000);
}

/* ---------- Format ---------- */
const money = (amount, currency, round) => {
  const digits = currency === 'IDR' || currency === 'JPY' || round ? 0 : 2;
  try { return new Intl.NumberFormat('id-ID', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount).replace(/\s/g, '\u00a0'); }
  catch { return `${currency} ${amount}`; }
};
// Mode samar: angka asli diganti angka tetap sebelum diburamkan, jadi panjangnya pun tidak terbaca.
let hidden = false;
try { hidden = localStorage.getItem('nota-samar') === '1'; } catch { /* penyimpanan browser dimatikan */ }
const cash = (amount, currency, round) => (hidden ? `<span class="blur" aria-label="Nominal disembunyikan">${money(888888, currency, true)}</span>` : esc(money(amount, currency, round)));
const EYE = '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/>';
const dateText = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => new Intl.DateTimeFormat('id-ID', { ...opts, timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
const CYCLE = { weekly: 'per minggu', monthly: 'per bulan', quarterly: 'per 3 bulan', yearly: 'per tahun' };
const CYCLE_NAME = { weekly: 'Mingguan', monthly: 'Bulanan', quarterly: 'Setiap 3 bulan', yearly: 'Tahunan' };
const initial = (s) => esc([...s.name][0]?.toUpperCase());

/* ---------- Logo ---------- */
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
// Kunci layanan dulu, lalu awal nama: "iCloud+ with 200 GB" -> icloud, "Apple TV+" -> appletv.
function bundled(s) {
  const words = plain(s.name).split(/\s+/);
  const keys = [s.manual ? '' : s.id?.split(':')[1], words.slice(0, 3).join(''), words.slice(0, 2).join(''), words[0]];
  return LOGOS[keys.find((k) => k && Object.hasOwn(LOGOS, k))];
}
const failed = new Set(); // logo yang tidak tersedia tidak diminta berulang kali
function logo(s) {
  const own = bundled(s);
  if (own) return `<svg viewBox="0 0 24 24" fill="${own[0]}" aria-hidden="true"><path d="${own[1]}"/></svg>`;
  if (s.logo && !demo && !failed.has(s.logo)) return `<img src="/api/logo/${esc(s.logo)}" alt="" data-logo="${esc(s.logo)}" data-letter="${initial(s)}">`;
  return `<span>${initial(s)}</span>`;
}
const tint = (s) => bundled(s)?.[0] ?? '#5b8def';
document.addEventListener('error', (e) => {
  const { logo: domain, letter } = e.target.dataset ?? {};
  if (!domain) return;
  failed.add(domain);
  const span = document.createElement('span');
  span.textContent = letter;
  e.target.replaceWith(span);
}, true);
const payable = (s) => s.auto === false && s.status === 'active';
const overdue = (s) => payable(s) && s.nextDate && s.nextDate < state.today;
const off = (s) => s.status === 'cancelled' || s.status === 'inactive';
function relative(d) {
  const n = daysBetween(state.today, d);
  if (n === 0) return 'hari ini';
  if (n === 1) return 'besok';
  if (n < 0) return `lewat ${-n} hari`;
  return n < 60 ? `${n} hari lagi` : `${Math.round(n / 30.4)} bulan lagi`;
}
function dateLabel(s) {
  if (s.status === 'cancelled') return s.nextDate < state.today ? 'Berakhir' : 'Aktif sampai';
  if (s.status === 'trial') return 'Uji coba berakhir';
  if (s.auto === false && s.dateKind === 'renew') return 'Jatuh tempo';
  return { renew: 'Diperpanjang', due: 'Jatuh tempo', end: 'Berakhir' }[s.dateKind];
}

/* ---------- Halaman utama ---------- */
function render() {
  $('#demo-note').hidden = !demo;
  if (demo) {
    $('#demo-note').innerHTML = hosted ? 'Semua data di sini contoh. Perubahan hilang saat halaman dimuat ulang.' : 'Semua data di sini contoh. <button class="link" id="leave-demo" type="button">Tutup contoh</button>';
  }
  if (publik && !state.subscriptions.length && !state.accounts.length) { publik.emptyHome(); return; }
  if (!state.accounts.length && !state.subscriptions.length) {
    app.innerHTML = `<section class="welcome"><div><div><h1>Semua langganan Anda dalam satu tempat</h1>
      <p>Hubungkan Gmail atau iCloud. Cek Tagihanmu membaca email tagihan setahun terakhir, lalu mencatat nama layanan, nominal, dan tanggal perpanjangannya.</p>
      <div class="actions"><button class="main" type="button" data-do="connect">Hubungkan email</button><button class="quiet" type="button" data-do="demo">Lihat contoh</button></div></div>
      <div class="sample" aria-hidden="true">${[['Spotify', 54990], ['Netflix', 120000], ['iCloud+', 49000], ['Per bulan', 223990]].map(([n, a]) => `<div>${n === 'Per bulan' ? '' : `<span class="mark">${logo({ name: n })}</span>`}<span>${n}</span><span>${money(a, 'IDR')}</span></div>`).join('')}</div></div></section>`;
    return;
  }
  const keep = document.activeElement?.id;
  const caret = keep === 'q' ? document.activeElement.selectionStart : null;
  const scroll = $('.rail')?.scrollLeft ?? 0;
  app.innerHTML = summary() + `<div class="list-area">${publik && !demo ? publik.reminderCard(state) : ''}${need()}${accounts()}${state.subscriptions.length ? tools() : ''}<ul class="rows" id="rows"></ul></div>`;
  if (publik) publik.wireHome(state);
  $('.rail').scrollLeft = scroll;
  renderRows();
  if (keep && !panel.open && !sheet.open) {
    document.getElementById(keep)?.focus();
    if (caret !== null) $('#q').setSelectionRange(caret, caret);
  }
}

function summary() {
  const active = state.subscriptions.filter((s) => s.status === 'active');
  const [first, ...rest] = monthlyTotals(state.subscriptions);
  const unknown = active.filter((s) => !s.cycle || s.amount == null).length;
  const late = state.subscriptions.filter(overdue).length;
  const next = state.subscriptions.filter((s) => !off(s) && s.nextDate >= state.today).sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1))[0];
  const debt = {};
  for (const s of state.subscriptions) if (s.left && s.amount) debt[s.currency] = (debt[s.currency] ?? 0) + s.left * s.amount;
  const parts = [
    rest.length ? `Ditambah ${rest.map((t) => cash(t.amount, t.currency)).join(' dan ')} per bulan.` : '',
    `${active.length} langganan aktif.`,
    next ? `Berikutnya ${esc(next.name)}, ${relative(next.nextDate)}.` : '',
    Object.keys(debt).length ? `Sisa cicilan ${Object.entries(debt).map(([c, a]) => cash(a, c)).join(' dan ')}.` : '',
    late ? `${late} tagihan lewat jatuh tempo.` : '',
    unknown ? `${unknown} belum dihitung karena nominal atau siklusnya belum diketahui.` : '',
  ];
  return `<section class="sheet"><h1>${first ? cash(first.amount, first.currency, first.currency === 'IDR') : cash(0, 'IDR')} <small>per bulan</small>
      <button type="button" id="hide" class="eye" aria-pressed="${hidden}" aria-label="Sembunyikan nominal" title="${hidden ? 'Tampilkan nominal' : 'Sembunyikan nominal'}"><svg viewBox="0 0 24 24" aria-hidden="true">${EYE}${hidden ? '<path d="m4 4 16 16"/>' : ''}</svg></button></h1>
    <p class="lede">${parts.filter(Boolean).join(' ')}</p>${rail()}</section>`;
}

function rail() {
  const due = new Map();
  for (const s of state.subscriptions) {
    if (off(s) || !s.nextDate) continue;
    const times = s.cycle && s.status === 'active' ? timesLeft(s, 5) : 1; // mingguan muncul beberapa kali
    for (let i = 0; i < times; i++) {
      const d = i ? addCycle(s.nextDate, s.cycle, i) : s.nextDate;
      due.set(d, [...(due.get(d) ?? []), s]);
    }
  }
  const days = Array.from({ length: 30 }, (_, i) => addDays(state.today, i));
  return `<div class="rail" role="group" aria-label="Tagihan 30 hari ke depan" tabindex="0">${days.map((d, i) => {
    const list = due.get(d) ?? [];
    const month = i === 0 || d.endsWith('-01') ? dateText(d, { month: 'short' }) : '';
    return `<div class="day ${list.length ? '' : 'empty'} ${i ? '' : 'today'}">${list.map((s) => {
      const label = esc(`${s.name}, ${hidden ? '' : `${s.amount == null ? 'nominal belum diketahui' : money(s.amount, s.currency)}, `}${dateText(d, { day: 'numeric', month: 'long' })}`);
      return `<button type="button" class="mark ${s.status}" data-open="${esc(s.id)}" title="${label}" aria-label="${label}">${logo(s)}</button>`;
    }).join('')}<span class="num"><i>${Number(d.slice(8))}</i><b>${month}</b></span></div>`;
  }).join('')}</div>`;
}

function need() {
  const until = addDays(state.today, 29);
  const list = needByMethod(state.subscriptions, state.today, until);
  if (view.method && !list.some((n) => n.method.toLowerCase() === view.method)) view.method = '';
  if (!list.length) return '';
  return `<section class="need"><h2>Tagihan 30 hari ke depan per metode bayar</h2><div>${list.map((n, i) => {
    const key = n.method.toLowerCase();
    return `<button type="button" id="need-${i}" data-method="${esc(key)}" aria-pressed="${view.method === key}"><span>${esc(n.method)}</span><b>${n.sums.map((t) => cash(t.amount, t.currency)).join(' + ')}</b><small>${n.count} tagihan</small></button>`;
  }).join('')}</div></section>`;
}

function accounts() {
  if (!state.accounts.length) return '';
  return `<ul class="accounts">${state.accounts.map((a) => {
    const s = a.scan;
    let status = a.lastScan ? `Dipindai ${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(a.lastScan))}` : 'Belum dipindai';
    if (s?.running) status = { connect: 'Menghubungkan…', list: `Mencari tagihan, ${s.done} dari ${s.total} email`, read: `Membaca tagihan, ${s.done} dari ${s.total}` }[s.phase];
    return `<li><strong>${esc(a.email)}</strong><span class="state">${status}</span>
      ${s?.running ? `<progress ${s.total ? `max="${s.total}" value="${s.done}"` : ''} aria-label="Kemajuan pemindaian"></progress>`
      : `${demo ? '' : `<button class="link" type="button" id="scan-${a.id}" data-scan="${a.id}">Pindai ulang</button>`}<button class="link" type="button" id="cut-${a.id}" data-cut="${a.id}">Putuskan</button>`}
      ${s?.error ? `<span class="error">${esc(s.error)}</span>` : ''}
      ${a.truncated ? '<span class="error">Email tagihan terlalu banyak. Hanya 2.000 terbaru yang dibaca, pindai ulang untuk melanjutkan.</span>' : ''}</li>`;
  }).join('')}</ul>`;
}

const phones = () => [...new Set(state.subscriptions.map((s) => s.phone).filter(Boolean))].sort();
const maskPhone = (p) => `${p.slice(0, 4)}••••${p.slice(-3)}`;
const from = (s) => s.account ?? (s.phone ? maskPhone(s.phone) : publik ? s.category : 'Ditambah manual');

function tools() {
  const opt = (v, label, now) => `<option value="${esc(v)}" ${v === now ? 'selected' : ''}>${esc(label)}</option>`;
  return `<div class="tools">
    <input class="search" id="q" type="search" placeholder="Cari langganan" aria-label="Cari langganan" value="${esc(view.query)}">
    <div class="seg" role="group" aria-label="Status">${[['active', 'Aktif'], ['off', 'Berhenti'], ['all', 'Semua']].map(([v, l]) => `<button type="button" id="st-${v}" data-status="${v}" aria-pressed="${view.status === v}">${l}</button>`).join('')}</div>
    <select id="by-account" aria-label="Filter email">${opt('', publik ? 'Semua sumber' : 'Semua email', view.account)}${state.accounts.map((a) => opt(a.id, a.email, view.account)).join('')}${opt('manual', 'Ditambah manual', view.account)}${phones().map((p) => opt(`hp:${p}`, maskPhone(p), view.account)).join('')}</select>
    <select id="by-sort" aria-label="Urutkan">${opt('date', 'Tanggal terdekat', view.sort)}${opt('amount', 'Nominal terbesar', view.sort)}${opt('name', 'Nama', view.sort)}</select></div>`;
}

const monthly = (s) => monthlyTotals([{ ...s, status: 'active' }])[0]?.amount ?? 0;
const SORT = {
  date: (a, b) => (a.nextDate ?? '9999').localeCompare(b.nextDate ?? '9999'),
  amount: (a, b) => (b.currency === 'IDR') - (a.currency === 'IDR') || a.currency.localeCompare(b.currency) || monthly(b) - monthly(a),
  name: (a, b) => a.name.localeCompare(b.name, 'id'),
};
function renderRows() {
  const q = view.query.trim().toLowerCase();
  const list = state.subscriptions.filter((s) => (view.status === 'all' || off(s) === (view.status === 'off'))
    && (!view.account || (view.account === 'manual' ? s.manual : view.account.startsWith('hp:') ? s.phone === view.account.slice(3) : s.accountId === view.account))
    && (!view.method || s.method?.toLowerCase() === view.method)
    && (!q || `${s.name} ${s.category} ${s.account ?? ''} ${s.method ?? ''}`.toLowerCase().includes(q))).sort(SORT[view.sort]);
  const scanning = state.accounts.some((a) => a.scan?.running);
  $('#rows').innerHTML = list.map((s) => `<li><button type="button" class="row ${off(s) ? 'off' : ''}" id="row-${esc(s.id)}" data-open="${esc(s.id)}">
    <span class="mark ${s.status}">${logo(s)}</span>
    <span><b>${esc(s.name)}</b><small>${esc(from(s))}${s.installments ? `, ${s.done ? 'lunas' : `cicilan ${s.paid + 1} dari ${s.installments}`}` : ''}</small></span>
    <span class="cost"><b>${s.amount == null ? 'Belum diketahui' : cash(s.amount, s.currency)}</b><small>${s.cycle ? CYCLE[s.cycle] : 'siklus belum diketahui'}${s.method ? `, ${esc(s.method)}` : ''}</small></span>
    <span class="when">${s.done ? '<b>Lunas</b>' : s.status === 'inactive' ? '<b>Tidak ada tagihan baru</b><small>Mungkin sudah berhenti</small>'
      : s.nextDate ? `<b>${dateText(s.nextDate)}</b><small>${s.status === 'trial' ? '<span class="tag trial">Uji coba</span> berakhir' : dateLabel(s)} ${relative(s.nextDate)} ${overdue(s) ? '<span class="tag late">Belum dibayar</span>' : s.estimated ? '<span class="tag">Perkiraan</span>' : ''}</small>` : '<b>Tanggal belum diketahui</b>'}</span>
  </button></li>`).join('') || `<li class="none">${scanning ? 'Email sedang dibaca. Tagihan muncul di sini begitu ditemukan. Kotak masuk yang besar bisa perlu beberapa menit.' : q || view.account || view.method ? 'Tidak ada langganan yang cocok. Ubah pencarian atau filternya.' : view.status === 'off' ? 'Belum ada langganan yang berhenti.' : state.accounts.some((a) => a.scan?.error) ? 'Email belum berhasil dibaca. Lihat keterangan di atas, lalu pilih Pindai ulang.' : publik ? state.accounts.length ? 'Tidak ada tagihan yang ditemukan di email ini. Tempel pesan tagihan atau isi sendiri lewat Tambah tagihan.' : 'Belum ada catatan. Tempel pesan tagihan, atau tambahkan sendiri.' : 'Belum ada langganan yang ditemukan. Tambahkan secara manual, atau hubungkan email lain.'}</li>`;
}

/* ---------- Detail ---------- */
function payText(s) {
  const how = { true: 'otomatis', false: 'bayar sendiri' }[s.auto];
  return esc([s.method, how].filter(Boolean).join(', ') || 'Belum diatur').replace(/^./, (c) => c.toUpperCase());
}
function openDetail(id) {
  const s = state.subscriptions.find((x) => x.id === id);
  if (!s) return panel.close();
  const enc = encodeURIComponent(id);
  const top = `<div class="top"><h2 id="panel-title">${esc(s.name)}</h2><button class="close" type="button" aria-label="Tutup">×</button></div>`;
  const row = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '');
  panel.style.setProperty('--tint', tint(s));
  panel.innerHTML = `<span class="mark big">${logo(s)}</span>${top}
    <p class="amount">${s.amount == null ? 'Nominal belum diketahui' : cash(s.amount, s.currency)}</p><p>${s.cycle ? CYCLE[s.cycle] : 'Siklus belum diketahui'}</p>
    ${s.installments ? `<div class="loan"><progress max="${s.installments}" value="${s.paid}" aria-label="Cicilan terbayar"></progress><p><b>${s.paid} dari ${s.installments}</b> terbayar${s.left && s.amount != null ? `, sisa ${cash(s.left * s.amount, s.currency)}` : ''}</p></div>` : ''}
    <dl>${row('Status', s.done ? 'Lunas' : { active: 'Aktif', trial: 'Uji coba', cancelled: 'Berhenti', inactive: 'Tidak ada tagihan baru' }[s.status])}
      ${s.done ? '' : row(dateLabel(s), s.nextDate ? `${dateText(s.nextDate)} ${s.estimated ? '<span class="tag">Perkiraan</span>' : ''}` : 'Belum diketahui')}
      ${row('Pembayaran', payText(s))}
      ${row('Nomor HP', s.phone && esc(hidden ? maskPhone(s.phone) : s.phone))}${s.account || !s.phone ? row('Email', esc(s.account ?? 'Ditambah manual')) : ''}${row('Kategori', esc(s.category))}</dl>
    ${s.estimated ? '<p class="note">Tanggal ini dihitung dari pola tagihan karena tidak tertulis di email. Ubah bila keliru.</p>' : ''}
    ${s.edited ? '<p class="note">Sebagian data ini koreksi Anda. <button class="link" type="button" id="undo">Kembalikan hasil email</button></p>' : ''}
    ${payable(s) && s.amount != null ? '<button class="main wide" type="button" id="pay">Bayar tagihan</button>' : ''}
    <div class="actions"><button class="quiet" type="button" id="edit">Ubah</button>
      <button class="quiet" type="button" id="toggle" ${s.done ? 'hidden' : ''}>${off(s) ? 'Tandai aktif' : 'Tandai berhenti'}</button>
      <button class="danger" type="button" id="remove">Hapus</button></div>
    ${s.history.length ? `<h3>Riwayat tagihan</h3><ul class="history">${s.history.map((h) => `<li><span>${dateText(h.date)}${h.paymentId ? ` <button class="link" type="button" data-unpay="${esc(h.paymentId)}" aria-label="Batalkan pembayaran ${dateText(h.date)}">Batalkan</button>` : ''}</span><span>${cash(h.amount, h.currency)}</span></li>`).join('')}</ul>` : ''}
    ${s.source ? `<h3>Email sumber</h3><p>${esc(s.source.subject)}</p><p class="note">${s.source.sender ? `${esc(s.source.sender)}, ` : ''}${dateText(s.source.date)}</p>` : ''}`;
  $('.close', panel).onclick = () => panel.close();
  const pay = $('#pay', panel);
  if (pay) pay.onclick = () => { panel.close(); openPay(s); };
  for (const b of panel.querySelectorAll('[data-unpay]')) b.onclick = async () => { if (await act('DELETE', `payments/${encodeURIComponent(b.dataset.unpay)}`, undefined, 'Pembayaran dibatalkan')) openDetail(id); };
  $('#edit', panel).onclick = () => { panel.close(); (s.installments ? openLoan : openForm)(s); };
  $('#toggle', panel).onclick = async () => {
    if (await act('PATCH', `subscriptions/${enc}`, { status: off(s) ? 'active' : 'cancelled' }, off(s) ? 'Ditandai aktif' : 'Ditandai berhenti')) openDetail(id);
  };
  $('#remove', panel).onclick = (e) => {
    if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Klik lagi untuk menghapus'; return; }
    act('DELETE', `subscriptions/${enc}`, undefined, `${s.name} dihapus`).then((ok) => ok && panel.close());
  };
  const undo = $('#undo', panel);
  if (undo) undo.onclick = async () => { if (await act('DELETE', `overrides/${enc}`, undefined, 'Hasil email dikembalikan')) openDetail(id); };
  if (!panel.open) panel.showModal();
}

/* ---------- Bayar ---------- */
function openPay(s) {
  const url = s.payUrl ?? s.site;
  const digits = String(s.amount).replace('.', ',');
  const line = (label, value, copy) => `<div class="copy"><span><small>${label}</small><b>${value}</b></span><button class="quiet" type="button" data-copy="${esc(copy)}">Salin</button></div>`;
  openSheet(`${sheetTop(`Bayar ${esc(s.name)}`)}
    <p class="help">${s.nextDate ? `Jatuh tempo ${dateText(s.nextDate)}, ${relative(s.nextDate)}.` : ''}</p>
    ${line('Nominal', cash(s.amount, s.currency), digits)}
    ${s.payNumber ? line('Nomor pelanggan atau virtual account', esc(s.payNumber), s.payNumber.replace(/[\s-]/g, '')) : ''}
    <ol class="steps"><li>${s.payNumber ? 'Salin nomor dan nominalnya.' : 'Salin nominalnya. Nomor pelanggan bisa disimpan lewat tombol Ubah.'}</li>
      <li>Bayar di ${s.method ? `aplikasi ${esc(s.method)}` : 'DANA atau m-banking Anda'}${url ? ', atau lewat situs resminya' : ''}. Cocokkan nama penerima sebelum menyetujui.</li>
      <li>Setelah berhasil, tandai sudah dibayar.</li></ol>
    ${url ? `<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Buka ${esc(new URL(url).host)}</a></p>` : ''}
    <button class="main wide" type="button" id="paid">Tandai sudah dibayar</button>`);
  for (const b of sheet.querySelectorAll('[data-copy]')) b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Disalin'; } catch { toast('Browser menolak penyalinan. Salin manual dari layar.'); }
  };
  $('#paid').onclick = async (e) => {
    e.target.disabled = true;
    if (await act('POST', `payments/${encodeURIComponent(s.id)}`, { due: s.nextDate }, `${s.name} ditandai sudah dibayar`)) sheet.close();
    else e.target.disabled = false;
  };
}

/* ---------- Formulir langganan ---------- */
function openSheet(html) {
  sheet.innerHTML = html;
  $('.close', sheet).onclick = () => sheet.close();
  if (!sheet.open) sheet.showModal();
}
const sheetTop = (title) => `<div class="top"><h2 id="sheet-title">${title}</h2><button class="close" type="button" aria-label="Tutup">×</button></div>`;

// "54.990", "54990,50", dan "14.99" dibaca seperti kebiasaan menulis di Indonesia.
function readAmount(text) {
  const t = text.replace(/[^\d.,]/g, '');
  if (!/\d/.test(t)) return null;
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  const decimals = last < 0 ? 0 : t.length - last - 1;
  const digits = Number(t.replace(/[.,]/g, ''));
  return last < 0 || decimals === 3 ? digits : digits / 10 ** decimals;
}

function openForm(s, draft) {
  const currencies = [...new Set(['IDR', 'USD', 'SGD', 'EUR', 'GBP', 'MYR', 'AUD', 'JPY', ...(s ? [s.currency] : [])])];
  const v = s ?? draft;
  const cycle = s ? s.cycle ?? '' : 'monthly';
  openSheet(`${sheetTop(s ? 'Ubah langganan' : 'Tambah langganan')}${s ? '' : kindSwitch('langganan', draft)}
    <form novalidate><label>Nama<input id="f-name" value="${esc(v?.name)}" autocomplete="off"></label>
    <div class="pair"><label>Nominal<input id="f-amount" ${hidden && s ? 'class="blur"' : ''} inputmode="decimal" autocomplete="off" value="${writeAmount(v?.amount)}"></label>
    <label>Mata uang<select id="f-currency">${currencies.map((c) => `<option ${c === (v?.currency ?? 'IDR') ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    <div class="pair"><label>Siklus<select id="f-cycle"><option value="">Belum diketahui</option>${Object.entries(CYCLE_NAME).map(([v, l]) => `<option value="${v}" ${v === cycle ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Tanggal berikutnya<input id="f-date" type="date" value="${esc(v?.nextDate)}"></label></div>
    <div class="pair"><label>Metode bayar<input id="f-method" list="methods" autocomplete="off" maxlength="40" placeholder="DANA, BCA, …" value="${esc(s?.method)}"></label>
    ${METHOD_LIST}
    <label>Cara bayar<select id="f-auto">${[['', 'Belum diatur'], ['true', 'Otomatis'], ['false', 'Bayar sendiri']].map(([v, l]) => `<option value="${v}" ${v === String(s?.auto ?? '') ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div id="f-self"><label>Nomor pelanggan atau virtual account<input id="f-number" autocomplete="off" maxlength="40" value="${esc(s?.payNumber)}"></label>
    <label>Tautan halaman pembayaran<input id="f-url" type="url" autocomplete="off" placeholder="https://" value="${esc(s?.payUrl)}"></label>
    <p class="help">Jangan simpan PIN, OTP, atau nomor kartu di sini.</p></div>
    <p class="problem" role="alert" hidden></p>
    <button class="main">${s ? 'Simpan perubahan' : 'Tambah langganan'}</button></form>`);
  if (!s) kindEvents(draft);
  const self = () => { $('#f-self').hidden = $('#f-auto').value !== 'false'; };
  self();
  $('#f-auto').onchange = self;
  $('form', sheet).onsubmit = async (e) => {
    e.preventDefault();
    const fields = { name: $('#f-name').value.trim(), amount: readAmount($('#f-amount').value), currency: $('#f-currency').value, cycle: $('#f-cycle').value || null, nextDate: $('#f-date').value || null,
      method: $('#f-method').value.trim() || null, auto: { true: true, false: false }[$('#f-auto').value] ?? null, payNumber: $('#f-number').value.trim() || null, payUrl: $('#f-url').value.trim() || null };
    const problem = !fields.name ? 'Isi nama langganan.' : fields.amount == null && (!s || s.amount != null) ? 'Isi nominal, misalnya 54.990.' : fields.payUrl && !(URL.canParse(fields.payUrl) && fields.payUrl.startsWith('https://')) ? 'Tautan pembayaran harus diawali https://' : '';
    $('.problem', sheet).hidden = !problem;
    $('.problem', sheet).textContent = problem;
    if (problem) return;
    // Hanya kolom yang diubah yang menjadi koreksi; sisanya tetap mengikuti email.
    const changed = Object.fromEntries(Object.entries(fields).filter(([k, v]) => !s || v !== (s[k] ?? null)));
    if (!Object.keys(changed).length) return sheet.close();
    const ok = await act(s ? 'PATCH' : 'POST', s ? `subscriptions/${encodeURIComponent(s.id)}` : 'subscriptions', changed, s ? 'Perubahan disimpan' : 'Langganan ditambahkan');
    if (ok) sheet.close();
  };
}

/* ---------- Paylater dan cicilan ---------- */
const METHOD_LIST = `<datalist id="methods">${METHODS.map((m) => `<option value="${m}">`).join('')}</datalist>`;
const LENDERS = ['SPayLater', 'GoPay Later', 'Kredivo', 'Akulaku', 'TikTok PayLater', 'Traveloka PayLater', 'BCA Paylater', 'DANA Cicil', 'Indodana', 'Home Credit', 'Atome'];
const writeAmount = (n) => (n == null ? '' : esc(new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n)));
const kindSwitch = (kind) => `<div class="seg kind" role="group" aria-label="Jenis catatan"><button type="button" data-kind="langganan" aria-pressed="${kind === 'langganan'}">Langganan</button><button type="button" data-kind="cicilan" aria-pressed="${kind === 'cicilan'}">Paylater / cicilan</button></div>`;
function kindEvents(draft) {
  for (const b of sheet.querySelectorAll('[data-kind]')) b.onclick = () => (b.dataset.kind === 'cicilan' ? openLoan : openForm)(null, draft);
}
function openLoan(s, draft) {
  const v = s ?? { installments: 1, paidCount: 0, ...draft, ...(draft && { installments: draft.installments ?? 1 }) };
  openSheet(`${sheetTop(s ? 'Ubah cicilan' : 'Tambah paylater')}${s ? '' : kindSwitch('cicilan')}
    <form novalidate><label>Layanan<input id="l-name" list="lenders" autocomplete="off" maxlength="80" placeholder="SPayLater, Kredivo, …" value="${esc(v.name)}"></label>
    <datalist id="lenders">${LENDERS.map((m) => `<option value="${m}">`).join('')}</datalist>
    <div class="pair"><label>Tagihan per bulan (Rp)<input id="l-amount" ${hidden && s ? 'class="blur"' : ''} inputmode="decimal" autocomplete="off" value="${writeAmount(v.amount)}"></label>
    <label>Jatuh tempo berikutnya<input id="l-date" type="date" value="${esc(v.nextDate)}"></label></div>
    <div class="pair"><label>Jumlah cicilan<input id="l-total" type="number" inputmode="numeric" min="1" max="360" value="${esc(v.installments)}"></label>
    <label>Sudah dibayar<input id="l-paid" type="number" inputmode="numeric" min="0" max="360" value="${esc(v.paid ?? v.paidCount ?? 0)}"></label></div>
    <div class="pair"><label>Nomor HP terdaftar<input id="l-phone" type="tel" autocomplete="off" maxlength="20" placeholder="Boleh dikosongkan" value="${esc(v.phone)}"></label>
    <label>Bayar lewat<input id="l-method" list="methods" autocomplete="off" maxlength="40" placeholder="DANA, BCA, …" value="${esc(v.method)}"></label></div>${METHOD_LIST}
    <p class="help">Nomor HP hanya untuk mengelompokkan catatan. Cek Tagihanmu tidak masuk ke akun paylater Anda. Jangan simpan PIN atau OTP di sini.</p>
    <p class="problem" role="alert" hidden></p>
    <button class="main">${s ? 'Simpan perubahan' : 'Tambah cicilan'}</button></form>`);
  if (!s) kindEvents(draft);
  $('form', sheet).onsubmit = async (e) => {
    e.preventDefault();
    const total = Number($('#l-total').value), paid = Number($('#l-paid').value);
    const phone = $('#l-phone').value.replace(/[\s().-]/g, '').replace(/^\+?62(?=8)/, '0') || null;
    // Yang ditandai lewat tombol bayar sudah tercatat sendiri di riwayat.
    const marked = s ? s.paid - s.paidCount : 0;
    const fields = { name: $('#l-name').value.trim(), amount: readAmount($('#l-amount').value), nextDate: $('#l-date').value || (s?.done ? undefined : null), installments: total, paidCount: paid - marked, phone, method: $('#l-method').value.trim() || null };
    const problem = !fields.name ? 'Isi nama layanannya.' : fields.amount == null ? 'Isi tagihan per bulan, misalnya 185.000.' : !fields.nextDate && !s?.done ? 'Isi tanggal jatuh tempo berikutnya.'
      : !(Number.isInteger(total) && total >= 1 && total <= 360) ? 'Jumlah cicilan harus 1 sampai 360.' : !(Number.isInteger(paid) && paid >= 0 && (s ? paid <= total : paid < total)) ? 'Yang sudah dibayar harus kurang dari jumlah cicilan.'
      : paid < marked ? `${marked} pembayaran sudah ditandai. Batalkan lewat riwayatnya.` : phone && !/^\+?\d{8,15}$/.test(phone) ? 'Nomor HP tidak sah.' : '';
    $('.problem', sheet).hidden = !problem;
    $('.problem', sheet).textContent = problem;
    if (problem) return;
    const changed = Object.fromEntries(Object.entries(fields).filter(([k, x]) => x !== undefined && (!s || x !== (s[k] ?? null))));
    if (!Object.keys(changed).length) return sheet.close();
    const ok = await act(s ? 'PATCH' : 'POST', s ? `subscriptions/${encodeURIComponent(s.id)}` : 'subscriptions', s ? changed : { ...changed, currency: 'IDR', cycle: 'monthly', auto: false }, s ? 'Perubahan disimpan' : 'Cicilan ditambahkan');
    if (ok) sheet.close();
  };
}

/* ---------- Tempel pesan ---------- */
function openPaste(text = '') {
  openSheet(`${sheetTop('Tempel pesan tagihan')}
    <form novalidate><label>Isi pesan<textarea id="p-text" rows="6" maxlength="5000" placeholder="Contoh: Tagihan SPayLater kamu Rp125.000 jatuh tempo 5 Januari">${esc(text)}</textarea></label>
    <p class="help">Dari SMS, WhatsApp, email, atau notifikasi. Anda memeriksa hasilnya dulu sebelum disimpan, dan isi pesannya tidak disimpan. Jangan menempel pesan berisi OTP.</p>
    <p class="problem" role="alert" hidden></p><button class="main">Baca pesan</button>${publik ? '' : '<button class="link" type="button" id="p-mail">Hubungkan email saja</button>'}</form>`);
  const mail = $('#p-mail');
  if (mail) mail.onclick = openConnect;
  $('form', sheet).onsubmit = async (e) => {
    e.preventDefault();
    const show = (m) => { $('.problem', sheet).hidden = false; $('.problem', sheet).textContent = m; };
    if (!$('#p-text').value.trim()) return show('Tempel pesannya dulu.');
    try {
      const draft = await request('POST', 'parse', { text: $('#p-text').value });
      if (!draft.name && draft.amount == null && !draft.nextDate) return show('Tidak ada nama, nominal, atau tanggal yang terbaca. Coba salin pesan lengkapnya, atau isi sendiri lewat Tambah.');
      (draft.paylater ? openLoan : openForm)(null, draft);
      toast('Periksa isinya, lalu simpan');
    } catch (err) { if (err.auth) { sheet.close(); showAuth(); } else show(err.message); }
  };
}

/* ---------- Hubungkan email ---------- */
const GUIDE = {
  gmail: ['<li>Aktifkan Verifikasi 2 Langkah di akun Google Anda.</li><li>Buka <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">halaman sandi aplikasi Google</a>, beri nama "Cek Tagihanmu", lalu buat.</li><li>Salin 16 huruf yang muncul ke kolom di bawah.</li>'],
  icloud: ['<li>Buka <a href="https://account.apple.com" target="_blank" rel="noopener">account.apple.com</a>, lalu masuk.</li><li>Pilih Masuk dan Keamanan, lalu Kata Sandi Khusus App.</li><li>Buat dengan nama "Cek Tagihanmu", lalu salin hasilnya ke kolom di bawah.</li>'],
};
const guess = (email) => (/@(icloud|me|mac)\.com$/i.test(email) ? 'icloud' : /@(gmail|googlemail)\.com$/i.test(email) ? 'gmail' : null);

function openConnect() {
  if (demo && publik) {
    sheet.close();
    leaveDemo().then(() => (state.login ? openConnect() : toast('Daftar atau masuk dulu untuk menghubungkan email')));
    return;
  }
  if (demo) {
    openSheet(`${sheetTop('Hubungkan email')}<p style="margin:16px 0 22px">${hosted
      ? 'Halaman contoh ini tidak bisa membaca email. Untuk menghubungkan Gmail atau iCloud, jalankan Cek Tagihanmu di komputer Anda dan ikuti petunjuk di README.'
      : 'Tutup contoh dulu untuk menghubungkan email Anda sendiri.'}</p>${hosted ? '' : '<button class="main" type="button" id="exit">Tutup contoh</button>'}`);
    const exit = $('#exit', sheet);
    if (exit) exit.onclick = () => { sheet.close(); leaveDemo().then(openConnect); };
    return;
  }
  openSheet(`${sheetTop('Hubungkan email')}
    <form novalidate><label>Alamat email<input id="c-email" type="email" autocomplete="off" placeholder="nama@gmail.com"></label>
    <label>Layanan email<select id="c-provider"><option value="gmail">Gmail</option><option value="icloud">iCloud</option></select></label>
    <ol class="steps"></ol>
    <label>App password<input id="c-pass" type="password" autocomplete="off"></label>
    <p class="help">Cek Tagihanmu hanya membaca email. ${publik ? 'App password dikunci dengan kata sandi akun Anda' : 'App password disimpan terenkripsi'} dan bisa Anda cabut kapan saja dari akun Google atau Apple.</p>
    ${publik ? publik.emailConsent : ''}<p class="problem" role="alert" hidden></p>
    <button class="main">Hubungkan email</button><button class="link" type="button" id="c-paste">Atau tempel pesan tagihan</button></form>`);
  $('#c-paste').onclick = () => openPaste();
  const provider = $('#c-provider'), email = $('#c-email'), problem = $('.problem', sheet), button = $('form .main', sheet);
  const guide = () => { $('.steps', sheet).innerHTML = GUIDE[provider.value][0]; };
  guide();
  provider.onchange = guide;
  email.oninput = () => { const p = guess(email.value.trim()); if (p && p !== provider.value) { provider.value = p; guide(); } };
  $('form', sheet).onsubmit = async (e) => {
    e.preventDefault();
    button.disabled = true;
    button.textContent = 'Menghubungkan…';
    problem.hidden = true;
    try {
      accept(await request('POST', 'accounts', { email: email.value, password: $('#c-pass').value, provider: provider.value, ...(publik && { setuju: $('#c-ok').checked }) }));
      sheet.close();
      toast('Email terhubung, pemindaian dimulai');
    } catch (err) {
      problem.textContent = err.message;
      problem.hidden = false;
    }
    button.disabled = false;
    button.textContent = 'Hubungkan email';
  };
}
async function enterDemo() { $('.bar nav').hidden = false; demo = createDemo(Boolean(publik)); accept(await demo('GET', 'state')); }
async function leaveDemo() { demo = null; state = { today: '', accounts: [], subscriptions: [] }; await refresh(); }

/* ---------- Interaksi ---------- */
$('#logout').addEventListener('click', async () => {
  if (state.publik) return publik.openAccount(state);
  try { await request('POST', 'auth/logout', {}); } catch { /* sudah keluar */ } showAuth(); });
$('#connect').onclick = () => (publik ? publik.openAdd() : openConnect());
addEventListener('nota-tema', (e) => toast(e.detail));
$('#add').onclick = () => openForm();
for (const d of [panel, sheet]) {
  d.addEventListener('click', (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
}
sheet.addEventListener('close', () => { sheet.innerHTML = ''; }); // app password tidak tertinggal di halaman
$('#demo-note').addEventListener('click', (e) => { if (e.target.id === 'leave-demo') leaveDemo(); });
app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'hide') {
    hidden = !hidden;
    try { localStorage.setItem('nota-samar', hidden ? '1' : '0'); } catch { /* pilihan berlaku sampai halaman ditutup */ }
    render();
    return;
  }
  const { open, scan, cut, status, method, do: what } = b.dataset;
  if (method) {
    view.method = view.method === method ? '' : method;
    for (const x of document.querySelectorAll('[data-method]')) x.setAttribute('aria-pressed', x.dataset.method === view.method);
    renderRows();
  }
  if (open) openDetail(open);
  if (what === 'connect') openConnect();
  if (what === 'add') openForm();
  if (what === 'paste') openPaste();
  if (what === 'email') openConnect();
  if (what === 'demo') enterDemo();
  if (scan) act('POST', `scan/${scan}`);
  if (cut) {
    if (b.dataset.sure) act('DELETE', `accounts/${cut}`, undefined, 'Email diputuskan, datanya dihapus dari Cek Tagihanmu');
    else { b.dataset.sure = 1; b.textContent = 'Klik lagi untuk memutuskan dan menghapus datanya'; }
  }
  if (status) {
    view.status = status;
    for (const x of document.querySelectorAll('[data-status]')) x.setAttribute('aria-pressed', x.dataset.status === status);
    renderRows();
  }
});
app.addEventListener('input', (e) => {
  if (e.target.id === 'q') view.query = e.target.value;
  else if (e.target.id === 'by-account') view.account = e.target.value;
  else if (e.target.id === 'by-sort') view.sort = e.target.value;
  else return;
  renderRows();
});

if (hosted) enterDemo(); else refresh();
