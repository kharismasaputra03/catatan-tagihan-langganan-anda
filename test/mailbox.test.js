import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlToLines } from '../src/mailbox.js';
import { parseEmail } from '../src/parser.js';

test('HTML bertabel terbaca oleh pengenal tagihan', () => {
  const text = htmlToLines('<head><style>.a{width:100px}</style></head><table><tr><td>Total</td><td><b>Rp</b>&nbsp;54.990</td></tr></table><p>Tagihan berikutnya: 9&#32;Januari 2027</p>');
  const [e] = parseEmail({ id: '1', from: { name: 'Spotify', address: 'no-reply@spotify.com' }, subject: 'Kuitansi Premium', date: '2026-12-09', text });
  assert.deepEqual([e.amount, e.nextDate], [54990, '2027-01-09']);
});

test('memindai lewat protokol IMAP tanpa mengubah status email', async (t) => {
  const { default: hoodiecrow } = await import('hoodiecrow-imap');
  const { once } = await import('node:events');
  const { createMailbox } = await import('../src/mailbox.js');
  const message = (id, from, subject, type, body, extra = '') => ({
    raw: `Message-ID: <${id}@t>\r\nDate: Thu, 03 Dec 2026 05:00:00 +0000\r\nFrom: ${from}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: ${type}; charset=utf-8\r\n${extra}\r\n${body}`,
    internaldate: '03-Dec-2026 05:00:00 +0000', flags: [],
  });
  const server = hoodiecrow({
    users: { saya: { password: 'benar' } },
    storage: { INBOX: { messages: [
      message(1, 'Netflix <info@account.netflix.com>', 'Kuitansi Netflix', 'text/html', '<table><tr><td>Total</td><td>Rp 120.000</td></tr></table><p>Tagihan berikutnya 3 Januari 2027</p>'),
      message(2, 'Teman <teman@example.com>', 'Makan siang', 'text/plain', 'Rp 50.000 ya'),
      message(3, 'Spotify <no-reply@spotify.com>', '=?utf-8?B?S3VpdGFuc2kgUHJlbWl1bQ==?=', 'text/plain', Buffer.from('Terima kasih atas pembayaran Anda untuk Spotify Premium Individual bulan ini.\nTotal Rp 54.990\nPerpanjangan 9 Januari 2027\n').toString('base64'), 'Content-Transfer-Encoding: base64\r\n'),
    ] } },
  });
  server.listen(0);
  if (!server.server.listening) await once(server.server, 'listening');
  t.after(() => server.close());
  const local = { host: '127.0.0.1', port: server.server.address().port, secure: false };
  const box = createMailbox({ gmail: local, icloud: local });

  await assert.rejects(box.verify({ provider: 'gmail', email: 'saya', password: 'salah' }), /app password ditolak/);
  // iCloud: alamat lengkap ditolak, lalu dicoba dengan bagian sebelum "@".
  const account = { provider: 'icloud', email: 'saya@icloud.com', password: 'benar' };
  await box.verify(account);
  const first = await box.scan(account, { today: '2026-12-22' });
  assert.deepEqual(first.events.map((e) => [e.serviceName, e.amount, e.nextDate]).sort(), [['Netflix', 120000, '2027-01-03'], ['Spotify', 54990, '2027-01-09']]);
  assert.ok(server.getMailbox('INBOX').messages.every((m) => !m.flags.includes('\\Seen')));
  const second = await box.scan(account, { today: '2026-12-22', seen: first.seen });
  assert.equal(second.events.length, 0);

  // Pindai ulang memakai penanda hanya melihat email baru, dan hasilnya datang bertahap.
  const listed = [];
  const again = (cursors) => box.scan(account, { today: '2026-12-22', seen: first.seen, cursors, onProgress: (p) => listed.push(p) });
  assert.deepEqual((await again(first.cursors)).events, []);
  server.appendMessage(server.getMailbox('INBOX'), [], '20-Dec-2026 05:00:00 +0000', Buffer.from(message(4, 'Canva <billing@canva.com>', 'Invoice Canva', 'text/plain', 'Total Rp 95.000\r\nPerpanjangan 20 Januari 2027').raw));
  listed.length = 0;
  const batches = [];
  const third = await box.scan(account, { today: '2026-12-22', seen: first.seen, cursors: first.cursors, onProgress: (p) => listed.push(p), onBatch: (b) => { batches.push(...b.events); } });
  assert.deepEqual([batches.map((e) => e.serviceName), third.events.length, listed.at(-1).total], [['Canva'], 0, 1]);
  // Penanda dari kotak surat yang disusun ulang (UIDVALIDITY berbeda) tidak dipakai.
  const stale = { INBOX: { uidValidity: 'lain', uid: 999 } };
  assert.equal((await box.scan(account, { today: '2026-12-22', cursors: stale })).events.length, 3);
});
