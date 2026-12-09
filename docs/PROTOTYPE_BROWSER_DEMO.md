# Mode prototype browser (GitHub Pages)

Build GitHub Pages branch prototype memakai VITE_PROTOTYPE_DEMO=true. Tanpa API, akun dan data bisnis uji dikelola melalui localStorage. Mode lokal biasa (npm run dev) tetap menggunakan backend asli. Branch main tidak diubah.

- Daftar dengan email uji baru dan password uji minimal 8 karakter. Password tidak disimpan sebagai teks biasa; verifier PBKDF2 SHA-256 dengan salt unik digunakan. Ini bukan autentikasi server yang aman: pengguna dapat mengubah data browser dan semua akun lokal berada pada origin yang sama. Jangan pakai password asli atau data pribadi.
- Setelah daftar, muat data demo sebelum menambah produk. Enam produk, 14 transaksi demo, dan dataset harian sintetis dibentuk di browser. Tambah/edit/hapus produk, validasi stok, transaksi, analitik, serta kedua ekspor CSV berfungsi tanpa API. Data per akun dipisahkan untuk demonstrasi, bukan batas keamanan.
- Halaman prediksi hanya mendemonstrasikan form/horizon dan validasi minimal 90 hari. Tidak ada pelatihan XGBoost atau angka MAPE/MAE palsu. Untuk merekam prediksi asli, gunakan aplikasi lokal dengan Express, MongoDB, dan Python yang sudah tersedia di project.
- Refresh/logout tidak menghapus data. Data tidak sinkron antar perangkat/browser; penghapusan site data menghapus akun dan transaksi. Gunakan akun uji terpisah untuk latihan dan rekaman.
- GitHub Actions menjalankan node --test tests/browser-demo.test.mjs sebelum build Vite.
