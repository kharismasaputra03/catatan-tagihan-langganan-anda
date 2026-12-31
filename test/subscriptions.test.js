import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSubscriptions } from '../src/subscriptions.js';
import { addCycle, monthlyTotals } from '../public/core.js';

const today = '2026-12-22';
const ev = (o) => ({ accountId: 'a', account: 'a@gmail.com', messageId: o.date + o.kind, subject: 's', sender: 'x', kind: 'charge', serviceKey: 'netflix', serviceName: 'Netflix', category: 'Hiburan', amount: 120000, currency: 'IDR', cycle: 'monthly', nextDate: null, dateKind: 'renew', recurring: true, ...o });
const build = (events, extra = {}) => buildSubscriptions({ events, today, ...extra });

test('addCycle menjaga tanggal 31', () => {
  assert.equal(addCycle('2027-01-31', 'monthly', 1), '2027-02-28');
  assert.equal(addCycle('2027-01-31', 'monthly', 2), '2027-03-31');
  assert.equal(addCycle('2028-02-29', 'yearly', 1), '2029-02-28');
});

test('tanggal dari email dipakai apa adanya, tanpa label perkiraan', () => {
  const [s] = build([ev({ date: '2026-12-03', nextDate: '2027-01-03' })]);
  assert.deepEqual([s.nextDate, s.estimated, s.status], ['2027-01-03', false, 'active']);
});

test('tanpa tanggal di email: dihitung dari pola dan berlabel perkiraan', () => {
  const [s] = build(['2026-10-15', '2026-11-15', '2026-12-15'].map((date) => ev({ date, cycle: null })));
  assert.deepEqual([s.cycle, s.nextDate, s.estimated], ['monthly', '2027-01-15', true]);
});

test('struk tanpa nama aplikasi disambungkan hanya bila riwayatnya cocok', () => {
  const store = (serviceName, date, nextDate, amount = 10000) => ev({ serviceName, serviceKey: serviceName, category: 'App Store', date, nextDate, amount });
  const bare = store('50 GB', '2026-12-05', '2027-01-04');
  assert.deepEqual(build([store('Awanku: 50 GB', '2026-11-05', '2026-12-05'), bare]).map((s) => [s.name, s.history.length, s.nextDate]), [['Awanku: 50 GB', 2, '2027-01-04']]);
  assert.equal(build([store('Awanku: 50 GB', '2026-11-05', '2026-12-05', 20000), bare]).length, 2);
  // Dua aplikasi sama-sama cocok: jangan menebak.
  assert.equal(build([store('A: 50 GB', '2026-11-05', '2026-12-05'), store('B: 50 GB', '2026-11-05', '2026-12-05'), bare]).length, 3);
});

test('satu tagihan tanpa siklus: tanggal tidak ditebak', () => {
  const [s] = build([ev({ date: '2026-12-03', cycle: null })]);
  assert.deepEqual([s.cycle, s.nextDate], [null, null]);
});

test('invoice dan kuitansi untuk pembayaran sama dihitung sekali', () => {
  const [s] = build([ev({ date: '2026-12-03', messageId: '1' }), ev({ date: '2026-12-04', messageId: '2' })]);
  assert.equal(s.history.length, 1);
});

test('nominal mengikuti tagihan terbaru', () => {
  const [s] = build([ev({ date: '2026-12-03', amount: 150000 }), ev({ date: '2026-11-03' })]);
  assert.equal(s.amount, 150000);
});

test('pembatalan menandai berhenti, tagihan sesudahnya mengaktifkan lagi', () => {
  const cancel = ev({ date: '2026-12-10', kind: 'cancel', amount: null, currency: null, nextDate: '2027-01-03' });
  const [s] = build([ev({ date: '2026-12-03' }), cancel]);
  assert.deepEqual([s.status, s.nextDate, s.dateKind], ['cancelled', '2027-01-03', 'end']);
  const [again] = build([ev({ date: '2026-12-03' }), cancel, ev({ date: '2026-12-20' })]);
  assert.equal(again.status, 'active');
});

test('tagihan yang lama tidak muncul lagi dianggap tidak aktif dan tidak ditotal', () => {
  const subs = build([ev({ date: '2026-08-03' })]);
  assert.equal(subs[0].status, 'inactive');
  assert.deepEqual(monthlyTotals(subs), []);
});

test('pengirim tak dikenal hanya masuk bila polanya berulang', () => {
  const shop = (date) => ev({ date, serviceKey: 'kopi', serviceName: 'Kopi', recurring: false, cycle: null });
  assert.equal(build([shop('2026-12-03')]).length, 0);
  assert.equal(build([shop('2026-12-01'), shop('2026-12-12')]).length, 0);
  assert.equal(build([shop('2026-10-03'), shop('2026-11-03'), shop('2026-12-03')]).length, 1);
});

test('layanan sama di dua email tetap terpisah', () => {
  assert.equal(build([ev({ date: '2026-12-03' }), ev({ date: '2026-12-03', accountId: 'b', account: 'b@icloud.com' })]).length, 2);
});

test('koreksi pengguna menang; tanggal dan status gugur setelah tagihan baru', () => {
  const overrides = { 'a:netflix': { amount: 99000, nextDate: '2027-01-09', status: 'cancelled', updatedAt: '2026-12-10' } };
  const [s] = build([ev({ date: '2026-12-03' })], { overrides });
  assert.deepEqual([s.amount, s.nextDate, s.status, s.estimated], [99000, '2027-01-09', 'cancelled', false]);
  const [t] = build([ev({ date: '2026-12-03' }), ev({ date: '2026-12-20', nextDate: '2027-01-20' })], { overrides });
  assert.deepEqual([t.amount, t.nextDate, t.status], [99000, '2027-01-20', 'active']);
});

test('uji coba tidak ditotal; yang lewat tidak aktif', () => {
  const trial = (nextDate) => build([ev({ date: '2026-12-01', kind: 'trial', nextDate, dateKind: 'end' })]);
  assert.equal(trial('2026-12-30')[0].status, 'trial');
  assert.equal(trial('2026-12-08')[0].status, 'inactive');
});

test('langganan manual maju ke periode berikutnya', () => {
  const [s] = build([], { manual: [{ id: 'm:1', name: 'Gym', amount: 300000, currency: 'IDR', cycle: 'monthly', nextDate: '2026-11-30', status: 'active' }] });
  assert.deepEqual([s.nextDate, s.estimated, s.manual], ['2026-12-30', true, true]);
});

test('total dinormalkan per bulan dan dipisah per mata uang', () => {
  const s = (amount, currency, cycle) => ({ status: 'active', amount, currency, cycle });
  assert.deepEqual(monthlyTotals([s(20, 'USD', 'monthly'), s(1200000, 'IDR', 'yearly'), s(50000, 'IDR', 'monthly')]),
    [{ currency: 'IDR', amount: 150000 }, { currency: 'USD', amount: 20 }]);
});
