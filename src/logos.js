import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SERVICES, PROCESSORS, STORES, findService, onDomain } from './catalog.js';

const DAY = 86400000;
export const MAX_BYTES = 200_000;
export const DOMAIN = /^(?=.{4,100}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// Domain merek dari alamat pengirim: billing@mail.contoh.co.id -> contoh.co.id
export function logoDomain({ sender, name }) {
  if (!sender) return SERVICES.find((s) => s.name.toLowerCase() === (name || '').trim().toLowerCase())?.domains[0] ?? null;
  const known = findService(sender);
  if (known) return known.domains[0];
  if (onDomain(sender, [...PROCESSORS, ...STORES])) return null; // logo perantara akan menyesatkan
  const parts = sender.toLowerCase().split('@').pop().split('.');
  const domain = parts.slice(/^(?:co|com|net|or|ac|go|web|my)$/.test(parts.at(-2)) && parts.at(-1).length === 2 ? -3 : -2).join('.');
  return DOMAIN.test(domain) ? domain : null;
}

export function imageType(b) {
  const hex = b.subarray(0, 4).toString('hex');
  if (hex === '89504e47') return 'image/png';
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex === '47494638') return 'image/gif';
  if (hex === '00000100') return 'image/x-icon';
  if (hex === '52494646' && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

// Mengambil logo dari layanan ikon Google lalu menyimpannya 30 hari.
// Yang dikirim hanya nama domain layanan, tanpa email atau nominal.
export function createLogos({ dir, fetch = globalThis.fetch }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const missing = new Map(); // domain -> waktu gagal, supaya tidak dicoba terus
  const pending = new Map();

  async function load(domain) {
    const file = join(dir, domain);
    try {
      if (Date.now() - statSync(file).mtimeMs < 30 * DAY) return readFileSync(file);
    } catch { /* belum tersimpan */ }
    if (Date.now() - (missing.get(domain) ?? 0) < DAY / 24) return null;
    try {
      const res = await fetch(`https://www.google.com/s2/favicons?domain=${domain}&sz=128`, { signal: AbortSignal.timeout(8000) });
      const body = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
      if (body && body.length <= MAX_BYTES && imageType(body)) {
        writeFileSync(file, body, { mode: 0o600 });
        return body;
      }
    } catch { /* tanpa internet: tampilkan huruf awal */ }
    missing.set(domain, Date.now());
    return null;
  }

  return {
    async get(domain) {
      if (!DOMAIN.test(domain)) return null;
      if (!pending.has(domain)) pending.set(domain, load(domain).finally(() => pending.delete(domain)));
      const body = await pending.get(domain);
      return body && { type: imageType(body), body };
    },
  };
}
