// Pintu depan di Cloudflare Pages: menyajikan tampilan, lalu meneruskan /api ke mesin
// (Durable Object). Paket gratis membatasi Pages 10 ms prosesor per permintaan, terlalu
// sedikit untuk membaca email; di Durable Object batasnya 30 detik.
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      if (!env.MESIN || !env.NOTA_KEY) return Response.json({ error: 'Cek Tagihanmu belum selesai dipasang di Cloudflare.' }, { status: 500 });
      const headers = new Headers(request.headers);
      headers.set('x-nota-key', env.NOTA_KEY);
      return env.MESIN.get(env.MESIN.idFromName('utama')).fetch(new Request(request, { headers }));
    }
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    out.headers.set('X-Content-Type-Options', 'nosniff');
    out.headers.set('Referrer-Policy', 'no-referrer');
    out.headers.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
    return out;
  },
};
