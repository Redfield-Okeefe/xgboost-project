# Arsitektur dan API

## Komponen

- React frontend: localhost:5173.
- Express.js backend: localhost:5000; semua endpoint kecuali /api/health dan /api/auth memakai JWT.
- MongoDB: koleksi `users`, `products`, `sales`, `dailysales`, `forecastruns`.
- Python: backend melakukan `spawn(PYTHON_BIN, [backend/ml/forecast.py])`, mengirim JSON melalui stdin dan menerima JSON stdout. Proses training/prediksi terjadi di Python XGBoost, bukan hasil angka acak.

## API utama

| Metode | Endpoint | Keterangan |
|---|---|---|
| POST | `/api/auth/register` | Daftar pengguna (`name,email,password`) |
| POST | `/api/auth/login` | Login (`email,password`) |
| GET | `/api/auth/me` | Profile user |
| GET | `/api/products` | Data produk milik user |
| POST | `/api/products` | Tambah produk |
| PATCH | `/api/products/:id` | Perbarui produk |
| DELETE | `/api/products/:id` | Hapus produk tanpa riwayat |
| GET | `/api/sales` | Riwayat transaksi, opsi limit/from/to |
| POST | `/api/sales` | Catat penjualan (`productId,quantity`) |
| GET | `/api/sales/export.csv` | Ekspor transaksi individual |
| GET | `/api/analytics/summary` | KPI 30 hari dan transaksi terakhir |
| GET | `/api/analytics/trend?days=30` | Tren penjualan 30/90/180 hari |
| GET | `/api/analytics/top-products` | Enam produk terlaris |
| GET | `/api/analytics/daily.csv` | Dataset historis harian |
| GET | `/api/demo/status` | Ketersediaan dan status data demo |
| POST | `/api/demo/seed` | Seed sintetis (DEMO_MODE=true, akun baru) |
| POST | `/api/forecast/train` | Train model Python, return metrics + forecast |
| GET | `/api/forecast/latest?productId=...` | Hasil prediksi tersimpan terakhir |
| GET | `/api/health` | Koneksi API dan MongoDB |

## Contoh pemanggilan prediksi

Headers: `Authorization: Bearer <jwt>` dan `Content-Type: application/json`.

```json
{"productId":"OBJECT_ID_PRODUK","horizon":7}
```

Respons memuat `metrics.mape`, `metrics.mae`, `metrics.excludedZeros`, `testPreview`, `history`, `predictions`, `trainedRows`, dan `lastDataDate`.

## Proses bisnis penjualan

1. Pengguna memilih produk dan kuantitas.
2. Backend memvalidasi jumlah stok yang tersedia dan mengurangi stok secara kondisional.
3. Backend mencatat dokumen penjualan dan mengagregasi penjualan ke `DailySale`.
4. Dashboard membaca agregasi harian, laporan membaca riwayat, dan modul prediksi membaca `DailySale` untuk produk terpilih.

**Batasan**: multi-document transaction MongoDB belum diterapkan. Untuk kelayakan produksi, gunakan replica-set transactions, idempotency keys, rekonsiliasi otomatis, dan audit log yang menyeluruh.

## Perhatian terhadap tanggal

Tanggal agregasi `DailySale` mengikuti zona waktu **Asia/Jakarta**. Tanggal dan jam transaksi individual (`soldAt`) disimpan sebagai waktu UTC pada MongoDB. Jadwal toko, hari libur, dan pergantian zona waktu bila sistem berkembang ke luar Indonesia perlu ditangani secara eksplisit.
