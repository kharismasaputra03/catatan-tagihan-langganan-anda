import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMessage } from '../src/message.js';
import { createApi } from '../src/api.js';
import { needByMethod } from '../public/core.js';

const today = '2026-12-22';
test('pesan tagihan mengisi nama, nominal, jatuh tempo, dan cicilan', () => {
  const cases = [
    ['Tagihan SPayLater kamu Rp125.000 jatuh tempo 5 Januari 2027. Bayar sebelum kena denda Rp10.000.', ['SPayLater', 125000, '2027-01-05', null]],
    ['Kredivo: cicilan ke-3 dari 6 sebesar Rp 250.500 jatuh tempo tgl 25. Abaikan bila sudah bayar', ['Kredivo', 250500, '2026-12-25', 6]],
    ['GoPayLater: total tagihan Desember Rp 1.250.000, batas pembayaran 01/01/2027', ['GoPay Later', 1250000, '2027-01-01', null]],
    ['Home Credit angsuran 12/12 Rp 300.000 paling lambat tanggal 10', ['Home Credit', 300000, '2027-01-10', 12]],
    ['Paket Netflix diperpanjang 3 Jan 2027, Rp 120.000', ['Netflix', 120000, '2027-01-03', null]],
    ['halo apa kabar', ['', null, null, null]],
  ];
  for (const [text, want] of cases) {
    const r = parseMessage(text, today);
    assert.deepEqual([r.name, r.amount, r.nextDate, r.installments], want, text);
  }
  assert.equal(parseMessage('Kredivo cicilan ke-3 dari 6 Rp 1.000', today).paidCount, 2);
});

test('cicilan: maju tiap dibayar, lunas berhenti, dan bisa dibatalkan', async () => {
  const data = { accounts: [], events: [], overrides: {}, manual: [], payments: [] };
  const api = createApi({ data, save: async () => {}, mailbox: null, today: () => today });
  const add = (o) => api.call('POST', 'subscriptions', '', { name: 'Kredivo', amount: 200000, nextDate: '2026-12-31', cycle: 'monthly', method: 'DANA', installments: 3, paidCount: 1, phone: '+62 812-3456-789', ...o });
  let { subscriptions: [s] } = await add();
  assert.deepEqual([s.phone, s.paid, s.left, s.auto, s.category], ['08123456789', 1, 2, false, 'Paylater & cicilan']);
  assert.equal(needByMethod([s], today, '2027-12-31')[0].sums[0].amount, 400000); // hanya sisa cicilan
  const pay = async () => { [s] = (await api.call('POST', 'payments', s.id, { due: s.nextDate })).subscriptions; };
  await pay();
  assert.deepEqual([s.left, s.nextDate, s.done], [1, '2027-01-31', undefined]);
  await pay();
  assert.deepEqual([s.left, s.nextDate, s.done, s.status], [0, null, true, 'cancelled']);
  await assert.rejects(pay(), /lunas/);
  [s] = (await api.call('DELETE', 'payments', data.payments.at(-1).id)).subscriptions;
  assert.deepEqual([s.left, s.nextDate, s.status], [1, '2027-01-31', 'active']);
  await assert.rejects(add({ phone: 'abc' }), /Nomor HP/);
  await assert.rejects(add({ installments: 0 }), /cicilan/);
  await assert.rejects(api.call('POST', 'accounts', '', { email: 'a@b.co', password: 'x', provider: 'gmail' }), /belum tersedia/);
});
