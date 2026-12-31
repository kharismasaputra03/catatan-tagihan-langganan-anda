# Memasukkan Cek Tagihanmu ke Play Store dan App Store

Status: bahan di folder ini siap dipakai. Persetujuan diputuskan peninjau Google dan Apple, jadi tidak bisa dijamin. Aturan dan biaya bisa berubah; periksa lagi di halaman resmi saat mendaftar.

## Yang gratis dan yang tidak
| Jalur | Biaya ke penyedia |
|---|---|
| Pasang dari browser (Android, iPhone, laptop) | Gratis, sudah jalan |
| Play Store | Sekali, US$25 untuk akun pengembang |
| App Store | US$99 per tahun |

## Sebelum mendaftar
- [x] Kontak WhatsApp terpasang di halaman `/bantuan` (nomornya ada di `cloudflare/publik/identitas.json`).
- [ ] Uji dengan 10 sampai 20 orang.
- [ ] Buka pendaftaran dari halaman master.
- [ ] Buat satu akun khusus peninjau. Berikan nama pengguna dan sandinya lewat formulir di konsol, bukan di repositori ini.

## Play Store
1. Daftar di play.google.com/console dan verifikasi identitas.
2. Berkas aplikasi dibuat dari folder `android/` (nama paket `com.cektagihanmu.app`, tidak bisa diganti lagi setelah diunggah). `android/tanda-tangan.ps1` menandatanganinya di laptop pemilik. Hasilnya di folder `UNTUK-PLAYSTORE`, kuncinya di `KUNCI-PLAYSTORE`. Kunci dan sandinya tidak boleh masuk GitHub.
3. Unggah berkas `.aab` ke pengujian tertutup. Akun pribadi baru wajib punya 12 penguji selama 14 hari berturut-turut sebelum bisa mengajukan rilis produksi.
4. Di Play Console, buka penandatanganan aplikasi, salin sidik jari SHA-256 **kunci penandatanganan aplikasi**, lalu tambahkan ke `sha256_cert_fingerprints` di `cloudflare/publik/statis/.well-known/assetlinks.json` (jangan hapus yang sudah ada). Tanpa ini, bilah alamat browser terlihat di aplikasi yang diunduh dari Play Store.

### Jawaban formulir Keamanan data
| Pertanyaan | Jawaban |
|---|---|
| Mengumpulkan data? | Ya |
| Dienkripsi saat dikirim? | Ya |
| Pengguna bisa minta dihapus? | Ya, di aplikasi dan lewat `/hapus-akun` |
| Info pribadi | ID pengguna (wajib); nomor telepon (opsional). Fungsi aplikasi dan pengelolaan akun |
| Pesan | Email: opsional, hanya bila pengguna menghubungkan Gmail atau iCloud. Fungsi aplikasi |
| Info pribadi: alamat email | Opsional, sama seperti di atas |
| Info keuangan | Info keuangan lain: nominal dan jadwal tagihan yang diketik pengguna. Fungsi aplikasi |
| ID perangkat | Alamat notifikasi, hanya bila pengingat dinyalakan. Fungsi aplikasi |
| Aktivitas aplikasi | Interaksi aplikasi: tanggal aktif. Analisis |
| Dibagikan ke pihak lain? | Tidak. Cloudflare memproses atas nama pengelola |
| Iklan atau pelacak? | Tidak ada |

**Fitur keuangan:** Cek Tagihanmu tidak memberi atau memperantarai pinjaman, tidak memindahkan uang, dan bukan dompet digital. Jawab sesuai itu, karena kata "paylater" bisa membuat peninjau mengira ini aplikasi pinjaman.

**Rating konten:** tidak ada konten sensitif. **Target usia:** 18 tahun ke atas.

## App Store
Pengingat lewat notifikasi sudah ada di versi web. Perlu akun Apple Developer dan Mac (atau layanan build dengan Mac). Risiko terbesar adalah aturan 4.2: aplikasi yang hanya membungkus situs sering ditolak. Sebelum mengajukan, tambahkan fungsi asli iPhone, misalnya widget dan menu Bagikan. Penghapusan akun di dalam aplikasi (aturan 5.1.1) sudah ada. Saran: selesaikan Android dulu, dan pengguna iPhone memasang lewat Safari.

## Teks toko
**Nama (maks. 30):** Cek Tagihanmu

**Deskripsi singkat (maks. 80):** Catat langganan, paylater, dan cicilan. Tahu yang harus dibayar bulan ini.

**Deskripsi lengkap:**

> Cek Tagihanmu mengumpulkan semua tagihan rutin Anda di satu tempat, supaya tidak ada yang terlewat.
>
> - Tempel pesan tagihan dari SMS atau WhatsApp, Cek Tagihanmu mengisi nama, nominal, dan jatuh temponya
> - Catat paylater dan cicilan, lengkap dengan sisa yang belum dibayar
> - Lihat jadwal tagihan 30 hari ke depan
> - Tahu berapa yang perlu disiapkan di tiap metode bayar
> - Sembunyikan nominal saat membuka di tempat umum
> - Mode terang dan gelap
>
> Daftar tanpa email dan tanpa nomor HP. Menghubungkan Gmail atau iCloud adalah pilihan. Tidak ada iklan. Data Anda bisa diunduh atau dihapus kapan saja.
>
> Cek Tagihanmu adalah buku catatan. Cek Tagihanmu tidak memberi pinjaman, tidak memindahkan uang, dan tidak terhubung ke akun bank, dompet digital, atau paylater Anda. Nama dan logo layanan adalah milik pemiliknya masing-masing.

**Kategori:** Keuangan. **Kebijakan privasi:** `/privasi`. **URL hapus akun:** `/hapus-akun`.

## Gambar di folder ini
`ikon-play-512.png`, `gambar-utama-1024x500.png`, dan `layar-1.png` sampai `layar-5.png` (1080 x 1920). Semuanya memakai data contoh.
