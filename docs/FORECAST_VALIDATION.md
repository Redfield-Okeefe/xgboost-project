# Validasi XGBoost Salestra

Dokumen ini menggantikan deskripsi prototype Fase 3A yang sudah tidak berlaku, khususnya asumsi tanggal hilang sebagai nol. Berlaku untuk model `salestra-xgb-single-v1` pada workspace dan Simulasi penelitian. Angka audit F5 lama dipertahankan sebagai arsip.

## 1. Validasi data dan API

- Target: kuantitas penjualan harian dari satu produk. Input Python memerlukan 90–1.800 hari lengkap, tanggal YYYY-MM-DD yang valid, unik dan berurutan, jumlah numerik terhingga dan nonnegatif. Boolean bukan jumlah penjualan. String angka tetap didukung untuk CSV; tanggal kosong tidak diisi otomatis.
- Horizon yang didukung hanya 7, 14, 30 hari. API workspace menerima angka atau string pilihan yang tepat; API penelitian menerima angka. Python menolak tipe atau nilai horizon yang tidak sesuai, termasuk desimal yang sebelumnya dapat terpotong oleh konversi ke integer.
- Workspace memeriksa autentikasi dan kepemilikan produk, mengecualikan hari berjalan (Asia/Jakarta), menolak histori campuran aktual/simulasi dan celah tanggal, serta menyimpan hasil dalam ForecastRun.
- Simulasi penelitian memerlukan login dan DEMO_MODE=true, memvalidasi SKU serta horizon dan bersifat read-only. Tidak ada penulisan Product, Sale, DailySale atau ForecastRun. Dataset tetap memakai 22 Desember 2025–20 Desember 2026; estimasi dimulai 21 Desember 2026.
- Histori CSV aktual wajib memakai hari nol hanya jika tidak ada penjualan yang diketahui. Tidak menambah penjualan, stok, atau invoice otomatis.

## 2. Model dan pencegahan data leakage

Setelah 14 hari warmup fitur lag/rolling, 80% baris fitur pertama menjadi data latih, 20% sisanya holdout. Model produksi hanya memakai satu konfigurasi XGBRegressor tetap: 100 pohon, kedalaman 1, learning rate 0,07, min_child_weight 4, lambda 5, subsample 0,85, colsample_bytree 0,9, objective reg:squarederror, random_state 42, n_jobs 2 dan tree_method hist. Fitur menggabungkan lag 1/7/14/21/28, ringkasan bergulir, kalender dan karakteristik penjualan jarang. Bulan/day-of-year tidak digunakan sebelum histori latih mencapai 730 hari. Tidak ada pemilihan konfigurasi berdasarkan data masing-masing pengguna atau horizon. Model dievaluasi pada split kronologis, lalu konfigurasi yang sama dilatih ulang pada seluruh histori.

Fitur lag hanya memakai data sebelum target. Evaluasi satu-langkah menggunakan aktual yang diketahui sebelum setiap tanggal uji. Evaluasi horizon memakai blok holdout lengkap tanpa tumpang tindih; aktual baru tersedia sebelum origin berikutnya, bukan di dalam blok sebelumnya. Model tidak dilatih ulang antarblok. Seasonal naive mengulang tujuh hari aktual terakhir sebelum origin yang sama. Sisa hari yang tidak membentuk blok diabaikan. Bila tidak ada blok lengkap, nilai horizon dinyatakan tidak tersedia; prediksi masih dapat dihasilkan.

Sesudah evaluasi, model dilatih ulang pada seluruh histori dan memprediksi hari berikutnya secara rekursif. Batas prediksi aktual: maksimum antara 500 unit dan tiga kali maksimum histori yang diketahui, serta minimum nol. Hasil publik dibulatkan satu desimal. Batas saat holdout dihitung dari development set. Feature importance dihitung berdasarkan gain; kontribusi TreeSHAP menjelaskan keluaran mentah model akhir per hari, sebelum pembatasan dan pembulatan.

## 3. Interpretasi metrik

| Metrik | Definisi | Satuan |
| --- | --- | --- |
| MAE | Rata-rata selisih absolut aktual dan prediksi | unit/hari |
| RMSE | Akar dari rata-rata kuadrat selisih | unit/hari |
| MAPE | Rata-rata persentase selisih absolut hanya untuk aktual positif | % |
| WAPE | Total selisih absolut dibagi total aktual | % |

MAPE kosong bila tidak ada aktual positif, WAPE kosong bila total aktual nol. MAE/RMSE tetap dihitung pada hari aktual nol. Nilai MAE lebih kecil lebih baik, bukan persentase akurasi. Jangan membandingkan MAE one-step dengan MAE horizon seolah protokol sama.

## 4. Arsip audit F5 (21 Desember 2026)

Audit lama terhadap konfigurasi dinamis F5, bukan model tunggal. Uji lokal pada XGBoost CPU 3.4.1, NumPy 2.3.5, pandas 2.2.3. Seluruh 18 SKU dataset penelitian × 3 horizon memakai 364 hari histori per SKU, 6.552 observasi. Model melatih dan mengevaluasi ulang setiap kombinasi dari sumber JSON yang sama dengan API. Ini bukan pengujian eksternal baru: dataset sudah dipakai dalam pengembangan Fase 3–5.

| Horizon | Skenario lulus teknis | Hari uji per SKU | MAE model | MAE lag 7 | RMSE model | Menang / seri / kalah |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 hari | 18/18 | 70 | 3,3633 | 4,5517 | 7,0433 | 15 / 0 / 3 |
| 14 hari | 18/18 | 70 | 3,2417 | 4,7761 | 7,0039 | 14 / 0 / 4 |
| 30 hari | 18/18 | 60 | 3,2422 | 3,7567 | 6,8422 | 10 / 0 / 8 |

