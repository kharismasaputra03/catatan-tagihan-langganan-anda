// Halaman depan versi umum: struk yang bisa dicentang dan tiga contoh yang bisa dicoba.
const BILLS = [['Listrik', 312000, 'tgl 3'], ['Netflix', 120000, 'tgl 5'], ['Kredivo', 250500, 'tgl 15, cicilan 3 dari 6'], ['Internet rumah', 350000, 'tgl 20']];
const MESSAGES = [
  ['Kredivo', 'Kredivo: cicilan ke-3 dari 6 sebesar Rp250.500 jatuh tempo 15 Januari 2027.', { Layanan: 'Kredivo', 'Per bulan': 'Rp 250.500', 'Jatuh tempo': '15 Januari', Cicilan: '3 dari 6' }],
  ['Listrik', 'Tagihan listrik Januari Rp312.000. Bayar sebelum 20 Januari 2027.', { Layanan: 'Listrik', 'Per bulan': 'Rp 312.000', 'Jatuh tempo': '20 Januari', Cicilan: 'Tidak ada' }],
  ['Spotify', 'Paket Spotify Premium Anda diperpanjang 9 Januari 2027, Rp54.990.', { Layanan: 'Spotify', 'Per bulan': 'Rp 54.990', 'Jatuh tempo': '9 Januari', Cicilan: 'Tidak ada' }],
];
const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7ZM10 20h4"/></svg>';

export function createMuka({ logo, money }) {
  const rp = (n) => money(n, 'IDR');
  const total = BILLS.reduce((n, b) => n + b[1], 0);
  const art = () => `<div class="art"><div class="hp"><span class="kamera"></span><p>Belum dibayar bulan ini</p><b class="sisa" aria-live="polite">${rp(total)}</b><progress max="${total}" value="0" aria-label="Sudah dibayar"></progress></div>
      <div class="celah"><div class="struk"><p class="judul">Tagihan Januari</p>
      ${BILLS.map(([n, a, d], i) => `<button type="button" role="checkbox" aria-checked="false" data-bill="${i}"><span class="kotak"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 5 5L20 6"/></svg></span><span class="apa"><b>${n}</b><small>${d}</small></span><span class="harga">${rp(a)}</span></button>`).join('')}
      <p class="ajak">Coba centang satu tagihan</p><span class="stempel" aria-hidden="true">LUNAS</span></div></div></div>`;
  const features = () => `<section class="coba"><div class="babak"><div><h2>Tempel pesannya, tagihannya langsung tercatat</h2><p>Dari SMS atau WhatsApp. Bisa juga menghubungkan Gmail dan iCloud supaya terbaca sendiri. Pilih contoh pesan untuk melihat hasilnya.</p></div>
      <div class="tempel"><div class="seg" role="group" aria-label="Contoh pesan">${MESSAGES.map(([n], i) => `<button type="button" data-msg="${i}" aria-pressed="${!i}">${n}</button>`).join('')}</div><p class="gelembung"></p><dl aria-live="polite"></dl></div></div>
    <div class="babak balik"><div><h2>Sisa cicilan selalu ketahuan</h2><p>Geser untuk melihat sisanya tiap kali Anda membayar.</p></div>
      <div class="cicil"><p><b class="sisa-c"></b><span class="ket-c"></span></p><input type="range" min="0" max="6" value="2" aria-label="Cicilan yang sudah dibayar"><div class="lembar" aria-hidden="true">${'<i></i>'.repeat(6)}</div></div></div>
    <div class="babak"><div><h2>Diingatkan sebelum jatuh tempo</h2><p>Notifikasi muncul di HP walau aplikasinya ditutup. Anda yang memilih kapan.</p></div>
      <div class="kabar"><div class="seg" role="group" aria-label="Kapan diingatkan">${[['3', '3 hari sebelum'], ['1', 'Sehari sebelum'], ['0', 'Hari-H']].map(([v, t]) => `<button type="button" data-day="${v}" aria-pressed="${v === '1'}">${t}</button>`).join('')}</div><div class="notif" aria-live="polite">${BELL}<p><b></b><span></span></p></div></div></div></section>`;

  function wire(root) {
    const $ = (s) => root.querySelector(s);
    const all = (s) => [...root.querySelectorAll(s)];
    const struk = $('.struk');
    if (struk) struk.onclick = (e) => {
      const b = e.target.closest('[data-bill]');
      if (!b) return;
      b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'));
      const paid = all('[data-bill][aria-checked=true]').reduce((n, x) => n + BILLS[x.dataset.bill][1], 0);
      $('.sisa').textContent = paid === total ? 'Beres semua' : rp(total - paid);
      $('.hp progress').value = paid;
      struk.classList.toggle('lunas', paid === total);
      $('.ajak').textContent = paid === total ? 'Bulan ini tenang' : paid ? 'Lanjutkan sampai lunas' : 'Coba centang satu tagihan';
    };
    if (!$('.coba')) return;
    const press = (attr, on) => { for (const b of all(`[data-${attr}]`)) b.setAttribute('aria-pressed', String(b === on)); };
    const read = (i) => {
      $('.gelembung').textContent = MESSAGES[i][1];
      $('.tempel dl').innerHTML = Object.entries(MESSAGES[i][2]).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    };
    for (const b of all('[data-msg]')) b.onclick = () => { press('msg', b); read(b.dataset.msg); };
    read(0);
    const range = $('.cicil input');
    const slide = () => {
      const paid = Number(range.value);
      $('.sisa-c').textContent = paid === 6 ? 'Lunas' : rp((6 - paid) * 250500);
      $('.ket-c').textContent = paid === 6 ? 'Tidak ada tagihan lagi' : `sisa ${6 - paid} dari 6 kali bayar`;
      all('.lembar i').forEach((x, i) => x.classList.toggle('sudah', i < paid));
      range.setAttribute('aria-valuetext', `${paid} dari 6 sudah dibayar`);
    };
    range.oninput = slide;
    slide();
    const tell = (d) => {
      $('.notif b').textContent = `Tagihan Netflix ${{ 3: '3 hari lagi', 1: 'besok', 0: 'hari ini' }[d]}`;
      $('.notif span').textContent = `Dikirim ${{ 3: '2', 1: '4', 0: '5' }[d]} Januari, 08.00`;
      const n = $('.notif');
      n.classList.remove('masuk'); void n.offsetWidth; n.classList.add('masuk');
    };
    for (const b of all('[data-day]')) b.onclick = () => { press('day', b); tell(b.dataset.day); };
    tell('1');
  }
  return { art, features, wire, BELL };
}
