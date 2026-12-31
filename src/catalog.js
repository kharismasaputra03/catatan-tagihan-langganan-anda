// Layanan yang dikenali lewat domain pengirim. Tambahkan baris untuk layanan baru.
// [kunci, nama, kategori, domain...]
const rows = [
  ['netflix', 'Netflix', 'Hiburan', 'netflix.com'],
  ['spotify', 'Spotify', 'Hiburan', 'spotify.com'],
  ['youtube', 'YouTube Premium', 'Hiburan', 'youtube.com'],
  ['disney', 'Disney+', 'Hiburan', 'disneyplus.com', 'hotstar.com'],
  ['vidio', 'Vidio', 'Hiburan', 'vidio.com'],
  ['viu', 'Viu', 'Hiburan', 'viu.com'],
  ['wetv', 'WeTV', 'Hiburan', 'wetv.vip'],
  ['iqiyi', 'iQIYI', 'Hiburan', 'iqiyi.com', 'iq.com'],
  ['hbomax', 'HBO Max', 'Hiburan', 'hbomax.com', 'max.com'],
  ['primevideo', 'Prime Video', 'Hiburan', 'primevideo.com'],
  ['openai', 'ChatGPT', 'AI', 'openai.com'],
  ['anthropic', 'Claude', 'AI', 'anthropic.com', 'claude.com', 'claude.ai'],
  ['midjourney', 'Midjourney', 'AI', 'midjourney.com'],
  ['cursor', 'Cursor', 'AI', 'cursor.com', 'cursor.so', 'anysphere.co'],
  ['canva', 'Canva', 'Kerja', 'canva.com'],
  ['adobe', 'Adobe', 'Kerja', 'adobe.com'],
  ['microsoft', 'Microsoft', 'Kerja', 'microsoft.com'],
  ['notion', 'Notion', 'Kerja', 'notion.so', 'notion.com', 'makenotion.com'],
  ['figma', 'Figma', 'Kerja', 'figma.com'],
  ['zoom', 'Zoom', 'Kerja', 'zoom.us', 'zoom.com'],
  ['github', 'GitHub', 'Kerja', 'github.com'],
  ['dropbox', 'Dropbox', 'Kerja', 'dropbox.com'],
  ['grammarly', 'Grammarly', 'Kerja', 'grammarly.com'],
  ['linkedin', 'LinkedIn Premium', 'Kerja', 'linkedin.com'],
  ['duolingo', 'Duolingo', 'Belajar', 'duolingo.com'],
  ['netlify', 'Netlify', 'Hosting', 'netlify.com'],
  ['vercel', 'Vercel', 'Hosting', 'vercel.com'],
  ['hostinger', 'Hostinger', 'Hosting', 'hostinger.com', 'hostinger.co.id'],
  ['niagahoster', 'Niagahoster', 'Hosting', 'niagahoster.co.id'],
  ['domainesia', 'DomaiNesia', 'Hosting', 'domainesia.com'],
  ['rumahweb', 'Rumahweb', 'Hosting', 'rumahweb.com', 'rumahweb.co.id'],
  ['namecheap', 'Namecheap', 'Hosting', 'namecheap.com'],
  ['telkomsel', 'Telkomsel', 'Internet', 'telkomsel.com'],
  ['indihome', 'IndiHome', 'Internet', 'indihome.co.id', 'telkom.co.id'],
  ['biznet', 'Biznet', 'Internet', 'biznetnetworks.com', 'biznethome.net'],
  ['firstmedia', 'First Media', 'Internet', 'firstmedia.com'],
  ['myrepublic', 'MyRepublic', 'Internet', 'myrepublic.co.id', 'myrepublic.net.id'],
  ['strava', 'Strava', 'Kesehatan', 'strava.com'],
  ['kredivo', 'Kredivo', 'Paylater & cicilan', 'kredivo.com'],
  ['akulaku', 'Akulaku', 'Paylater & cicilan', 'akulaku.com'],
  ['indodana', 'Indodana', 'Paylater & cicilan', 'indodana.id'],
  ['homecredit', 'Home Credit', 'Paylater & cicilan', 'homecredit.co.id'],
  ['nordvpn', 'NordVPN', 'Keamanan', 'nordvpn.com', 'nordaccount.com'],
];
export const SERVICES = rows.map(([key, name, category, ...domains]) => ({ key, name, category, domains }));

// Pengirim tagihan atas nama pihak lain: nama layanan diambil dari pengirim atau subjek.
export const PROCESSORS = ['stripe.com', 'paddle.com', 'paddle.net', 'paypal.com', 'paypal.co.id', 'xendit.co', 'midtrans.com', 'lemonsqueezy.com', 'fastspring.com', 'gumroad.com', 'patreon.com', 'substack.com'];

// Toko aplikasi: satu kuitansi bisa berisi beberapa langganan.
export const STORES = ['apple.com', 'google.com'];

// Belanja, transportasi, dan bank: hampir selalu transaksi sekali jalan.
export const ONE_OFF = ['tokopedia.com', 'shopee.co.id', 'lazada.co.id', 'bukalapak.com', 'blibli.com', 'gojek.com', 'grab.com', 'traveloka.com', 'tiket.com', 'agoda.com', 'booking.com', 'bca.co.id', 'klikbca.com', 'bankmandiri.co.id', 'bni.co.id', 'bri.co.id', 'jago.com', 'ovo.id', 'dana.id'];

export const onDomain = (address, domains) => {
  const host = (address || '').toLowerCase().split('@').pop();
  return domains.some((d) => host === d || host.endsWith('.' + d));
};
export const findService = (address) => SERVICES.find((s) => onDomain(address, s.domains));
