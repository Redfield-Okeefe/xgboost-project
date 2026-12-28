# Salestra | Prediksi penjualan dan interpretasi XGBoost

> Arsip versi F5 (lima kandidat); bukan konfigurasi produksi terbaru. Lihat [validasi model tunggal](../docs/FORECAST_VALIDATION.md).

## Panduan demonstrasi

Aktifkan `DEMO_MODE=true` pada konfigurasi backend lokal, mulai ulang backend, lalu masuk ke Salestra. Buka **Prediksi → Simulasi penelitian**, pilih **Botol minum** dan **7 hari**, lalu klik **Latih & Prediksi**. Ganti tanggal pada bagian penjelasan untuk melihat kontribusi fitur setiap hari. Gunakan **Reset hasil simulasi** untuk menghapus hasil pada halaman. Beralih ke **Workspace** untuk kembali ke produk akun.

Sumber penelitian selalu memakai tanggal tetap 22 Desember 2025 sampai 20 Desember 2026. Prediksi dimulai pada 21 Desember 2026 meskipun demonstrasi dilakukan di kemudian hari. Hasil simulasi hanya berada di memori halaman. Memuat ulang halaman atau mengganti produk simulasi mengosongkan hasil. Reset tidak menghapus produk demo lama yang pernah dibuat dari Ringkasan. Histori CSV standar ditujukan untuk data aktual. Jangan mengimpor CSV sintetis melalui fitur tersebut.

## Arsitektur dan pemisahan data

React mengirim SKU dan horizon kepada Express. Kedua endpoint penelitian memerlukan autentikasi. GET /api/forecast/simulation mengirim katalog tanpa deret kuantitas. POST /api/forecast/train-simulation memeriksa mode demo, SKU, dan horizon numerik 7, 14 atau 30. Server membentuk baris tanggal dan jumlah dari salinan statis Fase 4 di backend/src/services/research-simulation.json. Seluruh 18 produk × 364 hari menghasilkan 6.552 observasi. Python menerima deret satu produk saja dan mengembalikan prediksi, evaluasi, serta kontribusi fitur.

Jalur penelitian tidak menulis ke MongoDB. Jalur workspace memeriksa kepemilikan produk, menolak histori campuran aktual dan sintetis, lalu menyimpan hasil pada ForecastRun. Hasil lama perlu dilatih ulang untuk memunculkan TreeSHAP. Aplikasi lengkap tetap membutuhkan MongoDB untuk akun dan transaksi.

## Metode untuk Bab III

Target regresi adalah unit penjualan harian per produk. Tanggal harus unik dan berurutan. Jumlah harus terhingga dan nonnegatif. Histori memiliki 90–1.800 hari lengkap. Tanggal yang hilang tidak otomatis diganti nol. Empat belas hari awal membentuk fitur historis. Dari baris yang tersisa, 80% pertama digunakan untuk pengembangan model dan sisanya untuk pengujian kronologis.

Kandidat memanfaatkan kalender, penjualan hari sebelumnya, lag mingguan, rata-rata bergerak, variasi harian, tren linear dan indikator frekuensi penjualan sesuai konfigurasi. Fitur kalender tahunan dibatasi pada histori pelatihan minimal 730 hari. Bila setidaknya separuh hari latih bernilai nol, kandidat galat absolut dinonaktifkan. Pemilihan menggunakan MAE terendah dari dua atau tiga blok validasi kronologis di dalam data pengembangan. Rincian parameter dan eksperimen tersedia di [metode Fase 3–4](README.md).

Evaluasi satu langkah menggunakan histori yang diketahui hingga hari sebelumnya. Evaluasi horizon mengulang prediksi secara rekursif dalam blok uji utuh tanpa membaca nilai aktual di dalam blok. Pembanding mingguan mengulang tujuh hari terakhir. Hanya blok lengkap yang dihitung. Jika blok tidak cukup, evaluasi horizon ditandai belum tersedia. Model terpilih dilatih kembali pada seluruh histori untuk menghasilkan ramalan masa depan.

MAE adalah rata-rata nilai absolut galat harian. RMSE adalah akar dari rata-rata kuadrat galat. Keduanya menggunakan satuan unit per hari. MAPE hanya memakai hari dengan penjualan positif. WAPE membagi jumlah galat absolut dengan jumlah penjualan. Persentase tanpa penyebut valid ditampilkan sebagai tanda pisah. Perubahan rata-rata membandingkan estimasi harian dengan rata-rata periode historis terakhir sepanjang horizon. Jika pembanding nol, persentase tidak dihitung.

## Studi kasus untuk Bab IV

Pengukuran melalui API lokal dengan XGBoost CPU 3.4.1 pada SIM-17, Botol minum. Histori 364 hari memuat 118 hari tanpa penjualan. Model galat absolut terpilih untuk ketiga horizon. Total adalah jumlah estimasi harian setelah pembulatan satu desimal.

| Horizon | Total unit | Hari uji | MAE XGBoost | MAE mingguan | RMSE XGBoost | Waktu API lokal |
|---|---:|---:|---:|---:|---:|---:|
| 7 hari | 24,3 | 70 | 4,62 | 6,69 | 9,83 | 2,544 detik |
| 14 hari | 47,0 | 70 | 4,58 | 6,13 | 9,80 | 2,307 detik |
| 30 hari | 101,8 | 60 | 4,74 | 5,30 | 10,26 | 2,365 detik |

