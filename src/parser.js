import { SERVICES, PROCESSORS, STORES, ONE_OFF, onDomain, findService } from './catalog.js';
import { daysBetween } from '../public/core.js';

// Naikkan bila aturan berubah: email lama akan dibaca ulang pada pemindaian berikutnya.
export const PARSER_VERSION = 3;

/* ---------- Nominal ---------- */
const CURRENCY = { rp: 'IDR', 'rp.': 'IDR', idr: 'IDR', $: 'USD', us$: 'USD', usd: 'USD', '€': 'EUR', eur: 'EUR', '£': 'GBP', gbp: 'GBP', s$: 'SGD', sgd: 'SGD', rm: 'MYR', myr: 'MYR', a$: 'AUD', aud: 'AUD', '¥': 'JPY', jpy: 'JPY' };
const SYMBOL = String.raw`US\$|S\$|A\$|\$|€|£|¥|Rp\.?|IDR|USD|EUR|GBP|SGD|MYR|RM|AUD|JPY`;
const NUMBER = String.raw`\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?![\d])`;
const MONEY = new RegExp(String.raw`(?<![A-Za-z])(${SYMBOL})\s*(${NUMBER})|(?<![\d.,])(${NUMBER})\s*(€|£|(?:IDR|USD|EUR|GBP|SGD|MYR|AUD|JPY)\b)`, 'gi');

function toNumber(s) {
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last < 0) return Number(s);
  const decimals = s.length - last - 1;
  const digits = s.replace(/[.,]/g, '');
  return decimals === 3 ? Number(digits) : Number(digits) / 10 ** decimals;
}

export function parseMoney(text) {
  return [...text.matchAll(MONEY)].map((m) => ({
    amount: toNumber(m[2] ?? m[3]),
    currency: CURRENCY[(m[1] ?? m[4]).toLowerCase()],
    index: m.index,
  }));
}

/* ---------- Tanggal ---------- */
const MONTHS = [/^jan/, /^(feb|peb)/, /^mar/, /^apr/, /^(may|mei)/, /^jun/, /^jul/, /^(aug|agu|ags)/, /^sep/, /^(oct|okt)/, /^nov/, /^(dec|des)/];
const MONTH = String.raw`(?:jan(?:uar[iy])?|[fp]eb(?:ruar[iy])?|mar(?:et|ch)?|apr(?:il)?|may|mei|jun[ei]?|jul[iy]?|aug(?:ust)?|agu(?:stus)?|ags|sept?(?:ember)?|o[ck]t(?:ober)?|nov(?:ember)?|de[cs](?:ember)?)`;
const DATE = new RegExp([
  String.raw`\b(?<y1>20\d\d)-(?<m1>\d\d)-(?<d1>\d\d)`,
  String.raw`\b(?<d2>\d{1,2})(?:st|nd|rd|th)?[\s-]+(?:of\s+)?(?<m2>${MONTH})\b\.?,?(?:[\s-]+(?<y2>20\d\d))?`,
  String.raw`\b(?<m3>${MONTH})\b\.?\s+(?<d3>\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(?<y3>20\d\d))?`,
  String.raw`\b(?<a4>\d{1,2})[/.](?<b4>\d{1,2})[/.](?<y4>20\d\d)\b`,
].join('|'), 'gi');

const monthOf = (s) => (/^\d+$/.test(s) ? Number(s) : MONTHS.findIndex((r) => r.test(s.toLowerCase())) + 1);
function iso(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}

function allDates(text, ref) {
  const out = [];
  for (const { groups: g, index, 0: raw } of text.matchAll(DATE)) {
    let y = g.y1 ?? g.y2 ?? g.y3 ?? g.y4;
    let m = monthOf(g.m1 ?? g.m2 ?? g.m3 ?? g.b4);
    let d = Number(g.d1 ?? g.d2 ?? g.d3 ?? g.a4);
    if (g.y4 && m > 12) [m, d] = [d, m]; // 01/25/2027 pasti bulan/hari
    let date;
    if (y) date = iso(Number(y), m, d);
    else {
      // Tanpa tahun: pilih kemunculan berikutnya setelah tanggal email.
      const base = Number(ref.slice(0, 4));
      date = iso(base, m, d);
      if (date && date < ref) date = iso(base + 1, m, d);
    }
    if (date) out.push({ date, index, end: index + raw.length });
  }
  return out;
}
export const findDate = (text, ref) => allDates(text, ref)[0]?.date ?? null;

const NEXT = /next (?:billing|payment|charge|invoice|renewal)|renew(?:s|al)?\b|will be charged|(?:tagihan|pembayaran|penagihan) (?:berikutnya|selanjutnya)|(?:di)?perpanjang|perpanjangan/gi;
const DUE = /jatuh tempo|due (?:date|on|by)|payment due|batas (?:akhir )?(?:pembayaran|bayar)/gi;
const END = /(?:trial|access|subscription|membership|plan|service)[^.\n]{0,40}(?:ends?|until|expires?)|valid (?:until|thru)|expir(?:es|ation|y)|access until|berlaku (?:hingga|sampai|s\/d)|berakhir|aktif (?:hingga|sampai)|masa aktif/gi;

