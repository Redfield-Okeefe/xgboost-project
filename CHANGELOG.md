# Changelog development

## 21 Desember 2026 — Salestra Research Fase 5 dan audit akhir

- Dataset penelitian terpisah: 18 produk × 364 hari, katalog read-only, model XGBoost dan TreeSHAP per tanggal.
- Audit ulang 54 kombinasi produk/horizon, 918 estimasi harian; perbandingan holdout kronologis terhadap seasonal naive. Hasil terperinci ada pada research/validation-audit-2026-12-21.json.
- Validasi input Python lebih ketat untuk format tanggal, boolean, serta horizon non-integer; validasi permintaan workspace juga menolak tipe yang tidak sesuai. Regresi Python kini mencakup tes backend/tests pada CI.
- Ringkasan mendukung tren pendapatan 365 hari; laporan mendukung 10–100 baris, nomor urut lintas halaman dan navigasi numerik. Chevron sidebar tanpa garis kotak.
- README ditata ulang dan dokumen FORECAST_VALIDATION diperbarui.

## Auth interaction refinement

- Registration opens in a responsive native dialog over the login page.
- Registration validates password confirmation and never stores the registration response token.
- Success returns to login with email prefilled and password cleared; explicit login is required.
- Browser regression covers cancel, validation, registration without session, and subsequent login across six viewports.

## Fase 4A — Interaction polish & final regression

- Lightweight CSS motion, skeleton dashboard, native accessible dialog, logout confirmation and unsaved product edits.
- Inline form validation and stricter server-side inputs; session expiration handling, retry and pending locks.
- Extended browser regression across six viewport sizes and negative API cases.

## Fase 3C — Retail Workspace

- Rebrand Salestra, responsive navigation, accessible confirmations, consistent tokens and layouts.
- Report filters and pagination server-side, filtered CSV export; historical import in separate tab.
- Browser regression with isolated CI MongoDB and screenshots at six viewport sizes.

## Fase 3B — Import histori CSV

- Template, preview server-side, validasi format dan konfirmasi penyimpanan atomik.
- Duplikasi identik dilewati setelah preview baru; konflik tidak ditimpa; SKU terisolasi per akun dan produk demo ditolak.
- Sumber CSV ditandai di data harian dan prediksi; stok serta invoice tidak diubah.
- Prediksi histori impor menolak tanggal kosong dan mengecualikan hari berjalan. Tes parser dan regression API ditambahkan.

## Fase 3A — Forecast validation

- Menambahkan backtest rekursif sesuai horizon 7/14/30 hari dan baseline mingguan pada blok holdout yang sama.
- Memisahkan metrik satu langkah dan horizon pada halaman prediksi; menampilkan sumber data dan keterbatasan holdout.
- Mencegah hasil produk lama menimpa hasil produk yang dipilih, dan menambah tes Python serta integrasi API.

## Local + Atlas regression — 16 Desember 2026

- Mengarahkan setup Windows ke cluster Atlas Salestra dan database salestra_dev.
- Menambahkan script setup lokal yang mempertahankan .env serta smoke check read-only.
- Backend development mendengarkan loopback; production container tetap 0.0.0.0.
- Menambah regresi API sesuai baseline video, laporan, ekspor dan isolasi akun; database tes wajib lokal.
- Deployment cloud ditunda; prototype tidak diubah.

## 1.0.0 — Draf pertama (5 November 2026)

- Membuat implementasi orisinal mengikuti arsitektur teknologi P.I.R.E.
- Menambahkan React frontend (login, dashboard, produk, transaksi, laporan, prediksi, pengaturan).
- Menambahkan API Express.js dan model MongoDB untuk penjualan dan stok.
- Menambahkan generator dataset sintetis 2023–2026 berbasis seed deterministik.
- Mengembangkan Python XGBRegressor untuk prediksi volume unit/hari.
- Menambahkan evaluasi MAPE/MAE dan 4 uji otomatis pada model.
- Menambahkan petunjuk Windows, dokumentasi API, dan pemetaan BAB III.

## Berikutnya

- Verifikasi `npm install` serta `npm run build` pada komputer Windows.
- Uji API dengan MongoDB aktif dan perbaiki temuan integrasi.
- Penguatan konsistensi transaksi dengan MongoDB ACID replica set.
- Audit ketentuan pemanfaatan kode P.I.R.E. jika ingin memodifikasi repository aslinya.
- Pembuatan diagram BAB III setelah fitur stabil.

