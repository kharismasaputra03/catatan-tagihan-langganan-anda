import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, findDate, isCandidate, parseEmail } from '../src/parser.js';

const mail = (o) => ({ id: '1', from: { name: '', address: '' }, subject: '', date: '2026-12-03', text: '', ...o });
const one = (o) => { const r = parseEmail(mail(o)); assert.equal(r.length, 1, JSON.stringify(r)); return r[0]; };

test('parseMoney membaca format Indonesia dan internasional', () => {
  const cases = [
    ['Rp 54.000', 54000, 'IDR'], ['Rp54.990,00', 54990, 'IDR'], ['IDR 1,234,567.00', 1234567, 'IDR'],
    ['Rp. 1.250.000', 1250000, 'IDR'], ['$20.00', 20, 'USD'], ['US$ 1,234.50', 1234.5, 'USD'],
    ['20,99 €', 20.99, 'EUR'], ['S$12.98', 12.98, 'SGD'], ['20.00 USD', 20, 'USD'], ['RM 17.90', 17.9, 'MYR'],
    ['186.000 IDR', 186000, 'IDR'],
  ];
  for (const [s, amount, currency] of cases) {
    const [m] = parseMoney(s);
    assert.deepEqual([m?.amount, m?.currency], [amount, currency], s);
  }
  assert.equal(parseMoney('$20.00 USD').length, 1);
  assert.equal(parseMoney('pesanan 12345 tanggal 3').length, 0);
});

test('findDate membaca nama bulan dua bahasa, ISO, angka, dan tanpa tahun', () => {
  const ref = '2026-12-03';
  assert.equal(findDate('3 Januari 2027', ref), '2027-01-03');
  assert.equal(findDate('January 3rd, 2027', ref), '2027-01-03');
  assert.equal(findDate('17 Agu 2027', ref), '2027-08-17');
  assert.equal(findDate('2027-01-03', ref), '2027-01-03');
  assert.equal(findDate('03/01/2027', ref), '2027-01-03');
  assert.equal(findDate('01/25/2027', ref), '2027-01-25');
  assert.equal(findDate('on Jan 3', ref), '2027-01-03');
  assert.equal(findDate('31 Februari 2027', ref), null);
  assert.equal(findDate('tidak ada', ref), null);
});

test('Netflix: nominal, siklus, dan tanggal berikutnya', () => {
  const e = one({
    from: { name: 'Netflix', address: 'info@account.netflix.com' }, subject: 'Kuitansi pembayaran Netflix Anda',
    text: 'Paket Standar\nHarga Rp 108.108\nPPN Rp 11.892\nTotal\nRp 120.000\nTanggal tagihan berikutnya: 3 Januari 2027',
  });
  assert.equal(e.serviceName, 'Netflix');
  assert.equal(e.kind, 'charge');
  assert.equal(e.amount, 120000);
  assert.equal(e.nextDate, '2027-01-03');
  assert.equal(e.cycle, 'monthly');
});

test('kuitansi Stripe memakai nama pengirim dan periode layanan', () => {
  const e = one({
    from: { name: 'Acme Notes, Inc.', address: 'invoice+statements+acct_1@stripe.com' }, subject: 'Your receipt from Acme Notes, Inc. #2041-1',
    text: 'Receipt from Acme Notes\n$8.00\nPaid December 3, 2026\nDEC 3, 2026 – JAN 3, 2027\nNotes Pro\nSubtotal $8.00\nTotal $8.00\nAmount paid $8.00',
  });
  assert.equal(e.serviceName, 'Acme Notes');
  assert.equal(e.amount, 8);
  assert.equal(e.currency, 'USD');
  assert.equal(e.nextDate, '2027-01-03');
});

test('satu kuitansi Apple dengan dua item menjadi dua langganan', () => {
  const r = parseEmail(mail({
    from: { name: 'Apple', address: 'no_reply@email.apple.com' }, subject: 'Your receipt from Apple.',
    text: 'Receipt\nDate Dec 3, 2026\nOrder ID MX1\nApple Services\niCloud+ with 200 GB (Monthly)\nRenews January 3, 2027\nRp 49.000\nApp Store\nFlowtime\nFlowtime Pro (Annual)\nRenews December 3, 2027\nRp 299.000\nSubtotal Rp 348.000\nTotal Rp 348.000',
  }));
  assert.deepEqual(r.map((e) => [e.serviceName, e.amount, e.cycle, e.nextDate]), [
    ['iCloud+ with 200 GB', 49000, 'monthly', '2027-01-03'],
    ['Flowtime Pro', 299000, 'yearly', '2027-12-03'],
  ]);
});

const apple = { name: 'Apple', address: 'no_reply@email.apple.com' };

