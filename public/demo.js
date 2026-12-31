// Data contoh untuk mode contoh. Tidak ada yang dikirim atau disimpan.
import { addCycle, addDays, applyInstallments, applyPayments, localToday } from './core.js';

export function createDemo(publik) {
  const today = localToday();
  const accounts = [
    { id: 'd1', email: 'dimas.contoh@gmail.com', provider: 'gmail' },
    { id: 'd2', email: 'dimas.kerja@gmail.com', provider: 'gmail' },
    { id: 'd3', email: 'dimas.contoh@icloud.com', provider: 'icloud' },
  ].map((a) => ({ ...a, lastScan: new Date().toISOString(), truncated: false, scan: null }));

  // nama, kategori, akun, nominal, mata uang, siklus, hari sampai tanggal berikutnya, tambahan
  const rows = [
    ['Spotify', 'Hiburan', 0, 54990, 'IDR', 'monthly', 1, { method: 'DANA', auto: true }],
    ['Netflix', 'Hiburan', 0, 120000, 'IDR', 'monthly', 4, { method: 'DANA', auto: true }],
    ['Hostinger', 'Hosting', 0, 415000, 'IDR', 'monthly', 6, { dateKind: 'due', method: 'BCA', auto: false, payNumber: '8800 1234 5678', payUrl: 'https://www.hostinger.com' }],
    ['iCloud+ 200 GB', 'App Store', 2, 49000, 'IDR', 'monthly', 9],
    ['Grammarly', 'Kerja', 1, 12, 'USD', 'monthly', 9, { status: 'trial', dateKind: 'end' }],
    ['Claude', 'AI', 1, 20, 'USD', 'monthly', 13, { method: 'Kartu kredit', auto: true }],
    ['Figma', 'Kerja', 1, 16, 'USD', 'monthly', 18, { estimated: true, method: 'Kartu kredit', auto: true }],
    ['YouTube Premium', 'Hiburan', 0, 69000, 'IDR', 'monthly', 23],
    ['Rumahweb', 'Hosting', 1, 198000, 'IDR', 'yearly', 27, { method: 'BCA', auto: false }],
    ['Duolingo', 'Belajar', 2, 599000, 'IDR', 'yearly', 143],
    ['Crunchyroll', 'Hiburan', 0, 49000, 'IDR', 'monthly', 11, { status: 'cancelled', dateKind: 'end' }],
    ['Zoom', 'Kerja', 1, 15.99, 'USD', 'monthly', -64, { status: 'inactive', estimated: true }],
  ];
  const loan = { id: 'm:contoh', name: 'GoPay Later', category: 'Paylater & cicilan', amount: 185000, currency: 'IDR', cycle: 'monthly', nextDate: addDays(today, 7), dateKind: 'renew', estimated: false, status: 'active', manual: true, auto: false, method: 'GoPay', phone: '081234567890', installments: 6, paidCount: 2, account: null, accountId: null, lastCharge: null, history: [], source: null };
  let subs = [loan, ...rows.map(([name, category, a, amount, currency, cycle, days, extra = {}], i) => {
    const nextDate = addDays(today, days);
    const history = extra.status === 'trial' ? [] : Array.from({ length: cycle === 'yearly' ? 1 : 6 }, (_, k) => ({ date: addCycle(nextDate, cycle, -1 - k), amount, currency, subject: `Kuitansi ${name}` }));
    return {
      id: `d:${i}`, name, category, amount, currency, cycle, nextDate, dateKind: 'renew', estimated: false, status: 'active', manual: false, auto: null, method: null,
      accountId: accounts[a].id, account: accounts[a].email, lastCharge: history[0]?.date ?? null, history,
      source: { subject: extra.status === 'trial' ? `Uji coba ${name} dimulai` : `Kuitansi ${name}`, sender: '', date: history[0]?.date ?? addDays(today, -5) }, ...extra,
    };
  })];
  if (publik) { // versi umum tidak membaca email
    accounts.length = 0;
    subs = subs.map((s) => ({ ...s, manual: true, account: null, accountId: null, source: null }));
  }
  const originals = new Map(subs.map((s) => [s.id, s]));
  let nextId = 0;
  let payments = [];
  const state = () => ({ today, accounts, subscriptions: subs.map((s) => applyInstallments(applyPayments(s, payments, today), payments)) });

  return async (method, path, body) => {
    const [name, raw] = path.split('/');
    const id = decodeURIComponent(raw ?? '');
    if (name === 'parse') throw new Error('Tutup contoh dulu untuk membaca pesan Anda sendiri.');
    if (name === 'accounts' && method === 'POST') throw new Error('Mode contoh tidak terhubung ke email.');
    if (name === 'accounts') {
      accounts.splice(accounts.findIndex((a) => a.id === id), 1);
      subs = subs.filter((s) => s.accountId !== id);
    }
    if (name === 'subscriptions' && method === 'POST') subs = [...subs, { id: `m:${nextId++}`, category: 'Lainnya', account: null, accountId: null, history: [], source: null, dateKind: 'renew', estimated: false, status: 'active', manual: true, ...(body.installments && { category: 'Paylater & cicilan', auto: false }), ...body }];
    if (name === 'subscriptions' && method === 'PATCH') {
      subs = subs.map((s) => (s.id === id ? { ...s, ...body, estimated: body.nextDate ? false : s.estimated, dateKind: body.status === 'cancelled' ? 'end' : body.status === 'active' ? 'renew' : s.dateKind, edited: !s.manual } : s));
    }
    if (name === 'subscriptions' && method === 'DELETE') subs = subs.filter((s) => s.id !== id);
    if (name === 'payments' && method === 'POST') {
      const s = state().subscriptions.find((x) => x.id === id);
      payments = [...payments, { id: `p${nextId++}`, subId: id, due: s.nextDate, date: today, amount: s.amount, currency: s.currency }];
    }
    if (name === 'payments' && method === 'DELETE') payments = payments.filter((p) => p.id !== id);
    if (name === 'overrides') subs = subs.map((s) => (s.id === id ? originals.get(id) : s));
    return state();
  };
}
