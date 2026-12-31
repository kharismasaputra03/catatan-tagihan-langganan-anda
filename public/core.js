// Perhitungan yang dipakai server dan browser. Semua tanggal berbentuk "YYYY-MM-DD".
const DAY = 86400000;
const utc = (s) => Date.parse(s + 'T00:00:00Z');
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
export const addDays = (s, n) => new Date(utc(s) + n * DAY).toISOString().slice(0, 10);
export const localToday = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

const MONTHS = { monthly: 1, quarterly: 3, yearly: 12 };
// Dihitung dari tanggal awal, jadi 31 Jan -> 28 Feb -> 31 Mar.
export function addCycle(anchor, cycle, times = 1) {
  if (cycle === 'weekly') return addDays(anchor, 7 * times);
  const [y, m, d] = anchor.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + MONTHS[cycle] * times, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}
export function rollForward(anchor, cycle, today) {
  let n = 0;
  while (addCycle(anchor, cycle, n) < today) n++;
  return addCycle(anchor, cycle, n);
}

const PER_MONTH = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };
export function monthlyTotals(subs) {
  const sums = {};
  for (const s of subs) {
    if (s.status !== 'active' || !s.amount || !s.cycle) continue;
    sums[s.currency] = (sums[s.currency] ?? 0) + s.amount * PER_MONTH[s.cycle];
  }
  return Object.entries(sums).map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => (b.currency === 'IDR') - (a.currency === 'IDR') || b.amount - a.amount);
}

/* ---------- Pembayaran ---------- */
// Pembayaran yang ditandai sendiri masuk riwayat dan memajukan tanggal ke periode berikutnya.
export function applyPayments(sub, payments, today) {
  const own = payments.filter((p) => p.subId === sub.id);
  if (!own.length) return sub;
  // Kuitansi email untuk pembayaran yang sama cukup tercatat sekali.
  const extra = own.filter((p) => !sub.history.some((h) => h.amount === p.amount && h.currency === p.currency && Math.abs(daysBetween(h.date, p.date)) <= 7));
  const history = [...sub.history, ...extra.map((p) => ({ date: p.date, amount: p.amount, currency: p.currency, paymentId: p.id }))].sort((a, b) => b.date.localeCompare(a.date));
  const out = { ...sub, history };
  const due = own.map((p) => p.due).filter(Boolean).sort().at(-1);
  if (sub.status === 'cancelled' || !due || !sub.nextDate || sub.nextDate > due) return out;
  if (!sub.cycle) return { ...out, nextDate: null };
  let n = 1;
  while (addCycle(sub.nextDate, sub.cycle, n) <= due) n++;
  out.nextDate = addCycle(sub.nextDate, sub.cycle, n);
  out.estimated = true;
  if (sub.status === 'inactive' && out.nextDate >= today) out.status = 'active';
  return out;
}

// Cicilan: hitung yang sudah dibayar; setelah lunas tidak ada tagihan berikutnya.
export function applyInstallments(sub, payments) {
  if (!sub.installments) return sub;
  const paid = Math.min(sub.installments, (sub.paidCount ?? 0) + new Set(payments.filter((p) => p.subId === sub.id).map((p) => p.due ?? p.id)).size);
  const out = { ...sub, paid, left: sub.installments - paid };
  return out.left ? out : { ...out, done: true, status: 'cancelled', nextDate: null, estimated: false };
}
// Paling banyak berapa kali lagi langganan ini akan ditagih.
export const timesLeft = (s, most) => Math.min(most, s.left ?? most);

// Saldo yang perlu disiapkan di tiap metode bayar sampai tanggal tertentu.
export function needByMethod(subs, today, until) {
  const groups = new Map();
  for (const s of subs) {
    if (!s.method || !s.amount || !s.nextDate || !['active', 'trial'].includes(s.status)) continue;
    if (s.nextDate < today && s.auto !== false) continue;
    let times = 0;
    while (times < timesLeft(s, 60) && (times ? addCycle(s.nextDate, s.cycle, times) : s.nextDate) <= until) {
      times++;
      if (!s.cycle) break;
    }
    if (!times) continue;
    const key = s.method.toLowerCase();
    if (!groups.has(key)) groups.set(key, { method: s.method, count: 0, sums: {} });
    const g = groups.get(key);
    g.count += times;
    g.sums[s.currency] = (g.sums[s.currency] ?? 0) + s.amount * times;
  }
  return [...groups.values()].map((g) => ({
    ...g, sums: Object.entries(g.sums).map(([currency, amount]) => ({ currency, amount })).sort((a, b) => (b.currency === 'IDR') - (a.currency === 'IDR')),
  })).sort((a, b) => a.method.localeCompare(b.method));
}