function dateAfter(regex, text, ref) {
  for (const m of text.matchAll(regex)) {
    const from = m.index + m[0].length;
    // Label tanpa tanggal di dekatnya sering hanya teks penjelasan.
    const hit = allDates(text.slice(from, from + 90), ref).find((d) => d.date >= ref);
    if (hit) return hit.date;
  }
  return null;
}
function periodEnd(text, ref) {
  const dates = allDates(text, ref);
  for (let i = 1; i < dates.length; i++) {
    const [a, b] = [dates[i - 1], dates[i]];
    const joined = /^\s*(?:-|–|—|to|until|hingga|sampai|s\/d)\s*$/i.test(text.slice(a.end, b.index));
    if (joined && b.date > ref && daysBetween(a.date, b.date) <= 1100) return b.date;
  }
  return null;
}

/* ---------- Siklus ---------- */
function findCycle(text) {
  if (/\b(?:annual(?:ly)?|yearly|per year|1 year|tahunan|per tahun|setahun|1 tahun)\b|\/\s*(?:year|yr|tahun)\b/i.test(text)) return 'yearly';
  if (/\b(?:quarterly|every 3 months|3 bulan|per tiga bulan)\b/i.test(text)) return 'quarterly';
  if (/\b(?:monthly|per month|1 month|bulanan|per bulan|sebulan|1 bulan)\b|\/\s*(?:month|mo|bulan)\b/i.test(text)) return 'monthly';
  if (/\b(?:weekly|per week|mingguan|per minggu)\b|\/\s*(?:week|minggu)\b/i.test(text)) return 'weekly';
  return null;
}
export function cycleFromDays(days) {
  if (days >= 6 && days <= 8) return 'weekly';
  if (days >= 26 && days <= 35) return 'monthly';
  if (days >= 85 && days <= 97) return 'quarterly';
  if (days >= 350 && days <= 380) return 'yearly';
  return null;
}

/* ---------- Total ---------- */
const TOTALS = [
  /amount paid|grand total|total (?:paid|charged|due|amount|pembayaran|tagihan|bayar|dibayar)|(?:jumlah|nominal) (?:yang )?(?:di)?bayar|jumlah tagihan|amount due|you paid|charged/i,
  /\btotal\b/i,
  /jumlah|amount|harga|price|biaya|tagihan/i,
];
const NOT_TOTAL = /sub-?\s?total|\btax\b|\bvat\b|\bppn\b|\bpajak\b|diskon|discount|credit|saldo|hemat|\bsave\b/i;

function findTotal(lines) {
  for (const label of TOTALS) {
    for (let i = 0; i < lines.length; i++) {
      if (!label.test(lines[i]) || NOT_TOTAL.test(lines[i])) continue;
      for (const l of lines.slice(i, i + 3)) {
        if (l !== lines[i] && NOT_TOTAL.test(l)) break;
        const found = parseMoney(l).filter((m) => m.amount > 0);
        if (found.length) return found.at(-1);
      }
    }
  }
  return lines.filter((l) => !NOT_TOTAL.test(l)).flatMap(parseMoney).filter((m) => m.amount > 0)[0] ?? null;
}

/* ---------- Penyaringan ---------- */
const BILLING = /invoice|receipt|tagihan|faktur|kwitansi|kuitansi|struk|pembayaran|payment|billing|\bbill\b|renew|perpanjang|langganan|berlangganan|subscription|membership|keanggotaan|trial|uji coba|percobaan|jatuh tempo|expir|berakhir|masa aktif|paid|charged/i;
const PROMO = /diskon|promo|\d+\s?% off|\d+\s?%|cashback|\bsale\b|hemat|penawaran|special offer/i;
const DOCUMENT = /invoice|receipt|faktur|kwitansi|kuitansi|struk/i;
const IGNORE = /refund|pengembalian dana|gagal|failed|declined|unsuccessful|ditolak|couldn.t process|update your payment|perbarui (?:metode )?pembayaran/i;
const CANCEL = /(?:subscription|membership|plan|langganan|keanggotaan)[^.\n]{0,40}(?:cancell?ed|cancellation|has ended|has expired|dibatalkan|telah berakhir|dihentikan)|(?:cancell?ed|cancellation|pembatalan|dibatalkan)[^.\n]{0,40}(?:subscription|membership|plan|langganan|keanggotaan)/i;
const TRIAL = /\btrial\b|uji coba|masa percobaan/i;
const RECURRING = /subscription|berlangganan|langganan|auto-?renew|renews|perpanjang(?:an)? otomatis|membership|keanggotaan|billing period|periode (?:tagihan|langganan)|per bulan|per month|\/(?:mo|month|bulan)\b/i;
const FOOTER = /unsubscribe|email preferences|(?:berhenti|batal|henti\w*) (?:ber)?langganan|newsletter|preferensi email/i;

