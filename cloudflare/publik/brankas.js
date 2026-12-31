import { b64, unb64 } from '../app.js';

// Kunci acak per pengguna untuk app password. Server hanya menyimpannya dalam keadaan terbungkus
// oleh kata sandi, kode pemulihan, atau token sesi, dan ketiganya tidak disimpan apa adanya.
const enc = new TextEncoder();
const aes = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);
export const newVault = () => crypto.getRandomValues(new Uint8Array(32));

export async function lock(key, bytes, context) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(context) }, await aes(key, 'encrypt'), bytes);
  return `${b64(iv)}.${b64(new Uint8Array(body))}`;
}
export async function unlock(key, text, context) {
  const [iv, body] = text.split('.').map(unb64);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(context) }, await aes(key, 'decrypt'), body));
}
// Kunci pembungkus dari rahasia yang sudah acak atau sudah diperlambat PBKDF2.
export async function wrapper(secret, purpose) {
  const key = await crypto.subtle.importKey('raw', typeof secret === 'string' ? enc.encode(secret) : secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`nota-brankas-${purpose}`)));
}
