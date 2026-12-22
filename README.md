# Nota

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

App password memberi akses ke seluruh isi email. Nota hanya membukanya dalam mode baca, tetapi jaga kerahasiaannya, dan cabut dari akun Google atau Apple bila tidak dipakai lagi.

## Data Anda

Tersimpan di folder `.nota` di folder pengguna Anda. `data.enc` terenkripsi dan `kunci` adalah kuncinya. Siapa pun yang mendapat kedua berkas itu bisa membacanya, jadi jangan membagikan folder tersebut. Nota menghubungi server email Google dan Apple. Untuk layanan yang logonya belum tersedia di aplikasi, Nota juga meminta logo ke layanan ikon Google; yang dikirim hanya nama domainnya, misalnya `canva.com`.

## Batasan

- Tagihan yang hanya ada di lampiran PDF tidak terbaca.
- Tanggal berlabel **Perkiraan** dihitung dari pola tagihan karena tidak tertulis di email.
- Mata uang berbeda ditotal terpisah.
- Layanan yang belum dikenal bisa ditambahkan di `src/catalog.js`. Setelah mengubah aturan, naikkan `PARSER_VERSION` di `src/parser.js` supaya email lama dibaca ulang.

## Tampilan

Ikon di kanan atas mengganti tampilan: otomatis (mengikuti perangkat), terang, atau gelap. Pilihannya diingat di browser.

## Pembayaran

Lewat **Ubah** di tiap langganan, isi metode bayar (DANA, BCA, dan lainnya) dan cara bayarnya, otomatis atau bayar sendiri. Nota menjumlahkan tagihan 30 hari ke depan untuk tiap metode. Nota tidak terhubung ke DANA atau bank, jadi tidak tahu saldo Anda.

Ikon mata di samping total memburamkan semua nominal. Pilihannya diingat di browser.

Untuk tagihan bayar sendiri ada tombol **Bayar tagihan**: salin nominal dan nomornya, bayar di aplikasi Anda, lalu tandai sudah dibayar. Nota tidak memindahkan uang dan tidak meminta PIN. Tautan di dalam email tidak pernah dipakai, karena bisa palsu.

## Logo

Logo bawaan berasal dari Simple Icons (CC0) di `public/logos.js`. Logo lain diambil otomatis lalu disimpan 30 hari di `.nota/logo`. Bila tidak ditemukan, yang tampil huruf awalnya.

## Pengembangan

`npm install`, lalu `npm test`. Rancangan ada di `docs/superpowers/specs`.
