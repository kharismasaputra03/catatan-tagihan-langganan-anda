// Tampilan bisa dibuka saat internet terputus. Data (/api) tidak pernah disimpan di perangkat.
const CACHE = 'nota-tampilan-2';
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

// Pengingat. Push-nya kosong; teksnya diambil dari Cek Tagihanmu memakai sesi pengguna.
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let text = { title: 'Waktunya cek tagihan', body: 'Buka Cek Tagihanmu untuk melihat yang jatuh tempo.' };
  try {
    const res = await fetch('/api/pengingat');
    if (res.ok) text = (await res.json()).pesan;
  } catch { /* tanpa internet: pakai teks umum */ }
  await self.registration.showNotification(text.title, { body: text.body, icon: '/ikon/ikon-192.png', badge: '/ikon/lencana-96.png', tag: 'pengingat', renotify: true, lang: 'id' });
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    return open ? open.focus() : self.clients.openWindow('/');
  })());
});
