// Pintu depan versi umum. Tampilan disajikan langsung oleh Pages (lihat _routes.json);
// hanya /api yang sampai ke sini, lalu diteruskan ke mesin nota-publik.
export default {
  fetch: (request, env) => (env.MESIN ? env.MESIN.fetch(request) : Response.json({ error: 'Cek Tagihanmu belum selesai dipasang.' }, { status: 503 })),
};
