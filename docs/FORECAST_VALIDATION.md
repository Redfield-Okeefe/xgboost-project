# Fase 3A — Validasi XGBoost

Model utama tetap XGBRegressor dan fitur lag/rolling yang sudah digunakan prototype. Evaluasi satu langkah dipertahankan agar hasil lama tetap dapat dibaca; evaluasi horizon adalah metrik tambahan, bukan pengganti.

## Protokol
- Pemisahan kronologis 80:20 setelah pembentukan fitur.
- Train hanya pada bagian awal. Evaluasi horizon memakai blok lengkap non-overlapping dengan panjang sesuai pilihan 7, 14, atau 30. Aktual sebelum origin diketahui, di dalam blok hanya prediksi rekursif. Model tidak direfit antarblok.
- Baseline seasonal naive: mengulang tujuh observasi aktual terakhir sebelum origin. Kedua model dievaluasi pada tanggal yang sama.
- MAE seluruh observasi dan MAPE hanya aktual > 0. Tampilkan jumlah blok, observasi, target nol, dan sisa holdout yang tidak masuk blok. Jika blok tidak tersedia, prediksi tetap bisa dibuat tetapi metrik horizon tidak ditampilkan.
- Setelah evaluasi, model final dilatih ulang pada seluruh seri yang tersedia untuk prediksi ke depan. Batas maksimum prediksi mengikuti kebijakan model sebelumnya, untuk backtest dihitung dari training saja.

## Batasan
Data kosong masih diasumsikan penjualan nol sesuai prototype. Tanggal terakhir dapat merupakan hari berjalan. Kualitas data, penanganan hari tutup dan pemisahan hari belum lengkap perlu ditinjau pada tahap import data riil. Tidak ada klaim akurasi UMKM dari data sintetis. Hasil lama tidak perlu migrasi; jalankan ulang model untuk memperoleh metrik tambahan.

## Pengujian
Python pytest dan regression API GitHub Actions memakai data sintetis dan replica set lokal terisolasi. Atlas tidak digunakan sebagai database pengujian otomatis.
