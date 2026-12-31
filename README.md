# Cek Tagihanmu

Mencatat langganan dari email tagihan di Gmail dan iCloud: nama layanan, nominal, dan tanggal perpanjangan. Berjalan di komputer Anda sendiri.

## Menjalankan

1. Pasang [Node.js](https://nodejs.org) versi 22 atau lebih baru.
2. Buka terminal di folder ini, lalu jalankan:

       npm install --omit=dev
       npm start

3. Buka http://localhost:4321.

Untuk melihat tampilannya dulu, pilih **Lihat contoh**.

## App password

Kata sandi email biasa tidak bisa dipakai.

- **Gmail:** aktifkan Verifikasi 2 Langkah, lalu buat di https://myaccount.google.com/apppasswords. Akun kantor atau sekolah bisa saja diblokir adminnya.
- **iCloud:** masuk ke https://account.apple.com, pilih Masuk dan Keamanan, lalu Kata Sandi Khusus App.

App password memberi akses ke seluruh isi email. Cek Tagihanmu hanya membukanya dalam mode baca, tetapi jaga kerahasiaannya, dan cabut dari akun Google atau Apple bila tidak dipakai lagi.

## Data Anda

Tersimpan di folder `.nota` di folder pengguna Anda. `data.enc` terenkripsi dan `kunci` adalah kuncinya. Siapa pun yang mendapat kedua berkas itu bisa membacanya, jadi jangan membagikan folder tersebut. Cek Tagihanmu menghubungi server email Google dan Apple. Untuk layanan yang logonya belum tersedia di aplikasi, Cek Tagihanmu juga meminta logo ke layanan ikon Google; yang dikirim hanya nama domainnya, misalnya `canva.com`.

## Batasan

- Tagihan yang hanya ada di lampiran PDF tidak terbaca.
- Tanggal berlabel **Perkiraan** dihitung dari pola tagihan karena tidak tertulis di email.
- Mata uang berbeda ditotal terpisah.
- Layanan yang belum dikenal bisa ditambahkan di `src/catalog.js`. Setelah mengubah aturan, naikkan `PARSER_VERSION` di `src/parser.js` supaya email lama dibaca ulang.

## Tampilan

Ikon di kanan atas mengganti tampilan: otomatis (mengikuti perangkat), terang, atau gelap. Pilihannya diingat di browser.

## Pembayaran

Lewat **Ubah** di tiap langganan, isi metode bayar (DANA, BCA, dan lainnya) dan cara bayarnya, otomatis atau bayar sendiri. Cek Tagihanmu menjumlahkan tagihan 30 hari ke depan untuk tiap metode. Cek Tagihanmu tidak terhubung ke DANA atau bank, jadi tidak tahu saldo Anda.

Ikon mata di samping total memburamkan semua nominal. Pilihannya diingat di browser.

Untuk tagihan bayar sendiri ada tombol **Bayar tagihan**: salin nominal dan nomornya, bayar di aplikasi Anda, lalu tandai sudah dibayar. Cek Tagihanmu tidak memindahkan uang dan tidak meminta PIN. Tautan di dalam email tidak pernah dipakai, karena bisa palsu.

## Logo

Logo bawaan berasal dari Simple Icons (CC0) di `public/logos.js`. Logo lain diambil otomatis lalu disimpan 30 hari di `.nota/logo`. Bila tidak ditemukan, yang tampil huruf awalnya.

## Versi online (Cloudflare)

`cloudflare/` berisi versi online yang memakai inti yang sama (`src/api.js`):

- `pages.js`: pintu depan di Cloudflare Pages (`nota-langganan`), menyajikan tampilan dan meneruskan `/api`.
- `worker.js` dan `app.js`: mesin `nota-mesin`, sebuah Durable Object yang menyimpan data terenkripsi dan membaca email. Pemindaian tidak dijalankan di Pages, karena paket gratis hanya memberinya 10 ms prosesor per permintaan.

Memasang pembaruan (perlu `npm ci` dan `npx wrangler login` sekali):

    npm run deploy:mesin
    npm run deploy:web

Proyek Pages membutuhkan rahasia `NOTA_KEY` dan binding Durable Object `MESIN` ke `NotaMesin` di `nota-mesin`. Jangan mengganti `NOTA_KEY`: data lama tidak akan bisa dibuka.

Hasil pindaian disimpan tiap 50 email. Bila terputus, pindaian dilanjutkan saat halaman dibuka lagi. Pindai ulang hanya melihat email baru.

## Versi untuk umum
Terpisah dari versi pribadi: alamat, mesin, dan kuncinya sendiri. Ada di `cloudflare/publik`.

- Pengguna mendaftar dengan nama pengguna dan kata sandi, tanpa email. Lupa sandi memakai kode pemulihan.
- Pengguna bisa menghubungkan Gmail/iCloud, menempel pesan tagihan, atau mengisi sendiri.
- App password dikunci dengan kunci per pengguna (`brankas.js`) yang hanya terbuka oleh kata sandi, kode pemulihan, atau token sesi. Karena itu email dibaca hanya saat pemiliknya membuka aplikasi.
- Data tiap orang disimpan di ruang terpisah dan dienkripsi dengan kunci berbeda.
- Halaman master menampilkan jumlah pengguna dan keaktifan, bukan isi tagihan.
- Pendaftaran tertutup otomatis begitu master aktif, sampai dibuka dari halaman master.

Memasang pertama kali:

    npm run deploy:publik-mesin
    node cloudflare/publik/siapkan.js
    npm run deploy:publik-web

Proyek Pages-nya perlu service binding `MESIN` ke Worker `nota-publik`. `siapkan.js` menulis kode master sekali pakai ke `KODE-MASTER.txt`; berkas itu tidak ikut ke GitHub. Jangan mengganti `NOTA_KEY`, karena data lama tidak akan bisa dibuka lagi.

Pengingat jatuh tempo memakai Web Push dan alarm Durable Object, tanpa layanan tambahan.

Nomor WhatsApp untuk halaman Bantuan ada di `cloudflare/publik/identitas.json`. Langkah ke Play Store dan App Store ada di `cloudflare/publik/toko/PANDUAN.md`.

## Pengembangan

`npm install`, lalu `npm test`. Rancangan ada di `docs/superpowers/specs`.
