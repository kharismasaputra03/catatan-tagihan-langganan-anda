// Versi untuk umum: daftar, masuk, akun, dan halaman master.
import { daysBetween } from './core.js';
import { createMuka } from './muka.js';
import { createPengingat } from './pengingat.js';

let installer = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* tetap jalan tanpa mode luring */ });

export function createPublik({ $, app, esc, request, toast, act, openSheet, sheetTop, dateText, sheet, logo, money, reset, home, demo, paste, form, connect }) {
  const nav = $('.bar nav');
  const muka = createMuka({ logo, money });
  const pengingat = createPengingat({ $, request, toast, openSheet, sheetTop, sheet, home });
  const secret = (id, auto, label, min = 1) => `<label>${label}<span class="reveal"><input id="${id}" type="password" autocomplete="${auto}" required minlength="${min}" maxlength="200"><button class="quiet" type="button" data-reveal="${id}">Lihat</button></span></label>`;
  function reveal(root) {
    for (const b of root.querySelectorAll('[data-reveal]')) b.onclick = () => {
      const input = document.getElementById(b.dataset.reveal);
      input.type = input.type === 'password' ? 'text' : 'password';
      b.textContent = input.type === 'password' ? 'Lihat' : 'Tutup';
    };
  }
  function onSubmit(form, run) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const button = $('.main', form), problem = $('.problem', form);
      button.disabled = true;
      problem.hidden = true;
      try { await run(); } catch (err) { problem.textContent = err.message; problem.hidden = false; }
      button.disabled = false;
    };
  }

  /* ---------- Masuk dan daftar ---------- */
  let waitingCode = false;
  function showCode(code, then) {
    waitingCode = true;
    openSheet(`${sheetTop('Simpan kode pemulihan')}<div class="slab"><p>Bila lupa kata sandi, hanya kode ini yang bisa membuka akun Anda. Kami tidak menyimpannya, dan kode ini tidak ditampilkan lagi.</p>
      <p class="code">${esc(code)}</p><button class="quiet" type="button" id="copy">Salin kode</button>
      <label class="check"><input type="checkbox" id="saved"><span>Kode sudah saya simpan di tempat aman</span></label><button class="main" type="button" id="done" disabled>Lanjut</button></div>`);
    $('.close', sheet).hidden = true;
    $('#copy').onclick = async (e) => { try { await navigator.clipboard.writeText(code); e.target.textContent = 'Disalin'; } catch { toast('Browser menolak penyalinan. Tulis kodenya.'); } };
    $('#saved').onchange = (e) => { $('#done').disabled = !e.target.checked; };
    $('#done').onclick = () => { waitingCode = false; sheet.close(); then?.(); };
  }
  sheet.addEventListener('cancel', (e) => { if (waitingCode) e.preventDefault(); });
  sheet.addEventListener('click', (e) => { if (waitingCode && e.target === sheet) e.stopImmediatePropagation(); }, true);

  async function enter() {
    reset();
    app.innerHTML = '<p class="loading">Memuat catatan…</p>';
    nav.hidden = false;
    await home();
  }
  function showAuth(auth, mode = auth.open && !localStorage.getItem('nota-pernah') ? 'daftar' : 'masuk') {
    if (sheet.open && !waitingCode) sheet.close();
    reset();
    nav.hidden = true;
    app.innerHTML = `<section class="muka"><div class="intro"><h1>Cek tagihanmu sebelum ditagih</h1>
      <p>Langganan, paylater, dan cicilan dalam satu struk. Lengkap dengan sisa utang dan pengingat jatuh tempo.</p>
      <div class="actions"><button class="main" type="button" id="to-gate">${mode === 'daftar' ? 'Daftar gratis' : 'Masuk'}</button><button class="quiet" type="button" id="try">Lihat contoh isinya</button></div></div>
      ${muka.art()}
      <div class="gate" id="gate"><div class="seg" role="group" aria-label="Masuk atau daftar"><button type="button" data-mode="daftar" aria-pressed="${mode === 'daftar'}">Daftar</button><button type="button" data-mode="masuk" aria-pressed="${mode === 'masuk'}">Masuk</button></div><form id="auth" novalidate></form></div></section>
      ${muka.features()}
      <footer class="foot"><a href="/bantuan">Bantuan lewat WhatsApp</a><a href="/privasi">Kebijakan privasi</a><a href="/syarat">Syarat penggunaan</a><a href="/hapus-akun">Hapus akun</a></footer>`;
    muka.wire(app);
    $('#to-gate').onclick = () => { $('#gate').scrollIntoView({ block: 'center' }); $('#a-name')?.focus({ preventScroll: true }); };
    $('#try').onclick = demo;
    for (const b of app.querySelectorAll('[data-mode]')) b.onclick = () => showAuth(auth, b.dataset.mode);
    const form = $('#auth');
    const name = '<label>Nama pengguna<input id="a-name" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="30"></label>';
    const end = (label) => `<p class="problem" role="alert" hidden></p><button class="main">${label}</button>`;
    if (mode === 'daftar' && !auth.open) { form.innerHTML = '<p>Pendaftaran sedang ditutup. Coba lagi lain waktu.</p>'; return; }
    form.innerHTML = {
      daftar: `${name}${secret('a-pass', 'new-password', 'Kata sandi, minimal 10 karakter', 10)}<label class="check"><input type="checkbox" id="a-ok"><span>Saya setuju dengan <a href="/syarat" target="_blank">syarat penggunaan</a> dan <a href="/privasi" target="_blank">kebijakan privasi</a></span></label>${end('Buat akun gratis')}<p class="help">Tidak perlu email atau nomor HP.</p>`,
      masuk: `${name}${secret('a-pass', 'current-password', 'Kata sandi')}${end('Masuk')}<button class="link" type="button" id="lupa">Lupa kata sandi</button>`,
      pulihkan: `${name}<label>Kode pemulihan<input id="a-code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" maxlength="40"></label>${secret('a-pass', 'new-password', 'Kata sandi baru, minimal 10 karakter', 10)}${end('Ganti kata sandi')}`,
    }[mode];
    reveal(form);
    if ($('#lupa')) $('#lupa').onclick = () => showAuth(auth, 'pulihkan');
    onSubmit(form, async () => {
      const body = { name: $('#a-name').value, password: $('#a-pass').value };
      if (mode === 'daftar') body.setuju = $('#a-ok').checked;
      if (mode === 'pulihkan') body.code = $('#a-code').value;
      const result = await request('POST', mode === 'masuk' ? 'auth/masuk' : `auth/${mode}`, body);
      try { localStorage.setItem('nota-pernah', '1'); } catch { /* penyimpanan browser dimatikan */ }
      if (result.code) showCode(result.code, enter); else await enter();
    });
  }

  /* ---------- Akun ---------- */
  function openAccount({ user }) {
    const ios = /iphone|ipad/i.test(navigator.userAgent), installed = matchMedia('(display-mode: standalone)').matches;
    openSheet(`${sheetTop('Akun')}<div class="slab"><p><b>${esc(user.name)}</b><br><span class="help">Terdaftar sejak ${dateText(user.created)}</span></p>
      ${user.master ? '<button class="main" type="button" id="to-master">Buka halaman master</button>' : ''}
      ${installed ? '' : installer ? '<button class="quiet" type="button" id="install">Pasang di perangkat ini</button>' : `<p class="help">${ios ? 'Pasang di iPhone: ketuk tombol Bagikan di Safari, lalu Tambah ke Layar Utama.' : 'Pasang sebagai aplikasi: buka menu browser, lalu pilih Instal aplikasi atau Tambahkan ke layar utama.'}</p>`}
      <button class="quiet" type="button" id="remind">Pengingat jatuh tempo</button>
      <button class="quiet" type="button" id="export">Unduh data saya</button><button class="quiet" type="button" id="out">Keluar</button>
      <details><summary>Ganti kata sandi</summary><form id="s-pass" class="slab" novalidate>${secret('s-old', 'current-password', 'Kata sandi sekarang')}${secret('s-new', 'new-password', 'Kata sandi baru, minimal 10 karakter', 10)}<p class="problem" role="alert" hidden></p><button class="main">Ganti kata sandi</button></form></details>
      <details><summary>Buat kode pemulihan baru</summary><form id="s-code" class="slab" novalidate>${secret('s-cpass', 'current-password', 'Kata sandi')}<p class="problem" role="alert" hidden></p><button class="main">Buat kode baru</button></form></details>
      <details><summary>Keluar dari semua perangkat lain</summary><p style="margin-top:12px"><button class="quiet" type="button" id="all-out">Keluarkan perangkat lain</button></p></details>
      ${user.master ? '' : '<details><summary>Masukkan kode master</summary><form id="s-master" class="slab" novalidate><label>Kode master<input id="s-mcode" autocomplete="off" spellcheck="false" maxlength="40"></label><p class="problem" role="alert" hidden></p><button class="main">Aktifkan</button></form></details>'}
      ${user.master ? '' : `<details><summary>Hapus akun</summary><form id="s-del" class="slab" novalidate><p class="help">Akun dan semua catatan dihapus saat itu juga dan tidak bisa dikembalikan.</p>${secret('s-dpass', 'current-password', 'Kata sandi')}<p class="problem" role="alert" hidden></p><button class="main">Hapus akun selamanya</button></form></details>`}
      <p class="help foot-in"><a href="/bantuan">Bantuan lewat WhatsApp</a><a href="/privasi">Kebijakan privasi</a><a href="/syarat">Syarat penggunaan</a></p></div>`);
    reveal(sheet);
    const tap = (id, run) => { const b = $(id); if (b) b.onclick = () => Promise.resolve(run()).catch((e) => toast(e.message)); };
    tap('#to-master', async () => { await showMaster(); sheet.close(); });
    tap('#install', async () => { installer.prompt(); await installer.userChoice; installer = null; sheet.close(); });
    tap('#remind', pengingat.open);
    tap('#export', async () => {
      const data = await request('GET', 'ekspor');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `nota-${data.dibuat}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    const leave = async () => { sheet.close(); showAuth(await request('GET', 'auth'), 'masuk'); };
    tap('#out', async () => { await pengingat.forget(); await request('POST', 'auth/keluar'); await leave(); });
    tap('#all-out', async () => { await request('POST', 'akun/keluar-semua'); toast('Perangkat lain sudah dikeluarkan'); });
    onSubmit($('#s-pass'), async () => { await request('POST', 'akun/sandi', { old: $('#s-old').value, password: $('#s-new').value }); sheet.close(); toast('Kata sandi diganti. Perangkat lain dikeluarkan'); });
    onSubmit($('#s-code'), async () => { const { code } = await request('POST', 'akun/kode', { password: $('#s-cpass').value }); showCode(code); });
    if ($('#s-master')) onSubmit($('#s-master'), async () => { await request('POST', 'akun/master', { code: $('#s-mcode').value }); sheet.close(); toast('Akun ini sekarang master'); await showMaster(); });
    if ($('#s-del')) onSubmit($('#s-del'), async () => { await request('POST', 'akun/hapus', { password: $('#s-dpass').value }); await pengingat.forget(true); try { localStorage.removeItem('nota-pernah'); } catch { /* biarkan */ } await leave(); toast('Akun dan datanya sudah dihapus'); });
  }

  /* ---------- Halaman master ---------- */
  const find = { q: '', page: 0 };
  let onMaster = false;
  async function showMaster(send) {
    const query = `?q=${encodeURIComponent(find.q)}&page=${find.page}`;
    const d = send ? await request('POST', `master/${send[0]}${query}`, send[1]) : await request('GET', `master${query}`);
    onMaster = true;
    nav.hidden = true;
    const n = (v) => new Intl.NumberFormat('id-ID').format(v);
    const ago = (day) => { const x = day ? daysBetween(day, d.today) : null; return x == null ? 'Belum pernah' : x === 0 ? 'Hari ini' : x === 1 ? 'Kemarin' : `${x} hari lalu`; };
    const plot = (title, key) => {
      const top = Math.max(1, ...d.days.map((x) => x[key]));
      const short = (x) => dateText(x, { day: 'numeric', month: 'short' });
      return `<div class="plot"><h2>${title}</h2><div class="bars" role="img" aria-label="${title}, 30 hari terakhir. Tertinggi ${n(top)}, hari ini ${n(d.days.at(-1)[key])}.">${d.days.map((x) => `<i style="height:${(x[key] / top) * 100}%" title="${short(x.day)}: ${n(x[key])}"></i>`).join('')}</div><div class="axis"><span>${short(d.days[0].day)}</span><span>tertinggi ${n(top)}</span><span>hari ini</span></div></div>`;
    };
    const caret = document.activeElement?.id === 'm-q' ? document.activeElement.selectionStart : null;
    app.innerHTML = `<section class="board"><div class="head"><h1>Halaman master</h1><button class="quiet" type="button" id="m-back">Ke catatan saya</button></div>
      <div class="tiles">${[['Sedang online', d.online], ['Total pengguna', d.total], ['Aktif hari ini', d.activeToday], ['Aktif 7 hari', d.active7], ['Aktif 30 hari', d.active30], ['Pendaftar 7 hari', d.new7], ['Login hari ini', d.loginToday], ['Login gagal hari ini', d.failedToday], ['Pengunjung hari ini', d.visitorsToday], ['Diblokir', d.blocked]].map(([l, v]) => `<div class="tile"><b>${n(v)}</b><span>${l}</span></div>`).join('')}</div>
      <div class="plots">${plot('Pengguna aktif per hari', 'active')}${plot('Pendaftar per hari', 'joined')}${plot('Login per hari', 'login')}${plot('Pengunjung per hari', 'visitors')}</div>
      <div class="head"><div><h2>Pendaftaran ${d.open ? 'dibuka' : 'ditutup'}</h2><p class="help">${d.open ? 'Siapa pun bisa membuat akun.' : 'Hanya pengguna lama yang bisa masuk.'}</p></div><button class="quiet" type="button" id="m-open">${d.open ? 'Tutup pendaftaran' : 'Buka pendaftaran'}</button></div>
      <div><div class="head"><h2>Pengguna</h2><input id="m-q" type="search" placeholder="Cari nama pengguna" aria-label="Cari nama pengguna" value="${esc(find.q)}" style="max-width:280px"></div>
        <table class="people"><thead><tr><th>Nama</th><th class="late-col">Terdaftar</th><th>Terakhir aktif</th><th></th></tr></thead><tbody>${d.users.map((u) => `<tr><td>${esc(u.name)} ${u.role === 'master' ? '<span class="tag">Master</span>' : u.status === 'blocked' ? '<span class="tag late">Diblokir</span>' : ''}</td><td class="late-col">${dateText(u.created, { day: 'numeric', month: 'short', year: 'numeric' })}</td><td>${ago(u.seen)}</td><td>${u.role === 'master' ? '' : `<button class="link" type="button" data-block="${esc(u.id)}" data-now="${u.status}">${u.status === 'blocked' ? 'Buka blokir' : 'Blokir'}</button>${u.status === 'blocked' ? ` <button class="link" type="button" data-erase="${esc(u.id)}">Hapus</button>` : ''}`}</td></tr>`).join('') || '<tr><td colspan="4">Tidak ada yang cocok.</td></tr>'}</tbody></table>
        ${d.found > d.size ? `<div class="head" style="margin-top:12px"><button class="quiet" type="button" id="m-prev" ${d.page ? '' : 'disabled'}>Sebelumnya</button><span class="help">Halaman ${d.page + 1} dari ${Math.ceil(d.found / d.size)}</span><button class="quiet" type="button" id="m-next" ${(d.page + 1) * d.size < d.found ? '' : 'disabled'}>Berikutnya</button></div>` : ''}</div>
      <div><h2>Catatan tindakan</h2><ul class="trail">${d.log.map((l) => `<li>${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(l.at))}: ${esc(l.who)} ${esc(l.what)}${l.target ? ` ${esc(l.target)}` : ''}</li>`).join('') || '<li>Belum ada.</li>'}</ul></div>
      <p class="help">Sedang online berarti aktif dalam 5 menit terakhir. Pengunjung adalah orang yang membuka halaman depan tanpa masuk. Master tidak bisa melihat tagihan, nominal, atau pesan pengguna.</p></section>`;
    const again = (s) => showMaster(s).catch((e) => toast(e.message));
    $('#m-back').onclick = () => { onMaster = false; nav.hidden = false; home(); };
    $('#m-open').onclick = () => again(['pendaftaran', { open: !d.open }]);
    let wait;
    $('#m-q').oninput = (e) => { clearTimeout(wait); wait = setTimeout(() => { find.q = e.target.value; find.page = 0; if (onMaster) again(); }, 350); };
    if (caret !== null) { $('#m-q').focus(); $('#m-q').setSelectionRange(caret, caret); }
    if ($('#m-prev')) { $('#m-prev').onclick = () => { find.page--; again(); }; $('#m-next').onclick = () => { find.page++; again(); }; }
    for (const b of app.querySelectorAll('[data-erase]')) b.onclick = () => {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Klik lagi untuk menghapus selamanya'; return; }
      again(['hapus', { id: b.dataset.erase }]);
    };
    for (const b of app.querySelectorAll('[data-block]')) b.onclick = () => {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = b.dataset.now === 'blocked' ? 'Klik lagi untuk membuka' : 'Klik lagi untuk memblokir'; return; }
      again(['blokir', { id: b.dataset.block, blocked: b.dataset.now !== 'blocked' }]);
    };
  }

  // Teks yang dibagikan dari aplikasi lain (Android) dititipkan service worker di cache.
  async function ready() {
    const asked = new URLSearchParams(location.search);
    if (asked.has('tambah')) { history.replaceState(null, '', '/'); openAdd(); return; } // pintasan di ikon aplikasi
    if (!asked.has('bagikan')) return;
    history.replaceState(null, '', '/');
    const cache = await caches.open('nota-titipan');
    const text = await (await cache.match('/titipan'))?.text();
    await cache.delete('/titipan');
    if (text) paste(text);
  }
  const emailConsent = `<div class="risiko"><p><b>Sebelum menghubungkan</b></p><ul><li>App password memberi akses ke seluruh isi email Anda, bukan hanya tagihan.</li><li>Kami hanya membuka email tagihan, dan menyimpan nama layanan, nominal, tanggal, pengirim, dan judulnya.</li><li>Tidak ada sistem yang sepenuhnya bebas dari kebocoran. Bila curiga, cabut app password di akun Google atau Apple; aksesnya langsung mati.</li></ul><label class="check"><input type="checkbox" id="c-ok"><span>Saya paham risikonya dan memilih menghubungkan email saya sendiri, sesuai <a href="/syarat" target="_blank">syarat penggunaan</a></span></label></div>`;
  function openAdd() {
    openSheet(`${sheetTop('Tambah tagihan')}<div class="cara"><button type="button" id="by-mail"><b>Hubungkan Gmail atau iCloud</b><span>Tagihan setahun terakhir terbaca sendiri</span></button><button type="button" id="by-text"><b>Tempel pesan tagihan</b><span>Dari SMS, WhatsApp, atau notifikasi</span></button><button type="button" id="by-hand"><b>Isi sendiri</b><span>Langganan, paylater, atau cicilan</span></button></div>`);
    $('#by-mail').onclick = connect;
    $('#by-text').onclick = () => paste();
    $('#by-hand').onclick = form;
  }
  function emptyHome() {
    app.innerHTML = `<section class="muka kosong"><div class="intro"><h1>Mulai dari satu tagihan</h1><p>Hubungkan Gmail atau iCloud supaya tagihannya terbaca sendiri, atau tempel satu pesan tagihan dari SMS dan WhatsApp.</p>
      <div class="actions"><button class="main" type="button" data-do="email">Hubungkan email</button><button class="quiet" type="button" data-do="paste">Tempel pesan</button><button class="quiet" type="button" data-do="add">Isi sendiri</button><button class="quiet" type="button" data-do="demo">Lihat contoh</button></div></div>${muka.art()}</section>`;
    muka.wire(app);
  }
  // Ditawarkan setelah ada tagihan, saat gunanya sudah jelas.
  const reminderCard = (state) => (state.pengingat || !state.subscriptions.length || pengingat.dismissed() ? '' : `<div class="ajakan">${muka.BELL}<p><b>Jangan sampai kena denda</b><span>Kami kabari di perangkat ini sebelum tagihan jatuh tempo.</span></p><button class="main" type="button" id="remind-on">Nyalakan pengingat</button><button class="link" type="button" id="remind-later">Nanti saja</button></div>`);
  function wireHome() {
    if (!$('#remind-on')) return;
    $('#remind-on').onclick = () => pengingat.open().catch((e) => toast(e.message));
    $('#remind-later').onclick = () => { pengingat.dismiss(); $('.ajakan').remove(); };
  }
  return { showAuth, openAccount, ready, emptyHome, openAdd, emailConsent, reminderCard, wireHome };
}
