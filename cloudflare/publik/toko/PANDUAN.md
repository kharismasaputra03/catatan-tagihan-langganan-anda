# Memasukkan Nota ke Play Store dan App Store

Status: bahan di folder ini siap dipakai. Persetujuan diputuskan peninjau Google dan Apple, jadi tidak bisa dijamin. Aturan dan biaya bisa berubah; periksa lagi di halaman resmi saat mendaftar.

## Yang gratis dan yang tidak
| Jalur | Biaya ke penyedia |
|---|---|
| Pasang dari browser (Android, iPhone, laptop) | Gratis, sudah jalan |
| Play Store | Sekali, US$25 untuk akun pengembang |
| App Store | US$99 per tahun |

## Sebelum mendaftar
- [ ] Isi `cloudflare/publik/identitas.json`: nama pengelola dan alamat kontak khusus Nota (jangan email pribadi). Lalu `npm run deploy:publik-web`.
- [ ] Uji dengan 10 sampai 20 orang.
- [ ] Buka pendaftaran dari halaman master.
- [ ] Buat satu akun khusus peninjau. Berikan nama pengguna dan sandinya lewat formulir di konsol, bukan di repositori ini.

## Play Store
1. Daftar di play.google.com/console dan verifikasi identitas.
2. Di pwabuilder.com, masukkan alamat Nota, pilih Android. Tentukan nama paket (tidak bisa diganti lagi). Simpan berkas kunci (`.keystore`) dan sandinya di tempat aman, jangan pernah diunggah ke GitHub.
3. Unggah berkas `.aab` ke pengujian tertutup. Akun pribadi baru wajib punya 12 penguji selama 14 hari berturut-turut sebelum bisa mengajukan rilis produksi.
4. Di Play Console, buka penandatanganan aplikasi, salin sidik jari SHA-256, lalu buat `cloudflare/publik/statis/.well-known/assetlinks.json`:
   ```json
   [{ "relation": ["delegate_permission/common.handle_all_urls"],
      "target": { "namespace": "android_app", "package_name": "NAMA.PAKET", "sha256_cert_fingerprints": ["SIDIK:JARI"] } }]
   ```
   Tanpa berkas ini, bilah alamat browser tetap terlihat di aplikasi.

### Jawaban formulir Keamanan data
| Pertanyaan | Jawaban |
|---|---|
| Mengumpulkan data? | Ya |
| Dienkripsi saat dikirim? | Ya |
| Pengguna bisa minta dihapus? | Ya, di aplikasi dan lewat `/hapus-akun` |
| Info pribadi | ID pengguna (wajib); nomor telepon (opsional). Fungsi aplikasi dan pengelolaan akun |
| Info keuangan | Info keuangan lain: nominal dan jadwal tagihan yang diketik pengguna. Fungsi aplikasi |
| Aktivitas aplikasi | Interaksi aplikasi: tanggal aktif. Analisis |
| Dibagikan ke pihak lain? | Tidak. Cloudflare memproses atas nama pengelola |
| Iklan atau pelacak? | Tidak ada |

**Fitur keuangan:** Nota tidak memberi atau memperantarai pinjaman, tidak memindahkan uang, dan bukan dompet digital. Jawab sesuai itu, karena kata "paylater" bisa membuat peninjau mengira ini aplikasi pinjaman.

**Rating konten:** tidak ada konten sensitif. **Target usia:** 18 tahun ke atas.

## App Store
Perlu akun Apple Developer dan Mac (atau layanan build dengan Mac). Risiko terbesar adalah aturan 4.2: aplikasi yang hanya membungkus situs sering ditolak. Sebelum mengajukan, tambahkan fungsi asli iPhone, misalnya pengingat jatuh tempo, widget, dan menu Bagikan. Penghapusan akun di dalam aplikasi (aturan 5.1.1) sudah ada. Saran: selesaikan Android dulu, dan pengguna iPhone memasang lewat Safari.

## Teks toko
**Nama (maks. 30):** Nota: Catatan Tagihan

**Deskripsi singkat (maks. 80):** Catat langganan, paylater, dan cicilan. Tahu yang harus dibayar bulan ini.

**Deskripsi lengkap:**

> Nota mengumpulkan semua tagihan rutin Anda di satu tempat, supaya tidak ada yang terlewat.
>
> - Tempel pesan tagihan dari SMS atau WhatsApp, Nota mengisi nama, nominal, dan jatuh temponya
> - Catat paylater dan cicilan, lengkap dengan sisa yang belum dibayar
> - Lihat jadwal tagihan 30 hari ke depan
> - Tahu berapa yang perlu disiapkan di tiap metode bayar
> - Sembunyikan nominal saat membuka di tempat umum
> - Mode terang dan gelap
>
> Daftar tanpa email dan tanpa nomor HP. Tidak ada iklan. Data Anda bisa diunduh atau dihapus kapan saja.
>
> Nota adalah buku catatan. Nota tidak memberi pinjaman, tidak memindahkan uang, dan tidak terhubung ke akun bank, dompet digital, atau paylater Anda. Nama dan logo layanan adalah milik pemiliknya masing-masing.

**Kategori:** Keuangan. **Kebijakan privasi:** `/privasi`. **URL hapus akun:** `/hapus-akun`.

## Gambar di folder ini
`ikon-play-512.png`, `gambar-utama-1024x500.png`, dan `layar-1.png` sampai `layar-4.png` (1080 x 1920). Semuanya memakai data contoh.