Setiap waktu berasal dari satu permintaan HTTP lokal termasuk startup Python. Angka ini tidak mengukur beban banyak pengguna. Horizon 30 hari hanya memuat dua blok lengkap. Perbandingan angka antarhorizon perlu memperhatikan perbedaan hari uji. Hasil ini memakai seluruh histori satu SKU dan protokol evaluasi internal. Hasil 108 skenario Fase 4 memakai beberapa panjang histori dan 12 SKU uji terpisah.

### Cara membaca prediksi 21 Desember 2026

TreeSHAP menghitung kontribusi bertanda pada setiap input harian model akhir. Nilai dasar pohon sebesar 3,481 unit ditambah kontribusi bersih sekitar 0,679 unit menghasilkan 4,160 unit. Aplikasi menampilkan 4,2 unit. Hari dalam minggu menyumbang sekitar +0,880 unit, sedangkan rata-rata saat produk terjual menyumbang −0,561 unit. Fitur lain turut dihitung. Gain menunjukkan kepentingan relatif fitur pada keseluruhan pohon. TreeSHAP menguraikan satu prediksi tertentu.

Model tren menjelaskan pohon residual dan menambahkan tren linear secara terpisah. Jumlah nilai dasar, tren, dan seluruh kontribusi menghasilkan nilai mentah. Sistem membatasi hasil ke rentang nol hingga nilai terbesar antara 500 dan tiga kali maksimum histori, kemudian membulatkannya. Pada hari lanjutan, input dapat berasal dari estimasi hari sebelumnya. Kontribusi tersebut tidak membuktikan sebab-akibat.

### Perkiraan stok

Stok fiktif ditentukan dari total penjualan 28 hari terakhir dibagi empat, dibulatkan ke atas dengan minimum lima unit. SIM-17 memiliki stok asumsi 38 unit. Estimasi tujuh hari 24,3 unit dibulatkan menjadi kebutuhan 25 unit, sehingga tambahan stok nol. Estimasi 14 hari 47 unit memberi selisih sembilan unit. Rumusnya maksimum antara nol dan kebutuhan dibulatkan dikurangi stok. Perhitungan belum memasukkan waktu pengiriman, stok pengaman, dan pesanan berjalan. Tidak ada pembelian otomatis.

## Pengujian dan batas kesimpulan

| Pemeriksaan | Kriteria |
|---|---|
| Regresi model | Prediksi dengan dan tanpa pelacakan kontribusi identik untuk kelima kandidat |
| TreeSHAP | Jumlah kontribusi, nilai dasar dan tren merekonstruksi keluaran mentah dengan toleransi 0,0001 |
| Data | 18 SKU unik, 364 hari berurutan per SKU, kuantitas nonnegatif |
| API | Akses tanpa autentikasi ditolak, mode nonaktif menolak pelatihan, SKU dan horizon divalidasi |
| Isolasi | Simulasi tidak menambah Product, Sale, DailySale, atau ForecastRun |
| Antarmuka | Pilih SKU, latih, ubah tanggal, reset, kembali ke workspace tanpa luapan horizontal |

Jalankan dari akar repositori dengan dependensi Python, pytest dan dependensi aplikasi terpasang.

```powershell
python -m unittest discover -s backend/tests -p "test_*.py"
python -m pytest tests/test_forecast.py -q
npm --prefix backend run check
npm --prefix backend test
npm --prefix frontend run build
npm --prefix frontend run test:e2e -- forecast-research.spec.js
```

Pengujian integrasi memerlukan TEST_MONGO_URI menuju replica set lokal terisolasi. Pengujian browser memerlukan Chromium Playwright dan backend uji lokal dengan mode demo aktif. Tes browser membuat akun uji, sehingga jalankan pada basis data pengujian.

## Kesimpulan dan batas penelitian untuk Bab V

Pada contoh Botol minum, MAE model lebih rendah dibanding pembanding mingguan pada tiga horizon. RMSE yang lebih tinggi daripada MAE menunjukkan adanya galat harian yang relatif besar. Pada horizon tujuh hari, MAPE mencapai 135,78% pada 51 hari positif. Temuan tersebut mendukung penggunaan beberapa metrik sekaligus dan kehati-hatian dalam memperkirakan kebutuhan stok. Pengujian ini belum mengukur akurasi penjualan UMKM Indonesia. Validasi lapangan memerlukan histori usaha yang mewakili kondisi operasional, termasuk musim, promosi dan kehabisan stok.

## Referensi

- Chen, D. (2015). [Online Retail](https://doi.org/10.24432/C5BW33). UCI Machine Learning Repository. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Salestra mengadaptasi pola penjualan melalui pengambilan sampel blok mingguan, pembatasan kuantitas, perubahan skala, identitas produk, harga dan tanggal. Detail tersedia di [README](README.md).
- Lundberg, S. M., & Lee, S.-I. (2017). [A Unified Approach to Interpreting Model Predictions](https://proceedings.neurips.cc/paper/2017/hash/8a20a8621978632d76c43dfd28b67767-Abstract.html). NeurIPS.
- XGBoost. [Booster.predict](https://xgboost.readthedocs.io/en/stable/python/python_api.html#xgboost.Booster.predict). Parameter pred_contribs digunakan dengan approx_contribs dinonaktifkan.
