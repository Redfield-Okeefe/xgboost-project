# Pemetaan implementasi ke BAB III proposal

| BAB III | Implementasi di project | Status |
|---|---|---|
| 3.1 Pendekatan dan tahapan | `README.md`, pengembangan modular, checklist dan changelog | Rancangan tercantum |
| 3.2 Objek dan sumber data | `backend/src/routes/demo.js` menghasilkan data simulasi 2023-2026 per produk dan tanggal | Implementasi generator dibuat; validasi kualitas data dibutuhkan |
| 3.3 Prototype dan iterasi | Frontend pages + API backend; iterasi pengembangan dapat dicatat di CHANGELOG | Kode awal dibuat; evaluasi pengguna belum dilakukan |
| 3.4 Analisis dan perancangan | React, Express routes, Mongo models, JWT, dashboard, produk, penjualan | Rancangan dan kode awal dibuat |
| 3.5 XGBoost | `backend/ml/forecast.py`: feature engineering, split kronologis, XGBRegressor, recursive forecasting | Python dites otomatis; integrasi penuh butuh database aktif |
| 3.6 Pengujian | `tests/test_forecast.py` dan `docs/TESTING_CHECKLIST.md` | 4 tes Python lulus; black-box end-to-end belum dijalankan |

## Gambar yang ditunda sesuai arahan pengguna

- `[Gambar 3.1]` Alur tahapan penelitian.
- `[Gambar 3.2]` Arsitektur frontend–backend–MongoDB–Python.
- `[Gambar 3.3]` Use case aktor dan fitur.
- `[Gambar 3.4]` Koleksi MongoDB dan relasinya.
- `[Gambar 3.5]` Pipeline data→training→evaluasi→prediksi.

Buat diagram tersebut setelah kebutuhan dan implementasi stabil. Saat itu perbarui BAB III dari rencana menjadi dokumentasi prosedur yang benar-benar dilaksanakan. Jangan mengarang hasil uji atau observasi.
