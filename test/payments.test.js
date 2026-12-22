import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSubscriptions } from '../src/subscriptions.js';
import { needByMethod } from '../public/core.js';

const today = '2026-12-22';
const gym = (o) => ({ id: 'm:1', name: 'Gym', amount: 300000, currency: 'IDR', cycle: 'monthly', nextDate: '2026-12-20', status: 'active', auto: false, ...o });
const paid = (due, o) => ({ id: 'p' + due, subId: 'm:1', due, date: due, amount: 300000, currency: 'IDR', ...o });
const bill = { accountId: 'a', account: 'a@gmail.com', messageId: '1', subject: 's', sender: 'x', kind: 'bill', serviceKey: 'biznet', serviceName: 'Biznet', amount: 415000, currency: 'IDR', cycle: 'monthly', date: '2026-12-10', nextDate: '2026-12-20', dateKind: 'due', recurring: true };

test('tagihan bayar sendiri yang lewat tidak maju sebelum dibayar', () => {
  const [s] = buildSubscriptions({ events: [], manual: [gym()], today });
  assert.deepEqual([s.nextDate, s.estimated], ['2026-12-20', false]);
});

test('ditandai dibayar: masuk riwayat dan maju satu periode, tanggal 31 terjaga', () => {
  const [s] = buildSubscriptions({ events: [], manual: [gym()], payments: [paid('2026-12-20')], today });
  assert.deepEqual([s.nextDate, s.history.length, s.history[0].paymentId], ['2027-01-20', 1, 'p2026-12-20']);
  const [t] = buildSubscriptions({ events: [], manual: [gym({ nextDate: '2027-01-31' })], payments: [paid('2027-01-31'), paid('2027-02-28')], today: '2027-03-01' });
  assert.equal(t.nextDate, '2027-03-31');
});

test('tagihan email: jatuh tempo berarti bayar sendiri; kuitansi menyusul tidak dihitung dua kali', () => {
  const payments = [{ id: 'p', subId: 'a:biznet', due: '2026-12-20', date: '2026-12-19', amount: 415000, currency: 'IDR' }];
  const [s] = buildSubscriptions({ events: [bill], today });
  assert.equal(s.auto, false);
  const receipt = { ...bill, kind: 'charge', messageId: '2', date: '2026-12-20', nextDate: null, dateKind: 'renew' };
  const [r] = buildSubscriptions({ events: [bill, receipt], payments, today });
  assert.equal(r.history.length, 1);
  assert.equal(r.nextDate, '2027-01-20');
});

test('tagihan email berikutnya menggantikan tanggal perkiraan', () => {
  const payments = [{ id: 'p', subId: 'a:biznet', due: '2026-12-20', date: '2026-12-19', amount: 415000, currency: 'IDR' }];
  const next = { ...bill, messageId: '3', date: '2027-01-08', nextDate: '2027-01-18' };
  const [s] = buildSubscriptions({ events: [bill, next], payments, today: '2027-01-09' });
  assert.deepEqual([s.nextDate, s.estimated], ['2027-01-18', false]);
});

test('tagihan yang diatur bayar sendiri tetap terlihat walau lama lewat', () => {
  const overrides = { 'a:biznet': { auto: false, updatedAt: '2026-12-11' } };
  assert.equal(buildSubscriptions({ events: [bill], today: '2027-01-15' })[0].status, 'inactive');
  const [s] = buildSubscriptions({ events: [bill], overrides, today: '2027-01-15' });
  assert.deepEqual([s.status, s.edited], ['active', undefined]);
});

test('kebutuhan saldo per metode: per mata uang, mingguan berulang, yang lewat ikut', () => {
  const s = (method, amount, nextDate, o) => ({ method, amount, nextDate, currency: 'IDR', cycle: 'monthly', status: 'active', ...o });
  const need = needByMethod([
    s('DANA', 50000, '2026-12-23'), s('dana', 10000, '2026-12-24', { cycle: 'weekly' }), s('DANA', 5, '2026-12-25', { currency: 'USD' }),
    s('BCA', 300000, '2026-12-21', { auto: false }), s('BCA', 1, '2027-02-20'), s(null, 9, '2026-12-23'), s('DANA', 7, '2026-12-23', { status: 'cancelled' }),
  ], '2026-12-22', '2027-01-20');
  assert.deepEqual(need, [
    { method: 'BCA', count: 1, sums: [{ currency: 'IDR', amount: 300000 }] },
    { method: 'DANA', count: 6, sums: [{ currency: 'IDR', amount: 90000 }, { currency: 'USD', amount: 5 }] },
  ]);
});
