import { addCycle, applyInstallments, applyPayments, daysBetween, rollForward } from '../public/core.js';
import { cycleFromDays } from './parser.js';

// Toleransi keterlambatan sebelum langganan dianggap tidak aktif.
const GRACE = { weekly: 4, monthly: 10, quarterly: 15, yearly: 30 };
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

// Invoice dan kuitansi untuk pembayaran yang sama datang berdekatan.
function dedupe(charges) {
  const out = [];
  for (const c of charges) {
    const twin = out.findLast((o) => o.amount === c.amount && o.currency === c.currency && daysBetween(o.date, c.date) <= 5);
    if (twin && c.cycle !== 'weekly') {
      twin.nextDate ??= c.nextDate;
      twin.cycle ??= c.cycle;
    } else out.push({ ...c });
  }
  return out;
}
function cycleFromHistory(charges) {
  if (charges.length < 2) return null;
  const gaps = charges.slice(1).map((c, i) => cycleFromDays(daysBetween(charges[i].date, c.date)));
  const last = gaps.at(-1);
  return last && gaps.filter((g) => g === last).length * 2 > gaps.length ? last : null;
}

function fromEvents(id, events, today) {
  events.sort(byDate);
  const charges = dedupe(events.filter((e) => e.kind === 'charge'));
  const pattern = cycleFromHistory(charges);
  if (!events.some((e) => e.recurring) && !pattern) return null;

  const latest = events.at(-1);
  const priced = events.findLast((e) => e.amount);
  const charge = charges.at(-1);
  const cycle = charges.findLast((c) => c.cycle)?.cycle ?? pattern ?? events.findLast((e) => e.cycle)?.cycle ?? null;
  const sub = {
    id, name: latest.serviceName, category: latest.category, accountId: latest.accountId, account: latest.account,
    amount: priced?.amount ?? null, currency: priced?.currency ?? 'IDR', cycle,
    nextDate: null, dateKind: 'renew', estimated: false, status: 'active', manual: false,
    lastCharge: charge?.date ?? null,
    history: charges.map(({ date, amount, currency, subject }) => ({ date, amount, currency, subject })).reverse(),
    source: { subject: latest.subject, sender: latest.sender, date: latest.date },
  };

  if (latest.kind === 'cancel') {
    const stated = latest.nextDate ?? charge?.nextDate;
    return { ...sub, status: 'cancelled', dateKind: 'end', nextDate: stated ?? latest.date };
  }
  if (latest.kind === 'trial') {
    return { ...sub, status: latest.nextDate < today ? 'inactive' : 'trial', dateKind: 'end', nextDate: latest.nextDate };
  }
  if (latest.nextDate) Object.assign(sub, { nextDate: latest.nextDate, dateKind: latest.dateKind });
  else if (charge?.nextDate && charge.nextDate >= latest.date) Object.assign(sub, { nextDate: charge.nextDate, dateKind: charge.dateKind });
  else if (cycle) Object.assign(sub, { nextDate: addCycle((charge ?? latest).date, cycle), estimated: true });

  const late = sub.nextDate ? daysBetween(sub.nextDate, today) > (GRACE[cycle] ?? 10) : daysBetween(latest.date, today) > 60;
  if (late) sub.status = 'inactive';
  return sub;
}

// Tagihan baru setelah koreksi membuat tanggal dan status koreksi tidak berlaku lagi.
export const isStale = (sub, o) => Boolean(o && sub.lastCharge && sub.lastCharge > o.updatedAt);

const EDITABLE = ['name', 'amount', 'currency', 'cycle'];
export const PAY_FIELDS = ['method', 'auto', 'payNumber', 'payUrl'];
function applyOverride(sub, o, today) {
  // Tagihan dengan jatuh tempo umumnya dibayar sendiri, kecuali pengguna mengatur lain.
  const out = { ...sub, auto: sub.dateKind === 'due' ? false : null };
  if (!o) return out;
  for (const k of PAY_FIELDS) if (o[k] !== undefined) out[k] = o[k];
  if ([...EDITABLE, 'nextDate', 'status'].some((k) => o[k] !== undefined)) out.edited = true;
  if (o.auto === false && out.status === 'inactive' && out.dateKind !== 'end') out.status = 'active';
  for (const k of EDITABLE) if (o[k] !== undefined) out[k] = o[k];
  if (isStale(sub, o)) return out;
  if (o.nextDate !== undefined) {
    const past = out.auto !== false && o.nextDate && o.nextDate < today && out.cycle && (o.status ?? sub.status) === 'active';
    out.nextDate = past ? rollForward(o.nextDate, out.cycle, today) : o.nextDate;
    out.estimated = Boolean(past);
  }
  if (o.status) {
    out.status = o.status;
    if (o.status === 'cancelled') out.dateKind = 'end';
  }
  return out;
}

const groupEvents = (events) => Map.groupBy(events, (e) => `${e.accountId}:${e.serviceKey}`);

// Sebagian struk Apple hanya memuat nama paket ("30 GB") tanpa aplikasinya. Sambungkan ke
// "Aplikasi: 30 GB" bila nominalnya sama dan tagihannya jatuh pada tanggal perpanjangan.
function linkPlans(events) {
  const groups = [...groupEvents(events).values()];
  const near = (a, b) => Boolean(a && b) && Math.abs(daysBetween(a, b)) <= 5;
  const follows = (a, b) => a.amount === b.amount && a.currency === b.currency && (near(a.nextDate, b.date) || near(b.nextDate, a.date));
  return groups.flatMap((bare) => {
    const owners = groups.filter((g) => g !== bare && g[0].accountId === bare[0].accountId && g[0].category === bare[0].category
      && g[0].serviceName.endsWith(`: ${bare[0].serviceName}`) && bare.some((a) => g.some((b) => follows(a, b))));
    if (owners.length !== 1) return bare;
    const { serviceKey, serviceName } = owners[0][0];
    return bare.map((e) => ({ ...e, serviceKey, serviceName }));
  });
}

export function buildSubscriptions({ events, overrides = {}, manual = [], payments = [], today }) {
  const groups = groupEvents(linkPlans(events));
  const found = [...groups].map(([id, list]) => fromEvents(id, [...list], today)).filter(Boolean)
    .filter((s) => !overrides[s.id]?.hidden)
    .map((s) => applyOverride(s, overrides[s.id], today));
  const own = manual.map((m) => {
    const past = m.auto !== false && !m.installments && m.status === 'active' && m.cycle && m.nextDate && m.nextDate < today;
    return {
      category: 'Lainnya', accountId: null, account: null, history: [], source: null, lastCharge: null, ...m,
      manual: true, ...(m.installments && { category: 'Paylater & cicilan', auto: false }), dateKind: m.status === 'cancelled' ? 'end' : 'renew', estimated: Boolean(past),
      nextDate: past ? rollForward(m.nextDate, m.cycle, today) : m.nextDate,
    };
  });
  return [...found, ...own].map((s) => applyInstallments(applyPayments(s, payments, today), payments));
}
