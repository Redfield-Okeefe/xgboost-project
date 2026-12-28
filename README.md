# Salestra

Sistem informasi penjualan berbasis web untuk prediksi penjualan UMKM menggunakan **XGBoost**. Dikembangkan sebagai proyek akademik Sistem Informasi, dengan aplikasi web operasional lokal dan lingkungan simulasi penelitian terpisah.

[![Backend integration](https://github.com/Redfield-Okeefe/xgboost-project/actions/workflows/backend-ci.yml/badge.svg?branch=main)](https://github.com/Redfield-Okeefe/xgboost-project/actions/workflows/backend-ci.yml)
[![XGBoost testing lab](https://github.com/Redfield-Okeefe/xgboost-project/actions/workflows/testing-lab.yml/badge.svg?branch=main)](https://github.com/Redfield-Okeefe/xgboost-project/actions/workflows/testing-lab.yml)

**Status pengembangan:** XGBoost konfigurasi tunggal (salestra-xgb-single-v1), interpretasi TreeSHAP, audit ulang validasi, dan penyempurnaan workspace React. Frontend tersedia di Cloudflare, backend Express/Python di Uppcoder, dan MongoDB Atlas `salestra_dev` digunakan bersama untuk lokal dan cloud. Pengembangan lokal tetap didukung.

**Deployment:** [Buka Salestra](https://xgboost-project.salestra.workers.dev/) · [API health](https://xgboost-project.salestra.workers.dev/api/health) · [Panduan cloud](docs/cloud-deployment.md). Frontend dideploy otomatis dari branch `main`; pembaruan backend Uppcoder terpisah.

> Dataset demonstrasi bersifat sintetis. Hasil penelitian tidak diklaim sebagai akurasi pada UMKM nyata atau jaminan penjualan di masa depan.

## Fitur utama

| Modul | Kemampuan |
| --- | --- |
| Akun | Registrasi, login JWT, password bcrypt, isolasi data tiap akun, konfirmasi keluar |
| Ringkasan | KPI 30 hari, tren pendapatan 30/90/180/365 hari, produk terlaris dan stok menipis |
| Produk & stok | CRUD, SKU, normalisasi nama unik, peringatan stok dan validasi input |
| Transaksi | Pencatatan satu produk per invoice, validasi stok, pengurangan stok dan agregasi harian atomik |
| Laporan | Filter invoice/produk, tanggal dan sumber; nomor urut global; pagination server-side 10–100 transaksi; ekspor CSV |
| Histori harian | Impor CSV dengan preview, pemeriksaan konflik dan konfirmasi; tidak membuat invoice atau mengubah stok |
| Prediksi | XGBoost untuk estimasi unit penjualan per produk, 7/14/30 hari; evaluasi kronologis dan baseline mingguan |
| Interpretasi | Satu konfigurasi XGBoost, MAE/RMSE/MAPE/WAPE, feature importance, kontribusi TreeSHAP per hari, estimasi sederhana kebutuhan stok |
| Simulasi | Seed workspace 90/180/365 hari serta katalog penelitian terpisah 18 produk × 364 hari |
| Pengalaman pengguna | Light/dark mode, Inter Variable, kontrol form dan kalender, animasi ringan, sidebar desktop tanpa border, timeout 15 menit |

## Teknologi dan arsitektur

| Lapisan | Teknologi |
| --- | --- |
| Frontend | React 19, Vite 7, React Router 7, TanStack Query 5, Recharts |
| Form & UI | React Hook Form, Zod, Radix Select/Popover, React DayPicker, Lucide, CSS |
| Backend | Node.js, Express 5, Mongoose 9, JWT, bcryptjs, Helmet |
| Basis data | MongoDB Atlas (replica set), MongoDB lokal terisolasi untuk tes |
| Machine learning | Python 3.12, XGBoost 3.x, NumPy, pandas, scikit-learn |
| Pengujian | pytest, Node test runner, Playwright, GitHub Actions |
| Salestra Lab (opsional) | Python/Streamlit, WPF Windows x64, WebView2/browser automation |

```mermaid
flowchart LR
    A["React / Vite"] <-->|"REST API"| B["Express.js"]
    B <-->|"Mongoose"| C[("MongoDB Atlas")]
    B -->|"JSON stdin"| D["Python XGBRegressor"]
    D -->|"JSON stdout"| B
    E["Dataset simulasi penelitian"] --> B
```

API memilih histori milik pengguna, memvalidasi input, lalu menjalankan Python sebagai proses lokal. XGBoost tidak membutuhkan layanan AI eksternal atau API key. Data cache frontend dikelola TanStack Query berdasarkan filter, halaman, dan ukuran data; cache dipisah berdasarkan sesi. Grafik hanya mengambil periode yang dipilih; laporan tidak mengunduh seluruh transaksi untuk setiap halaman.

## Menjalankan Salestra di Windows

### Persyaratan

- Git, VS Code, Node.js **20.19+** (22 direkomendasikan), npm dan Python **3.12**.
- Cluster MongoDB Atlas dengan database user yang mempunyai izin read/write dan IP Access List yang sesuai.
- Docker hanya untuk pengujian integrasi terisolasi, bukan untuk penggunaan normal.

### 1. Ambil repository

Instalasi baru:

```powershell
git clone https://github.com/Redfield-Okeefe/xgboost-project.git
cd xgboost-project
```

Jika repository sudah ada, jalankan dari folder utama Salestra:

```powershell
git switch main
git pull --ff-only origin main
```

### 2. Backend dan Python

Dari root project, buka terminal pertama:

```powershell
cd backend
npm install
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r ml\requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Edit `backend/.env` (jangan timpa konfigurasi lama). Gunakan URI Atlas milik Anda, URL-encode karakter khusus pada password, dan isi secret JWT acak minimal 32 karakter.

```dotenv
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/salestra_dev?retryWrites=true&w=majority
MONGO_DB_NAME=salestra_dev
JWT_SECRET=GANTI_DENGAN_SECRET_ACAK_MINIMAL_32_KARAKTER
FRONTEND_URL=http://localhost:5173,http://127.0.0.1:5173
PYTHON_BIN=.venv/Scripts/python.exe
DEMO_MODE=true
```

Jangan commit file `.env`, password, atau token. Tambahkan IP publik Anda secara manual pada Atlas Network Access atau gunakan mekanisme otomatis berikut.

#### Sinkronisasi IP Atlas otomatis (opsional)

Pasang [MongoDB Atlas CLI](https://www.mongodb.com/docs/atlas/cli/current/install-atlas-cli/), buka ulang terminal, dan login dengan akun yang berhak mengelola Network Access pada project Atlas:

```powershell
atlas --version
atlas auth login --authType UserAccount --profile salestra --output plaintext
```

Tambahkan ke file `backend/.env`:

```dotenv
ATLAS_AUTO_IP=true
ATLAS_PROJECT_ID=YOUR_ATLAS_PROJECT_ID
ATLAS_CLI_PROFILE=salestra
```

Setiap `npm run dev`, predev memeriksa IP publik saat ini dan menambahkan akses sementara 24 jam jika dibutuhkan. Entri lama tidak dihapus. Tidak membuka `0.0.0.0/0`. Uji dengan `npm run atlas:sync`. Jika IP berubah saat backend sudah berjalan, hentikan dan jalankan ulang perintah dev. Untuk Network Access manual, set `ATLAS_AUTO_IP=false`.

```powershell
npm run dev
```

Backend siap ketika muncul `Python/XGBoost ready`, `MongoDB ready`, dan `Salestra API ready`. Periksa [API health](http://127.0.0.1:5000/api/health) (port 5000).

### 3. Frontend React

Buka terminal kedua dari root project:

```powershell
cd frontend
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Pastikan `frontend/.env` berisi `VITE_API_URL=http://127.0.0.1:5000/api`, lalu buka **http://localhost:5173**.

Panduan lebih lengkap: [Local Atlas & regression](docs/LOCAL_ATLAS_REGRESSION.md).

## Mencoba fitur prediksi

1. Daftar dan login dengan akun pengujian.
2. Pada **Ringkasan**, dengan `DEMO_MODE=true`, muat simulasi 90/180/365 hari. Dataset retail berisi maksimal 10 produk baru; nama/SKU bentrok tidak ditambahkan. Perpanjangan histori ke belakang menjaga stok, harga, dan penjualan yang sudah ada. Hari tanpa penjualan tidak membuat invoice.
3. Buka **Prediksi**, pilih produk workspace dan horizon 7, 14, atau 30 hari, lalu klik **Latih & Prediksi**.
4. Untuk demonstrasi penelitian tanpa mengubah data penjualan: buka **Prediksi → Simulasi penelitian**. Pilih salah satu dari 18 SKU, jalankan prediksi, dan lihat kontribusi fitur pada tanggal yang dipilih.
5. Lihat evaluasi horizon, pembanding mingguan, kualitas histori, dan perkiraan kebutuhan stok. Hasil workspace disimpan pada `ForecastRun`; hasil simulasi penelitian hanya berada di memori halaman.

Data workspace berasal dari transaksi atau impor histori harian. Impor CSV standar ditujukan untuk data aktual, memakai header `date,sku,quantity,revenue`. Jangan mengimpor CSV data penelitian sebagai histori aktual. Lihat [panduan impor historis](docs/HISTORY_IMPORT.md).

## Cara kerja XGBoost

Target model adalah **jumlah unit terjual per produk per hari**, bukan omzet rupiah.

1. Validasi 90–1.800 hari lengkap, tanggal YYYY-MM-DD unik dan berurutan, serta kuantitas nonnegatif dan terhingga. Hari berjalan dikecualikan pada workspace. Histori aktual dan simulasi tidak boleh dicampur dalam satu pelatihan.
2. Bentuk fitur kalender dan penjualan sebelumnya: lag 1/7/14 hari, rolling mean, variasi, lag 21/28, proporsi nol, median dan interval sejak penjualan. Fitur bulan/day-of-year hanya diaktifkan jika bagian pelatihan mencakup minimal 730 hari.
3. Setelah warmup 14 hari, pisahkan 80% awal untuk pelatihan dan 20% akhir untuk holdout kronologis. Gunakan satu konfigurasi tetap XGBRegressor: 100 pohon, kedalaman 1, learning rate 0,07, min_child_weight 4, lambda 5, subsample 0,85, colsample_bytree 0,9 dan squared error. Parameter dipilih sekali pada data pengembangan terpisah; tidak ada pemilihan kandidat ketika pengguna menjalankan prediksi.
4. Uji model pada blok holdout lengkap sepanjang horizon yang diminta, menggunakan prediksi rekursif dan pembanding seasonal naive lag 7 pada tanggal yang sama. Jika blok tidak cukup, metrik horizon tidak dibuat-buat.
5. Latih ulang konfigurasi tetap pada seluruh histori, hitung prediksi rekursif mulai sehari setelah tanggal terakhir dan kontribusi TreeSHAP. Prediksi nonnegatif, dibatasi maksimum kebijakan model, dan ditampilkan dengan pembulatan satu desimal.

MAE dan RMSE menggunakan unit/hari. MAPE memakai hari aktual positif saja; WAPE tidak didefinisikan jika total aktual nol. Metrik one-step memakai aktual sampai hari sebelumnya dan berbeda dari metrik rekursif horizon. Gain menunjukkan kepentingan fitur global; TreeSHAP menjelaskan kontribusi terhadap satu hasil, bukan hubungan sebab-akibat.

### Evaluasi konfigurasi tunggal — 28 Desember 2026

Empat profil pengembangan dengan fitur gabungan diuji pada enam SKU tuning dan pola sintetis seed 11/42. Satu profil tetap dipilih berdasarkan rata-rata MAE ternormalisasi dengan bobot sama untuk kelompok ritel dan pola buatan. Evaluasi sesudah penguncian parameter memakai 12 SKU penelitian lain (pernah digunakan di penelitian F5) dan pola sintetis seed 73/109; total 144 kasus 7/14/30 hari.

| Model | Rata-rata MAE (unit/hari) |
| --- | ---: |
| XGBoost konfigurasi tunggal | 4,3807 |
| F5 (arsip lima kandidat) | 3,7713 |
| Seasonal naive (lag 7) | 5,6374 |

Model tunggal unggul atas baseline pada 90/144 kasus, tetapi tidak meningkatkan MAE rata-rata terhadap versi lima kandidat. Rilis ini memprioritaskan konsistensi konfigurasi dan kesederhanaan antarmuka; bukan klaim akurasi meningkat. Audit holdout terpisah 54/54 kasus selesai (31/54 unggul atas baseline); pada horizon 30 hari MAE rata-rata model 4,0972, lebih tinggi daripada baseline 3,7567. Seluruh data evaluasi sintetis. Lihat [pemilihan pengembangan](research/single-model-development-2026-12-28.json) dan [hasil evaluasi per kasus](research/single-model-evaluation-2026-12-28.json) dan [audit holdout](research/single-model-holdout-2026-12-28.json). Hasil prediksi yang disimpan sebelum pembaruan tetap ditandai sebagai versi sebelumnya sampai dilatih ulang.

### Arsip audit versi lima kandidat — 21 Desember 2026

Data penelitian: 18 produk fiktif, 364 hari (22 Desember 2025–20 Desember 2026), 6.552 observasi. Pola disintesis dari dataset [Online Retail UCI](https://doi.org/10.24432/C5BW33), bukan transaksi UMKM Indonesia.

| Horizon | Kasus | Hari uji per SKU | Rata-rata MAE XGBoost | Rata-rata MAE baseline | XGBoost lebih baik |
| --- | ---: | ---: | ---: | ---: | ---: |
| 7 hari | 18 | 70 | 3,3633 | 4,5517 | 15/18 |
| 14 hari | 18 | 70 | 3,2417 | 4,7761 | 14/18 |
| 30 hari | 18 | 60 | 3,2422 | 3,7567 | 10/18 |

Versi lama salestra-f5: 54/54 skenario berhasil dijalankan dengan XGBoost 3.4.1; 918 prediksi harian dan kontribusi fitur diverifikasi. Model memiliki MAE lebih rendah pada 39 kasus dan lebih tinggi pada 15 kasus. Ini adalah **audit holdout internal** per SKU, bukan set eksternal baru atau persentase akurasi. Rata-rata memberi bobot sama per SKU pada MAE yang dilaporkan; horizon berbeda mempunyai jumlah hari uji berbeda.

Dokumentasi dan bukti:
- [Validasi XGBoost terkini](docs/FORECAST_VALIDATION.md) · [arsip audit F5 per SKU (JSON)](research/validation-audit-2026-12-21.json)
- [Fase 3–4: metode dataset, tuning dan 108 evaluasi eksternal simulasi](research/README.md)
- [Fase 5: TreeSHAP, demonstrasi dan studi kasus Bab IV](research/FASE-5.md)

## Pengujian mandiri

Dari root project (setelah instalasi backend dan frontend):

```powershell
.\backend\.venv\Scripts\python.exe -m pip install pytest
.\backend\.venv\Scripts\python.exe -m pytest tests/test_forecast.py backend/tests -q
.\backend\.venv\Scripts\python.exe -m backend.tests.audit_research
npm --prefix backend run check
npm --prefix frontend run build
```

Untuk tes API yang benar-benar terhubung dengan MongoDB, jalankan replica set **uji lokal**, bukan Atlas:

```powershell
docker compose -f docker-compose.dev.yml up -d --wait
$env:TEST_MONGO_URI='mongodb://127.0.0.1:27018/?replicaSet=rs0&directConnection=true'
$env:PYTHON_BIN='.venv/Scripts/python.exe'
npm --prefix backend test
Remove-Item Env:TEST_MONGO_URI, Env:PYTHON_BIN
docker compose -f docker-compose.dev.yml down
```

Integration test memakai database sementara acak dan menolak URI non-local. Playwright menjalankan regresi browser pada database pengujian. Lihat [GitHub Actions](https://github.com/Redfield-Okeefe/xgboost-project/actions) untuk status terbaru dan bukti tes.

## Salestra Lab (opsional)

Aplikasi terpisah untuk menjelajah web dan menguji model yang sama tanpa mengubah penjualan asli dalam mode simulasi. Tidak wajib diinstal untuk menjalankan Salestra.

- Windows x64: [Salestra Windows desktop](https://github.com/Redfield-Okeefe/xgboost-project/actions/workflows/desktop.yml) → build yang lulus → artefak **SalestraLab-Windows-x64**. Ekstrak penuh, jalankan `SalestraLab.exe`, dan pilih folder proyek Salestra. Paket belum ditandatangani; gunakan artefak dari repository yang tepercaya. Lihat [panduan Lab](desktop/BACA-DULU.txt).
- Mode simulasi browser memakai frontend asli dan API mock, sedangkan mode API lokal membutuhkan akun dan database uji. Mode API lokal dapat menyimpan hasil prediksi ke database uji.
- Eksperimen model: cepat 6 skenario, lengkap 162 skenario, kustom, dan impor CSV satu produk `date,quantity`. Perubahan biasa React/Python pada folder proyek terpilih tidak memerlukan kompilasi ulang Lab.

Alternatif CLI dari root:

```powershell
py -3.12 -m venv .venv-lab
.\.venv-lab\Scripts\python.exe -m pip install -r testing_lab\requirements.txt
.\.venv-lab\Scripts\python.exe -m testing_lab --quick
.\.venv-lab\Scripts\python.exe -m streamlit run testing_lab/app.py --server.address 127.0.0.1
```

## Struktur repository

```text
xgboost-project/
├── frontend/        # React, komponen dan halaman, Playwright
├── backend/
│   ├── src/         # API Express, model MongoDB, validasi
│   ├── ml/          # XGBoost dan dependensi Python
│   └── tests/       # Integrasi API, regresi ML, audit dataset penelitian
├── testing_lab/     # Mesin eksperimen Python dan Streamlit
├── desktop/         # Salestra Lab Windows
├── research/        # Metodologi dan bukti eksperimen
├── docs/            # Dokumentasi teknis dan laporan akademik
├── tests/           # Tes model dan Lab
└── .github/workflows/
```

## Batasan dan catatan keamanan

- Salestra merupakan proyek akademik, bukan POS siap produksi. Satu invoice berisi satu produk; tidak ada pembayaran, pajak, multi-cabang, atau pemesanan stok otomatis.
- Histori yang kosong harus dilengkapi sesuai data yang diketahui; nol bukan pengganti catatan hilang. Prediksi dimulai setelah tanggal historis terakhir, bukan otomatis hari ini.
- Perkiraan stok tidak memasukkan lead time, stok pengaman, pesanan berjalan, atau kejadian luar biasa. Data simulasi belum memvalidasi efektivitas model pada usaha aktual.
- JWT disimpan di browser, berlaku delapan jam; timeout UI 15 menit (peringatan pada menit 14) bukan pencabutan token server. Deployment produksi memerlukan penguatan sesi, audit, backup, dan pengamanan data.
- Gunakan `DEMO_MODE=false` bila aplikasi dipublikasikan. Jangan hubungkan tes otomatis ke database produksi. Backend membatasi satu proses forecast aktif dan waktu proses Python 90 detik.
- Hasil model dapat bervariasi menurut data, versi library, dan perangkat. Model tunggal tidak selalu unggul dari baseline dan pada simulasi ini MAE rata-ratanya lebih tinggi dari F5.

## Dokumentasi dan lisensi

- [Arsitektur & endpoint API](docs/ARSITEKTUR_DAN_API.md) · [Pemetaan Bab III](docs/PEMETAAN_BAB_III.md) · [Checklist pengujian](docs/TESTING_CHECKLIST.md)
- [Changelog](CHANGELOG.md) · [Sumber & lisensi](docs/SUMBER_DAN_LISENSI.md) · [MIT License](LICENSE)

Kode Salestra dikembangkan secara orisinal dengan [P.I.R.E.](https://github.com/ReshDeen/perishable-inventory-risk-engine) sebagai referensi arsitektur, bukan salinan atau fork source code tersebut. Lisensi MIT berlaku untuk kode orisinal Salestra; dependensi dan dataset memiliki lisensi masing-masing. Dataset penelitian mengadaptasi Online Retail UCI (CC BY 4.0); detail transformasi dan asumsi tersedia di folder `research`.
