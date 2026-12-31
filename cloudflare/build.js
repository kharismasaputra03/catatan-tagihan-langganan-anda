// Menyusun folder dist untuk Cloudflare Pages: tampilan dari public/ + pintu depan.
import { cpSync, rmSync } from 'node:fs';
const at = (p) => new URL(p, import.meta.url);
rmSync(at('../dist'), { recursive: true, force: true });
cpSync(at('../public'), at('../dist'), { recursive: true });
cpSync(at('pages.js'), at('../dist/_worker.js'));
