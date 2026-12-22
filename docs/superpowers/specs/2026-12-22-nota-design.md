# Nota: pencatat langganan dari email

Status: disetujui 2026-12-22.

**Tujuan.** Satu tempat untuk melihat semua langganan dari beberapa Gmail/iCloud: nama, nominal, tanggal perpanjangan/berakhir. Dipakai pribadi dulu, mungkin untuk umum nanti.

**Fitur.** Hubungkan beberapa akun (alamat + app password); pindai 12 bulan terakhir, hanya membaca; total per bulan, garis waktu 30 hari, daftar (cari, urut, filter email); detail dengan riwayat dan email sumber; koreksi, tambah manual, tandai berhenti; mode contoh.

**Aturan.**
- Tanggal dari email bila tertulis; bila dihitung dari pola, berlabel "perkiraan".
- Mata uang ditotal terpisah, tanpa kurs.
- Koreksi pengguna menang atas hasil pindai. Tanggal dan status "berhenti" gugur bila ada tagihan baru setelah koreksi.
- App password terenkripsi (AES-256-GCM) di komputer pengguna. Server hanya di 127.0.0.1.
- Pengirim yang mengaku layanan terkenal dari domain lain diabaikan (phishing).

**Bukan tujuan sekarang.** Login pengguna, hosting, OAuth, konversi kurs, membaca lampiran PDF.

**Pendekatan.** (1) Aplikasi lokal + IMAP: *dipilih*, cocok untuk Gmail dan iCloud, tanpa verifikasi Google. (2) Aplikasi hosting + OAuth: perlu verifikasi Google, dan iCloud tidak menyediakan OAuth untuk email. (3) Unggah ekspor email: aman, tetapi manual.

**Menuju versi umum.** Yang diganti hanya `mailbox.js` (OAuth Gmail) dan `store.js` (database per pengguna). `parser.js`, `subscriptions.js`, dan `public/` tetap.

**Perubahan 2026-12-22.** Gaya visual menjadi minimalis dengan gradasi tipis. Logo layanan: bawaan (Simple Icons), selain itu lewat layanan ikon Google, dan huruf awal sebagai cadangan.

**Tambahan: pembayaran.** Metode dan cara bayar per langganan, saldo per metode 30 hari, bantuan bayar (salin nominal/nomor, buka situs resmi), tandai dibayar. Nota tidak memindahkan uang. Tagihan bayar sendiri tidak maju otomatis sebelum ditandai dibayar atau ada tagihan baru.