Rata-rata menggunakan bobot sama per SKU dan nilai metrik keluaran yang telah dibulatkan dua desimal. 54/54 berjalan, 39 lebih baik dari baseline dan 15 lebih buruk. 918 prediksi harian diperiksa untuk tanggal, nilai terhingga dan nonnegatif, kesesuaian TreeSHAP dan rekonstruksi keluaran mentah (toleransi 0,0001). Semua backtest memakai jumlah observasi yang sama dengan baseline; perhitungan MAE baseline diperiksa ulang dari histori.

Hasil per SKU: [validation-audit-2026-12-21.json](../research/validation-audit-2026-12-21.json). Perintah audit di bawah sekarang menjalankan model produksi terkini, bukan reproduksi angka F5. Arsip F5 tersedia di research/archive/forecast_f5.py:

```powershell
python -m backend.tests.audit_research
python -m pytest tests/test_forecast.py backend/tests -q
```

Pada audit F5, 25 tes model/regresi lokal lulus, termasuk validasi tipe data, batas histori, tanggal hilang/duplikat, data nol, isolasi holdout, fitur kalender, jalur rekursif, dan interpretasi TreeSHAP. Workflow backend menjalankan paket tes model tersebut dan tes integrasi dengan MongoDB replica set lokal sementara, bukan Atlas. Status aktual build tersedia pada [GitHub Actions](https://github.com/Redfield-Okeefe/xgboost-project/actions).

## 5. Validasi model tunggal (28 Desember 2026)

Pemilihan profil dilakukan sebelum pengujian. Empat profil XGBoost dengan fitur gabungan dibandingkan menggunakan 144 kasus per profil, terdiri dari enam SKU tuning dan enam pola sintetis seed 11/42, dengan horizon 7, 14 dan 30 hari. Skor adalah MAE dibagi rata-rata kuantitas histori (minimum penyebut 1), kemudian rata-rata per kelompok dengan bobot sama. Profil conservative meraih skor 0,646904 dan dikunci untuk produksi. Tidak ada tuning saat prediksi.

Pada 144 kasus evaluasi lanjutan, 36 kasus memakai 12 SKU penelitian yang tidak dipakai untuk pemilihan profil ini (namun sudah dipakai dalam studi historis F5); 108 kasus memakai generator seed 73/109 pada histori 90, 180 dan 365 hari. Prediksi dibuat sebelum membaca target simulasi setelah origin. Seluruh prediksi lolos pemeriksaan tanggal, nilai nonnegatif, dan rekonstruksi TreeSHAP.

| Dataset evaluasi | Horizon | Kasus | MAE tunggal | MAE F5 | MAE lag 7 |
| --- | ---: | ---: | ---: | ---: | ---: |
| SKU penelitian | 7 | 12 | 5,3690 | 3,8952 | 7,9167 |
| SKU penelitian | 14 | 12 | 4,8667 | 4,1262 | 8,2202 |
| SKU penelitian | 30 | 12 | 4,7111 | 3,7225 | 7,6556 |
| Seed sintetis | 7 | 36 | 4,1270 | 3,7944 | 4,6071 |
| Seed sintetis | 14 | 36 | 3,9871 | 3,6137 | 4,7738 |
| Seed sintetis | 30 | 36 | 4,4263 | 3,7624 | 5,2380 |

Audit holdout internal tambahan pada 18 SKU × 3 horizon (364 hari/produk) juga selesai: 54/54 kasus dan 918 hari prediksi lolos teknis. MAE rata-rata model tunggal untuk horizon 7, 14 dan 30 hari masing-masing 4,0800; 4,0883; 4,0972 unit/hari. Pembanding mingguan masing-masing 4,5517; 4,7761; 3,7567. Model unggul atas baseline pada 31/54 kasus; untuk horizon 30 hari, rata-rata galat model justru lebih besar. Lihat [audit holdout model tunggal](../research/single-model-holdout-2026-12-28.json).

Secara keseluruhan MAE tunggal 4,3807, F5 3,7713, dan baseline 5,6374 unit/hari. Model tunggal lebih baik dari baseline pada 90/144 kasus, tetapi rata-rata MAE lebih tinggi dari F5. Keputusan penyederhanaan untuk konsistensi dan UX, bukan karena peningkatan akurasi. Data sintetis dan horizon yang saling tumpang tindih tidak membuktikan akurasi usaha nyata.

Reproduksi dari root:
```powershell
python -m research.select_single_model
python -m research.evaluate_single_model
python -m pytest tests/test_forecast.py backend/tests tests/test_phase7.py tests/test_testing_lab.py -q
```

Artefak: [pemilihan profil](../research/single-model-development-2026-12-28.json), [evaluasi](../research/single-model-evaluation-2026-12-28.json).

## 6. Kesimpulan dan batasan akademik

Model dan validasi berfungsi untuk demonstrasi. Model tidak unggul pada semua skenario; khususnya horizon panjang dan permintaan jarang tetap perlu kehati-hatian. Dataset bersifat fiktif, disintesis dari Online Retail UCI; tidak mewakili UMKM Indonesia atau perubahan promosi, harga, persediaan dan permintaan nyata. Pengujian ini tidak mengukur akurasi lapangan atau beban banyak pengguna.

Untuk metode eksperimen eksternal terdahulu, lihat [Fase 3–4](../research/README.md); untuk studi kasus dan interpretasi prediksi, lihat [Fase 5](../research/FASE-5.md). Pada laporan Bab IV, pisahkan kelulusan teknis, metrik prediksi, dan batas data. Jangan memakai persentase skenario unggul sebagai klaim akurasi.
