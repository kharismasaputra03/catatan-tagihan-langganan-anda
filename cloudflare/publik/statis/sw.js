// Tampilan bisa dibuka saat internet terputus. Data (/api) tidak pernah disimpan di perangkat.
const CACHE = 'nota-tampilan-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k !== 'nota-titipan') await caches.delete(k);
  await self.clients.claim();
})()));

async function shared(request) {
  const form = await request.formData();
  const text = ['judul', 'teks', 'tautan'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v).join('\n').slice(0, 5000);
  await (await caches.open('nota-titipan')).put('/titipan', new Response(text));
  return Response.redirect('/?bagikan=1', 303);
}
async function show(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected) await cache.put(request, res.clone());
    return res;
  } catch (error) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    throw error;
  }
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.method === 'POST' && url.pathname === '/bagikan') e.respondWith(shared(e.request));
  else if (e.request.method === 'GET') e.respondWith(show(e.request));
});