test('konfirmasi Apple memakai nama langganan, bukan baris label', () => {
  const rows = [['Aplikasi', 'Catatku'], ['Langganan', 'Catatku Pro - Monthly'], ['Penyedia Konten', 'Contoh Labs'], ['Tanggal Pembelian', '5 Desember 2026'], ['Harga Pembaruan', 'Rp 75.000/bulan']];
  for (const sep of [': ', '\n', ':\n']) {
    const e = one({ from: apple, subject: 'Langganan Anda Telah Dikonfirmasi', text: `Konfirmasi Langganan\n${rows.map((r) => r.join(sep)).join('\n')}\nLangganan diperpanjang otomatis pada 5 Januari 2027` });
    assert.deepEqual([e.serviceName, e.amount, e.nextDate], ['Catatku Pro - Monthly', 75000, '2027-01-05'], JSON.stringify(sep));
  }
});

test('struk Apple dengan nama paket umum dilengkapi nama aplikasinya', () => {
  const struk = (rows) => one({ from: apple, subject: 'Struk Anda dari Apple.', text: `DITAGIHKAN KE\nJl Contoh 1\nIDN\n${rows}\nPerpanjang: 5 Jan 2027\nRp 10.000` }).serviceName;
  assert.equal(struk('App Store\nAwanku\n50 GB (Bulanan)'), 'Awanku: 50 GB');
  assert.equal(struk('App Store\n50 GB (Bulanan)'), '50 GB');
});

test('pemberitahuan kenaikan harga Apple bukan tagihan', () => {
  assert.deepEqual(parseEmail(mail({ from: apple, subject: 'Kenaikan Harga Langganan Anda', text: 'Awanku\nRp 99.000\nDiperpanjang 5 Januari 2027' })), []);
});

test('email palsu yang mengaku layanan terkenal diabaikan', () => {
  assert.deepEqual(parseEmail(mail({
    from: { name: 'Netflix Billing', address: 'billing@netflix-id-update.xyz' }, subject: 'Invoice: your subscription payment',
    text: 'Total $15.99 monthly subscription renews January 3, 2027',
  })), []);
  assert.deepEqual(parseEmail(mail({
    from: { name: 'Netflix', address: 'billing@evilnetflix.com' }, subject: 'Your subscription invoice', text: 'Total $15.99',
  })), []);
});

test('promo, pengembalian dana, pembayaran gagal, dan belanja diabaikan', () => {
  const spotify = { name: 'Spotify', address: 'no-reply@spotify.com' };
  assert.deepEqual(parseEmail(mail({ from: spotify, subject: 'Diskon 50% langganan Premium', text: 'Hanya Rp 27.500 per bulan' })), []);
  assert.deepEqual(parseEmail(mail({ from: spotify, subject: 'Your refund receipt', text: 'Total Rp 54.990' })), []);
  assert.deepEqual(parseEmail(mail({ from: spotify, subject: 'Pembayaran gagal', text: 'Total Rp 54.990' })), []);
  assert.deepEqual(parseEmail(mail({ from: { name: 'Tokopedia', address: 'noreply@tokopedia.com' }, subject: 'Pembayaran berhasil', text: 'Total Rp 254.990' })), []);
});

test('kaki email "berhenti berlangganan" bukan tanda langganan', () => {
  const e = one({ from: { name: 'Toko Kopi', address: 'halo@tokokopi.id' }, subject: 'Invoice pesanan', text: 'Total Rp 90.000\nBerhenti berlangganan email ini' });
  assert.equal(e.recurring, false);
});

test('pembatalan dan uji coba', () => {
  const c = one({ from: { name: 'Spotify', address: 'no-reply@spotify.com' }, subject: 'Your subscription has been cancelled', text: 'You will have access until January 9, 2027.' });
  assert.deepEqual([c.kind, c.nextDate], ['cancel', '2027-01-09']);
  const t = one({ from: { name: 'Canva', address: 'start@engage.canva.com' }, subject: 'Your free trial has started', text: 'Your trial ends on December 30, 2026. After that, $14.99 per month.' });
  assert.deepEqual([t.kind, t.nextDate, t.amount, t.cycle], ['trial', '2026-12-30', 14.99, 'monthly']);
});

test('pengingat jatuh tempo menjadi bill, bukan pembayaran', () => {
  const b = one({ from: { name: 'Biznet', address: 'billing@biznetnetworks.com' }, subject: 'Tagihan Internet Anda', text: 'Total tagihan: Rp 415.000\nJatuh tempo: 20 Desember 2026' });
  assert.deepEqual([b.kind, b.amount, b.nextDate], ['bill', 415000, '2026-12-20']);
});

test('isCandidate menyaring dari pengirim dan subjek', () => {
  assert.ok(isCandidate({ from: { address: 'a@b.co' }, subject: 'Your invoice' }));
  assert.ok(isCandidate({ from: { address: 'a@b.co' }, subject: 'Tagihan Desember' }));
  assert.ok(!isCandidate({ from: { address: 'teman@gmail.com' }, subject: 'Makan siang?' }));
});
