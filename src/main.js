import { homedir } from 'node:os';
import { join } from 'node:path';
import { openStore } from './store.js';
import { createMailbox } from './mailbox.js';
import { createLogos } from './logos.js';
import { createApp } from './server.js';

const port = Number(process.env.PORT) || 4321;
const dir = process.env.NOTA_DATA || join(homedir(), '.nota');
const store = openStore(dir);
const server = createApp({ store, mailbox: createMailbox(), logos: createLogos({ dir: join(dir, 'logo') }) });
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} sedang dipakai. Coba: PORT=${port + 1} npm start` : e.message);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => console.log(`Cek Tagihanmu siap di http://localhost:${port}`));
