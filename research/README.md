# Salestra · Fase 3 dan 4

> Arsip Fase 3–4. Produksi sekarang menggunakan satu konfigurasi tetap; lihat [validasi terbaru](../docs/FORECAST_VALIDATION.md).

## Data dan batas penggunaan

Data simulasi fiktif untuk penelitian perangkat lunak. Tidak ada data UMKM atau identitas pelanggan dalam keluaran. Sumber kalibrasi adalah Chen, D. (2015). [Online Retail](https://doi.org/10.24432/C5BW33), UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Pengolahan dan sintesis oleh proyek Salestra. Sumber menggambarkan ritel daring Inggris dengan pembeli grosir. Harga rupiah, nama, SKU dan penanggalan baru adalah asumsi simulasi. Polanya tidak mewakili pasar Indonesia.

1. Gunakan 52 minggu penuh, 6 Desember 2010 hingga 4 Desember 2011. Ambil transaksi United Kingdom dengan nomor faktur numerik, lima karakter awal kode berupa digit, harga dan kuantitas positif. Jumlahkan unit per SKU per tanggal. Tersisa 249.611 pasangan SKU–tanggal positif dari 3.877 SKU. Anggap pasangan yang tidak muncul bernilai nol dalam simulasi. Tidak ada transaksi hari Sabtu pada subset ini sehingga toko simulasi dianggap tutup hari Sabtu. Hari tanpa transaksi tidak membuktikan toko asal tutup.
2. Kelompokkan SKU berdasarkan banyak hari aktif dari 364 hari. Rentang 40–85, 120–165 dan 215–295 dipilih untuk mewakili frekuensi jarang, sedang dan sering. Sampel 60 SKU per kelompok tanpa pengembalian. Tiap produk fiktif memakai 10 SKU sumber berbeda, tanpa tumpang tindih antarproduk.
3. Ambil acak 52 blok Senin–Minggu dengan pengembalian dari 520 blok per produk. Batasi kuantitas pada persentil 98 hari positif untuk meredam pembelian grosir. Ambil sampel binomial dengan peluang 0,35, minimal satu jika semula positif. Skala ini asumsi untuk toko lebih kecil. Metode menjaga sebagian pola dalam minggu dan tidak mempertahankan tren tahunan, urutan promosi, atau penyebab stok habis.
4. Seed 20261221. Gunakan tanggal 22 Desember 2025 hingga 20 Desember 2026. Harga tetap per SKU antara Rp4.000 dan Rp60.000. Pendapatan = unit × harga. Model hanya menerima tanggal dan jumlah unit.
5. Data ini untuk pemakaian terpisah. Impor CSV web standar Salestra menandai histori sebagai aktual. Hindari impor ke akun operasional. Gunakan CSV masing-masing produk di Salestra Lab melalui Eksperimen → Impor CSV. Pengujian tunggal di Lab memakai periode terakhir sesuai horizon. Tabel uji di paket mencakup beberapa titik awal sehingga hasilnya dapat berbeda.

## Fase 3

Referensi F2 adalah commit 5b0028deb0eefdbc666c7a458ebe2659f6504e89. Tuning terbatas pada kandidat regularized, kandidat lainnya tetap. Enam SKU simulasi untuk tuning, dua per kelompok. Dua panjang histori 244 dan 304 hari, tiga horizon 7, 14 dan 30 hari, empat profil, total 144 pelatihan. Masing-masing memakai alur pemilihan internal Salestra. Pilih rata-rata MAE terkecil dengan bobot sama per kasus pada enam SKU pengembangan. Tidak melakukan pencarian saat pengguna menjalankan prediksi.

| Profil | Pohon | Kedalaman | Learning rate | Min child weight | Lambda | MAE pengembangan |
|---|---:|---:|---:|---:|---:|---:|
| F2 | 100 | 2 | 0,08 | 3 | 3 | 3,061574 |
| Ringan | 45 | 2 | 0,06 | 6 | 6 | 3,017831 |
| Dangkal | 55 | 1 | 0,08 | 8 | 8 | 3,024656 |
| Sedang | 90 | 3 | 0,045 | 4 | 5 | 3,056323 |

Profil ringan dipilih sebelum evaluasi 12 produk uji. Model produksi juga menggunakan ulang satu array fitur untuk prediksi rekursif. Waktu meliputi pelatihan dan evaluasi Python, tanpa startup Python, HTTP, basis data atau rendering. Waktu paralel bergantung pada mesin.

## Fase 4

Sebanyak 12 SKU uji × 3 panjang histori (274, 304, 334) × 3 horizon (7, 14, 30) menghasilkan 108 pasangan evaluasi F2 dan F3. Pada setiap awal prediksi, latih kembali hanya dengan histori terdahulu. Prediksi seluruh horizon sebelum mengakses kuantitas uji. Pembanding mingguan mengulang tujuh hari terakhir. Ada tumpang tindih tanggal antarhorizon. Jangan menjumlahkan penjualan lintas horizon atau menafsirkan 108 skenario sebagai sampel independen.

MAE adalah rata-rata selisih absolut per hari, RMSE akar rata-rata kuadrat galat, bias adalah rata-rata prediksi dikurangi penjualan simulasi. Satuan ketiganya unit/hari. Ringkasan memberi bobot sama pada setiap skenario. Evaluasi eksternal memakai prediksi yang dibulatkan ke satu desimal seperti keluaran web. MAPE tidak dijadikan ukuran utama karena banyak hari nol.

## Hasil dan keputusan

| Konfigurasi | MAE | RMSE | Bias |
|---|---:|---:|---:|
| F2, acuan | 3,6334 | 6,6732 | −0,7225 |
| ringan_uji, kandidat 45 pohon | 3,7124 | 6,6951 | −0,6248 |
| F3, parameter F2 dengan komputasi dipercepat | 3,6334 | 6,6732 | −0,7225 |

Kandidat ringan memburuk pada produk uji sehingga parameter F2 dipertahankan. Pengujian eksternal ini dipakai untuk keputusan rilis. Evaluasi lebih lanjut setelah perubahan model memerlukan set baru. Prediksi F2 dan F3 sama pada 1.836 baris prediksi harian. MAE pembanding mingguan 5,6461 dan Salestra unggul pada 69 dari 108 kasus. Bias negatif berarti prediksi cenderung terlalu rendah. Sebelas skenario memiliki total penjualan nol. Data sintetis hanya mendukung evaluasi simulasi.

Uji waktu terpisah pada SIM-03, SIM-10 dan SIM-17, histori 334 hari, tiga horizon, dua pengulangan bergantian F2/F3 dan F3/F2. Rata-rata dari 18 pasangan pengukuran turun dari 1,2350 ke 0,9297 detik (24,73%). Angka ini spesifik untuk mesin uji, tidak mengukur waktu respons pengguna.

## Reproduksi

Jalankan dari direktori utama repo dengan riwayat Git lengkap dan dependensi ML serta openpyxl. Gunakan [arsip UCI](https://archive.ics.uci.edu/static/public/352/online+retail.zip) dengan SHA256 f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b. Lingkungan pengujian menggunakan Python 3.12, XGBoost CPU 3.4.1, pandas 2.2.3 dan NumPy 2.3.5.

```powershell
python research/retail_profiles.py online+retail.zip daily.csv
python -m research.phase34 generate data34 daily.csv
python -m research.phase34 tuning data34
python -m research.phase34 uji data34
python -m research.phase34 waktu data34
python -m unittest discover -s backend/tests -p "test_*.py"
```

Jangan commit arsip mentah atau daily.csv. File sementara tersebut tidak dibutuhkan setelah simulasi dibuat.
