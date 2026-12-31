import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bad, createApi } from './api.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Bad('Permintaan terlalu besar.', 413);
  }
  try { return Object(JSON.parse(raw || '{}')); } catch { throw new Bad('Permintaan tidak bisa dibaca.'); }
}

export function createApp({ store, ...parts }) {
  const api = createApi({ data: store.data, save: () => store.save(), ...parts });

  return http.createServer(async (req, res) => {
    const send = (status, body, type = 'application/json; charset=utf-8', cache = 'no-store') => {
      res.writeHead(status, {
        'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
      });
      res.end(body);
    };
    try {
      // Tolak situs lain yang mencoba menjangkau server lokal ini.
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1'].includes(host)) throw new Bad('Host ditolak.', 403);
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) throw new Bad('Asal permintaan ditolak.', 403);

      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && !/^application\/json/.test(req.headers['content-type'] || '')) throw new Bad('Permintaan harus JSON.', 415);
        const [name, id] = pathname.slice(5).split('/');
        if (req.method === 'GET' && name === 'logo') {
          const logo = await api.logo(id);
          return send(200, logo.body, logo.type, 'private, max-age=86400');
        }
        const body = req.method === 'GET' ? {} : await readJson(req);
        return send(200, JSON.stringify(await api.call(req.method, name, id, body)));
      }
      const file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
      if (!file.startsWith(PUBLIC)) throw new Bad('Alamat tidak ditemukan.', 404);
      const content = await readFile(file).catch(() => { throw new Bad('Alamat tidak ditemukan.', 404); });
      send(200, content, TYPES[extname(file)] ?? 'application/octet-stream');
    } catch (error) {
      if (!error.status) console.error(error);
      send(error.status ?? 500, JSON.stringify({ error: error.status ? error.message : 'Terjadi kesalahan di aplikasi. Lihat jendela terminal untuk rinciannya.' }));
    }
  });
}