export const isCandidate = ({ from, subject }) => BILLING.test(subject || '') || (onDomain(from?.address, STORES) && /order|pesanan/i.test(subject || ''));

/* ---------- Nama layanan ---------- */
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function cleanName(s) {
  return s.replace(/["']/g, '').replace(/\s+(?:via|through) .+$/i, '')
    .replace(/,?\s+(?:inc|llc|ltd|limited|pbc|gmbh|corp|co|pte|pty|ab|b\.?v)\b\.?.*$/i, '').replace(/^pt\.?\s+/i, '')
    .replace(/\b(?:billing|payments?|invoices?|receipts?|support|no-?reply|team|tagihan)\b/gi, '').replace(/\s+/g, ' ').trim();
}
function identify({ from, subject }) {
  const { address = '', name = '' } = from ?? {};
  const known = findService(address);
  if (known) return { key: known.key, name: known.name, category: known.category, known: true };
  if (onDomain(address, PROCESSORS)) {
    const fromSubject = subject.match(/(?:from|dari|to|kepada)\s+(.+?)(?:\s+(?:#|is|was|for|untuk)\b.*|\s+#.*|[.!]?)$/i)?.[1];
    const label = cleanName(/stripe|paddle|paypal|xendit|midtrans/i.test(name) || !name ? fromSubject ?? '' : name);
    if (!label) return null;
    const match = SERVICES.find((s) => slug(label) === s.key || slug(label) === slug(s.name));
    return match ? { key: match.key, name: match.name, category: match.category, known: true } : { key: slug(label), name: label, category: 'Lainnya' };
  }
  // Nama layanan terkenal dari domain yang bukan miliknya: kemungkinan penipuan.
  const claimed = ` ${slug(name).replaceAll('-', ' ')} `;
  if (SERVICES.some((s) => claimed.includes(` ${s.key} `) || claimed.includes(` ${slug(s.name).replaceAll('-', ' ')} `))) return null;
  const label = cleanName(name) || address.split('@').pop().split('.').slice(-2, -1)[0];
  return label ? { key: slug(label), name: label, category: 'Lainnya' } : null;
}

/* ---------- Toko aplikasi ---------- */
const ITEM_NOISE = /^(?:receipt|invoice|faktur|kuitansi|tanda terima|date|tanggal|order|pesanan|document|dokumen|apple services|app store|google play|item|price|harga|billed|ditagih|report a problem|laporkan|auto-renew|\W*$)|@/i;
// Email konfirmasi Apple berupa pasangan label dan nilai, sebaris atau di baris berikutnya.
const APP_LABEL = 'app|aplikasi|nama (?:app|aplikasi)';
const PLAN_LABEL = 'subscription|langganan|nama langganan';
const LABEL = new RegExp(String.raw`^(?:${APP_LABEL}|${PLAN_LABEL}|content provider|penyedia konten|offer|penawaran|(?:free )?trial|(?:masa )?percobaan(?: gratis)?|(?:date of purchase|purchase date|tanggal pembelian)|(?:renewal price|harga (?:pembaruan|perpanjangan))|(?:payment method|metode pembayaran))\s*(?::|$)`, 'i');
const PRICE_NOTICE = /price (?:increase|change)|(?:kenaikan|perubahan) harga/i;
// Nama paket yang tidak menjelaskan aplikasinya.
const GENERIC = /^(?:\d+ ?[GT]B|individu(?:al)?|family|keluarga|student|pelajar|premium|pro|plus|basic|dasar|standard?|standar|(?:(?:monthly|annual|yearly|weekly) )?(?:subscription|plan|premium)|(?:langganan|paket|premium) (?:bulanan|tahunan|mingguan))$/i;

function labelled(lines, label) {
  const row = new RegExp(String.raw`^(?:${label})\s*(?::\s*(.*))?$`, 'i');
  for (const [i, line] of lines.entries()) {
    const m = line.match(row);
    if (!m) continue;
    const value = m[1] || lines[i + 1];
    if (value && !LABEL.test(value)) return value;
  }
  return null;
}
const stripCycle = (s) => s.replace(/\s*\((?:monthly|annual|yearly|weekly|bulanan|tahunan|mingguan|1 (?:month|year|bulan|tahun))\)\s*/i, ' ').trim();
const fullName = (app, plan) => (app && GENERIC.test(plan) && stripCycle(app) !== plan ? `${app}: ${plan}` : plan);

function storeItems(lines, mail) {
  const items = [];
  const app = labelled(lines, APP_LABEL);
  const plan = labelled(lines, PLAN_LABEL) ?? app;
  let start = 0;
  lines.forEach((line, i) => {
    NEXT.lastIndex = 0;
    if (!NEXT.test(line)) return;
    const nextDate = findDate(line, mail.date) ?? findDate(lines[i + 1] ?? '', mail.date);
    if (!nextDate || nextDate < mail.date) return;
    const block = lines.slice(Math.max(start, i - 6), i);
    const titles = block.filter((l) => !ITEM_NOISE.test(l) && !LABEL.test(l) && !NOT_TOTAL.test(l) && !/\btotal\b/i.test(l) && l.replace(MONEY, '').trim().length > 1 && !allDates(l, mail.date).length);
    const title = plan ?? titles.at(-1)?.replace(MONEY, '').trim();
    const inBlock = block.filter((l) => !NOT_TOTAL.test(l) && !/\btotal\b/i.test(l)).flatMap(parseMoney).at(-1);
    let money = parseMoney(line)[0];
    let end = i;
    for (let j = i + 1; !money && !inBlock && j <= i + 3 && j < lines.length; j++) {
      if (NOT_TOTAL.test(lines[j])) break;
      money = parseMoney(lines[j])[0];
      end = j;
    }
    money ??= inBlock;
    start = end + 1;
    if (!title || !money) return;
    const cycle = findCycle(title) ?? findCycle(block.join('\n')) ?? cycleFromDays(daysBetween(mail.date, nextDate));
    // Nama aplikasi harus tepat di atas nama paket; baris lain bisa berupa alamat penagihan.
    const above = block[block.lastIndexOf(titles.at(-1)) - 1];
    const owner = plan ? app : titles.includes(above) ? above.replace(MONEY, '').trim() : null;
    const name = fullName(owner, stripCycle(title)).slice(0, 80);
    items.push({ name, amount: money.amount, currency: money.currency, cycle, nextDate });
  });
  return items;
}

/* ---------- Utama ---------- */
export function parseEmail(mail) {
  const subject = mail.subject || '';
  const address = mail.from?.address || '';
  if (!isCandidate(mail) || IGNORE.test(subject)) return [];
  if (PROMO.test(subject) && !DOCUMENT.test(subject)) return [];
  if (onDomain(address, ONE_OFF)) return [];

  const lines = (mail.text || '').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u200b-\u200f\u034f\ufeff]/g, '')
    .split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !FOOTER.test(l));
  const text = lines.join('\n');
  const base = { messageId: mail.id, subject, sender: address, date: mail.date };

  if (onDomain(address, STORES)) {
    const store = onDomain(address, ['apple.com']) ? 'App Store' : 'Google Play';
    const kind = CANCEL.test(subject) || PRICE_NOTICE.test(subject) ? null : 'charge';
    return kind ? storeItems(lines, mail).map(({ name, ...item }) => ({
      ...base, ...item, kind, serviceKey: slug(name), serviceName: name, category: store, recurring: true, dateKind: 'renew',
    })) : [];
  }

  const service = identify({ from: mail.from, subject });
  if (!service) return [];
  const common = { ...base, serviceKey: service.key, serviceName: service.name, category: service.category };
  const total = findTotal(lines);
  const money = { amount: total?.amount ?? null, currency: total?.currency ?? null };
  const renew = dateAfter(NEXT, text, mail.date);
  const end = dateAfter(END, text, mail.date);
  const due = dateAfter(DUE, text, mail.date);
  const recurring = Boolean(service.known) || RECURRING.test(subject + '\n' + text);

  if (CANCEL.test(subject)) return [{ ...common, ...money, kind: 'cancel', cycle: null, nextDate: end ?? renew, dateKind: 'end', recurring: true }];
  if (TRIAL.test(subject)) {
    const nextDate = end ?? renew;
    return nextDate ? [{ ...common, ...money, kind: 'trial', cycle: findCycle(text), nextDate, dateKind: 'end', recurring: true }] : [];
  }
  if (!total) return [];
  const paid = /amount paid|you paid|\bpaid\b|lunas|berhasil|receipt|kuitansi|kwitansi|successful/i.test(subject + '\n' + text);
  if (due && !paid) return [{ ...common, ...money, kind: 'bill', cycle: findCycle(text), nextDate: due, dateKind: 'due', recurring }];
  const nextDate = renew ?? periodEnd(text, mail.date) ?? end;
  // Jarak tanggal lebih bisa dipercaya daripada kata "tahunan" di teks penawaran.
  const cycle = (nextDate && cycleFromDays(daysBetween(mail.date, nextDate))) || findCycle(text);
  return [{ ...common, ...money, kind: 'charge', cycle, nextDate, dateKind: renew || !end ? 'renew' : 'end', recurring }];
}
