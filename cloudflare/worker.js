import { DurableObject } from 'cloudflare:workers';
import { createMailbox } from '../src/mailbox.js';
import { openApp, wib } from './app.js';

// Satu objek menyimpan data dan menjalankan pemindaian. Kunci enkripsi dikirim Pages di
// tiap permintaan dan hanya dipegang di memori, tidak pernah ditulis ke penyimpanan ini.
export class NotaMesin extends DurableObject {
  async fetch(request) {
    const key = request.headers.get('x-nota-key');
    this.app ??= openApp({
      storage: this.ctx.storage, kv: this.env.NOTA, key,
      mailbox: createMailbox(this.env.IMAP_TEST ? JSON.parse(this.env.IMAP_TEST) : undefined, { toDate: wib }),
    }).catch((error) => { this.app = null; throw error; });
    return (await this.app)(request);
  }
}

// Mesin hanya bisa dijangkau lewat Pages.
export default { fetch: () => new Response('Tidak ditemukan', { status: 404 }) };
