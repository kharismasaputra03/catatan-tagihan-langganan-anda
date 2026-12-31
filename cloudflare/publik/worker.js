import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { openDirectory, SCHEMA } from './direktori.js';
import { directoryHandler, gateway, userHandler } from './layanan.js';

export class NotaDirektori extends DurableObject {
  async fetch(request) {
    this.app ??= (async () => {
      this.ctx.storage.sql.exec(SCHEMA);
      return directoryHandler(await openDirectory({
        sql: (q, ...v) => this.ctx.storage.sql.exec(q, ...v).toArray(),
        key: this.env.NOTA_KEY, masterCode: this.env.MASTER_CODE,
        erase: (uid) => this.env.PENGGUNA.get(this.env.PENGGUNA.idFromName(uid)).erase(),
      }));
    })().catch((error) => { this.app = null; throw error; });
    return (await this.app)(request);
  }
}

// Satu objek per orang: penyimpanan dan kunci enkripsinya sendiri.
export class NotaPengguna extends DurableObject {
  async fetch(request) {
    const uid = request.headers.get('x-nota-uid');
    this.app ??= userHandler({ storage: this.ctx.storage, key: this.env.NOTA_KEY, uid }).catch((error) => { this.app = null; throw error; });
    return (await this.app)(request);
  }
  async erase() {
    await this.ctx.storage.deleteAll();
    this.app = null;
  }
}

// Hanya dipanggil oleh Pages lewat service binding.
export default class extends WorkerEntrypoint {
  fetch(request) {
    const { DIREKTORI, PENGGUNA } = this.env;
    return gateway(request, { directory: DIREKTORI.get(DIREKTORI.idFromName('utama')), user: (uid) => PENGGUNA.get(PENGGUNA.idFromName(uid)) });
  }
}
