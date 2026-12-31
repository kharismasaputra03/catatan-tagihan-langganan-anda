import { SERVICES } from './catalog.js';
import { findDate, parseMoney } from './parser.js';
import { addCycle, daysBetween } from '../public/core.js';

// Penyedia paylater dan pinjaman, dikenali dari namanya di dalam pesan.
const PAYLATER = [
  ['SPayLater', /s\s?pay\s?later|shopee\s?pay\s?later/i], ['GoPay Later', /go\s?pay\s?later/i], ['TikTok PayLater', /tiktok[^\n]{0,20}pay\s?later/i],
  ['Traveloka PayLater', /traveloka[^\n]{0,20}pay\s?later/i], ['BCA Paylater', /\bbca\b[^\n]{0,20}pay\s?later|pay\s?later bca/i], ['DANA Cicil', /dana (?:cicil|pay\s?later)/i],
  ['Kredivo', /kredivo/i], ['Akulaku', /akulaku/i], ['Indodana', /indodana/i], ['Home Credit', /home credit/i], ['Atome', /\batome\b/i],
];
const DUE = /jatuh tempo|batas (?:akhir )?(?:pembayaran|bayar)|sebelum|paling lambat|due (?:date|on|by)|berikutnya|diperpanjang/gi;

function dueDate(text, today) {
  const near = (d) => d && Math.abs(daysBetween(today, d)) <= 400;
  for (const m of text.matchAll(DUE)) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 60);
    const date = findDate(after, today);
    if (near(date)) return date;
    // "jatuh tempo tgl 25" tanpa bulan: tanggal 25 berikutnya.
    const day = Number(after.match(/^[^\d]{0,20}(?:tgl|tanggal)\.?\s*(\d{1,2})(?!\d|\/|\.\d)/i)?.[1]);
    if (day >= 1 && day <= 31) {
      const first = `${today.slice(0, 8)}01`;
      for (let i = 0; i < 3; i++) {
        const month = addCycle(first, 'monthly', i);
        const last = daysBetween(month, addCycle(month, 'monthly'));
        const d = `${month.slice(0, 8)}${String(Math.min(day, last)).padStart(2, '0')}`;
        if (d >= today) return d;
      }
    }
  }
  const any = findDate(text, today);
  return near(any) ? any : null;
}

// SMS, WhatsApp, atau notifikasi tagihan -> isian formulir. Tidak ada yang disimpan di sini.
export function parseMessage(raw, today) {
  const text = String(raw ?? '').slice(0, 5000).replace(/[\u00a0\u202f]/g, ' ');
  const lender = PAYLATER.find(([, r]) => r.test(text))?.[0];
  const service = SERVICES.find((s) => new RegExp(String.raw`(?<![\w.])${s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\w)`, 'i').test(text));
  const sums = parseMoney(text).filter((m) => m.amount > 0);
  const total = sums.find((m) => /total[^\d\n]{0,30}$/i.test(text.slice(0, m.index))) ?? sums[0];
  const count = text.match(/(?:cicilan|angsuran|tenor)[^\d\n]{0,12}(\d{1,3})\s*(?:dari|\/|of)\s*(\d{1,3})/i);
  const [nth, of] = count ? [Number(count[1]), Number(count[2])] : [];
  const valid = of >= 1 && of <= 360 && nth >= 1 && nth <= of;
  return {
    paylater: Boolean(lender || valid),
    name: lender ?? service?.name ?? '',
    amount: total?.amount ?? null,
    currency: total?.currency ?? 'IDR',
    nextDate: dueDate(text, today),
    installments: valid ? of : null,
    paidCount: valid ? nth - 1 : 0,
  };
}
