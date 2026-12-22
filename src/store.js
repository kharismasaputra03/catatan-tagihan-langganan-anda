import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Seluruh data disimpan sebagai satu berkas AES-256-GCM: [iv 12][tag 16][isi].
export function openStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const keyFile = join(dir, 'kunci');
  const dataFile = join(dir, 'data.enc');
  if (!existsSync(keyFile)) {
    if (existsSync(dataFile)) throw new Error(`Berkas kunci hilang dari ${dir}. Kembalikan berkas "kunci", atau hapus data.enc untuk mulai dari awal.`);
    writeFileSync(keyFile, randomBytes(32), { mode: 0o600 });
  }
  const key = readFileSync(keyFile);

  const empty = { accounts: [], events: [], overrides: {}, manual: [], payments: [] };
  let data = empty;
  if (existsSync(dataFile)) {
    const raw = readFileSync(dataFile);
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    data = { ...empty, ...JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString()) };
  }

  return {
    data,
    save() {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
      // Tulis lalu ganti nama, supaya data lama selamat bila proses terhenti.
      writeFileSync(dataFile + '.tmp', Buffer.concat([iv, cipher.getAuthTag(), body]), { mode: 0o600 });
      renameSync(dataFile + '.tmp', dataFile);
    },
  };
}
