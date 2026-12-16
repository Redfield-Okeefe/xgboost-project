# Salestra — Fase 3B: impor data historis

Impor rekap penjualan harian, bukan invoice individual. Lokasi: Laporan Penjualan → Impor penjualan harian. Daftarkan produk aktual terlebih dahulu. Template kosong dapat diunduh agar data contoh tidak tidak sengaja disimpan sebagai data aktual.

## Format

CSV UTF-8, header wajib persis dalam urutan date,sku,quantity,revenue (case insensitive). Delimiter koma atau titik koma, BOM dan kutip standar didukung; satu baris fisik per record. Contoh ilustratif (ganti tanggal dan SKU berdasarkan data nyata):

```csv
date,sku,quantity,revenue
2026-12-01,KOPI-001,12,204000
2026-12-02,KOPI-001,0,0
```

Maksimal 100 KiB dan 2.000 baris per file. Tanggal valid maksimal 1.800 hari ke belakang dan harus sebelum hari ini (Asia/Jakarta). Quantity bulat 0–100.000; revenue rupiah bulat 0–1 triliun, tanpa pemisah. Quantity nol harus revenue nol. SKU cocok dengan produk pada akun sendiri; produk demo ditolak. Jangan mengisi nol jika tidak diketahui apakah ada penjualan.

## Alur dan konsistensi

Preview tidak menulis data; menampilkan total, baris baru, identik, kesalahan, dan 20 baris valid pertama. Konfirmasi menyimpan semua baris baru dalam transaksi MongoDB; validasi dan fingerprint preview diperiksa ulang. SKU/tanggal duplikat dalam satu file ditolak. Impor ulang data CSV identik dilewati setelah preview ulang; histori yang berbeda atau berasal dari transaksi/demo tidak ditimpa. Jika terjadi konflik, seluruh batch tidak disimpan. Tidak ada penghapusan atau overwrite pada fase ini.

Histori masuk koleksi dailysales dengan source=csv dan isDemo=false. Tidak membuat Sale/invoice, tidak mengurangi stok, tidak membuat produk baru. Dashboard agregat dan ekspor harian menyertakan histori; tabel transaksi tetap hanya invoice. Metadata updatedAt produk dapat berubah karena lock transaksi. Tidak perlu migrasi koleksi Atlas.

## XGBoost

Data impor dibaca dari DailySale yang sama. Untuk produk dengan histori CSV, hari berjalan dikecualikan, data sintetis ditolak, dan tanggal harus berurutan (isi nol hanya pada hari tanpa penjualan yang benar-benar diketahui). Minimal 90 observasi lengkap, maksimal rentang 1.800 hari sesuai model. Prediksi dimulai setelah tanggal historis terakhir, sehingga data yang tidak mutakhir perlu dilengkapi sebelum memprediksi hari mendatang. Metrik evaluasi dan baseline dari 3A dipertahankan. Hasil lama harus dilatih ulang sesudah perubahan histori.

## Tes

CI: parser CSV, validasi autentikasi/isolasi, preview tanpa perubahan, commit, impor ulang identik, penolakan konflik dan demo, konsistensi stok/invoice, ekspor sumber, prediksi dari histori impor serta penolakan gap. Menggunakan replica set sementara, bukan Atlas. Browser lokal dan data UMKM nyata harus divalidasi terpisah.
