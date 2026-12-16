# Checklist pengujian integrasi (dilakukan di Windows)

Baseline video prototype 9 Desember 2026 sudah mendemonstrasikan registrasi, dua produk, dua transaksi (81 unit dan Rp1.423.000), laporan, penolakan histori pendek, seed, dan prediksi. Hasil ini tidak otomatis berlaku pada main. Setelah Node.js, MongoDB Atlas, dan Python siap, catat hasil aktual untuk setiap skenario berikut. Jangan menandai `Lulus` sebelum benar-benar diuji.

| No | Pengujian | Kondisi yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|
| 1 | Jalankan backend; GET /api/health | `ok:true` dan `database:connected` | Belum dijalankan | Belum diuji |
| 2 | Jalankan frontend di localhost:5173 | Halaman login terbuka tanpa error | Belum dijalankan | Belum diuji |
| 3 | Registrasi akun baru | Mendapat JWT dan masuk dashboard | Belum dijalankan | Belum diuji |
| 4 | Login dengan password salah | HTTP 401 dan pesan kesalahan | Belum dijalankan | Belum diuji |
| 5 | Muat data demo | 6 produk dan data historis terbuat | Belum dijalankan | Belum diuji |
| 6 | Tambah/edit produk | Perubahan muncul di daftar produk | Belum dijalankan | Belum diuji |
| 7 | Transaksi stok cukup | Transaksi disimpan dan stok berkurang | Belum dijalankan | Belum diuji |
| 8 | Transaksi melebihi stok | Ditolak, data tidak berubah | Belum dijalankan | Belum diuji |
| 9 | Tampilkan laporan | Riwayat transaksi benar | Belum dijalankan | Belum diuji |
| 10 | Ekspor CSV | Berkas CSV dapat dibuka | Belum dijalankan | Belum diuji |
| 11 | Latih prediksi XGBoost | MAPE/MAE dan 7 prediksi tampil | Belum dijalankan | Belum diuji |
| 12 | Prediksi produk tanpa 90 hari data | Pesan data kurang muncul | Belum dijalankan | Belum diuji |
| 13 | Reload halaman /login | Sesi berjalan sesuai token valid | Belum dijalankan | Belum diuji |
| 14 | Akses dua akun | Data produk antar akun tidak tercampur | Belum dijalankan | Belum diuji |

## Pengujian historis saat paket prototype dibuat

- `python -m pytest tests/test_forecast.py -q` → **4 passed** (menggunakan XGBRegressor asli di lingkungan pengembangan).
- `node --check` untuk semua `.js` backend → **tidak ditemukan kesalahan sintaks**.
- Parser TypeScript memeriksa seluruh **12 file JavaScript/JSX frontend** → **lulus pemeriksaan sintaks dasar**. Ini belum menggantikan `vite build`.
- **Belum terverifikasi:** instalasi npm, build React/Vite, koneksi MongoDB, alur browser–API dan tampilan UI yang dirender secara nyata. Lingkungan pembuat paket tidak memiliki akses npm registry untuk memasang dependensi dan tidak memiliki MongoDB aktif.

Tes regresi otomatis main mencakup skenario video dan menggunakan replica set lokal terisolasi. Hasil CI tidak membuktikan koneksi Atlas dari laptop atau alur browser aktual. Lihat LOCAL_ATLAS_REGRESSION.md.

Setelah Anda menjalankan aplikasi di Windows, perbarui checklist dan BAB III (3.6) dengan hasil sebenarnya.

## Fase 3B — Import CSV

Uji browser pada akun khusus: unduh template, preview file, konfirmasi, cek hasil ekspor data harian, impor ulang file identik, konflik tanggal/SKU, data salah, dan jalankan prediksi setelah 90 hari lengkap. Pastikan stok dan invoice tidak berubah. Hasil browser lokal harus dicatat terpisah dari CI.
