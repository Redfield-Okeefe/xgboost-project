# SALESTRA — Sistem Informasi Penjualan UMKM + XGBoost

**Pengembangan akademik berbasis React + Express.js + MongoDB + Python XGBoost Regressor.**

> **Penting mengenai fondasi P.I.R.E.:** Arsitektur dan pemilihan teknologi mengikuti referensi publik [P.I.R.E. — Perishable Inventory Risk Engine](https://github.com/ReshDeen/perishable-inventory-risk-engine). Namun, arsip ini berisi **kode baru yang ditulis secara orisinal**, bukan ZIP/fork kode milik penulis P.I.R.E. Repository rujukan yang dapat diperiksa tidak menampilkan berkas lisensi pada halaman utama. Kami tidak menyatakan kepemilikan ataupun hak untuk mendistribusikan kode milik pemilik P.I.R.E. Baca `docs/SUMBER_DAN_LISENSI.md`.

## Fitur yang sudah diimplementasikan

| Modul | Fungsi |
|---|---|
| Login & daftar | Registrasi, login, JWT, hash password bcrypt |
| Dashboard | KPI 30 hari, tren pendapatan, produk terlaris, transaksi terbaru |
| Produk & stok | Tambah, ubah, hapus produk tanpa riwayat, SKU, harga, stok minimum, pencarian |
| Transaksi | Catat penjualan satu produk per transaksi, validasi stok, stok otomatis berkurang |
| Riwayat & laporan | Tabel riwayat, filter tanggal, ekspor CSV transaksi dan data historis harian |
| Data simulasi | Tombol muat data sintetis 180 hari, 6 jenis produk, 1.080 baris historis dan 14 transaksi hari ini |
| Prediksi XGBoost | Python `XGBRegressor` dengan fitur waktu, lag, rolling average, horizon 7/14/30 hari |
| Evaluasi model | Train/test berdasarkan urutan waktu, MAPE untuk target non-nol, MAE seluruh test |
| Settings | Informasi akun, teknologi, dan status koneksi API |

## Persyaratan Windows 11

- **Node.js 20.19+ atau Node.js 22 LTS** beserta npm.
- **Python 3.12** direkomendasikan (Python 3.13 juga dapat digunakan apabila dependensi kompatibel).
- **MongoDB Atlas**: cluster `salestra-cluster`, database `salestra_dev`. Docker hanya diperlukan untuk pengujian regresi terisolasi.
- VS Code, terminal PowerShell, dan koneksi internet untuk memasang dependensi dan mengakses Atlas.

> Instalasi Python XGBoost di Windows mungkin memerlukan Microsoft Visual C++ Redistributable. Lihat dokumentasi XGBoost resmi: https://xgboost.readthedocs.io/en/stable/install.html

## Instalasi langkah demi langkah (PowerShell)

### 1. Clone atau pull repository

```powershell
git switch main
git pull --ff-only origin main
```

Untuk checkout baru, gunakan `git clone https://github.com/Redfield-Okeefe/xgboost-project.git`. Buka root repository di VS Code. Jangan merge branch prototype ke main.

### 2. Gunakan MongoDB Atlas

Cluster `salestra-cluster`, database `salestra_dev`. Database user `salestra_app` memiliki role readWrite pada database tersebut. Tambahkan IP publik jaringan laptop ke Atlas Network Access bila belum tersedia. Jangan membuka akses 0.0.0.0/0. Gunakan password database yang sudah dibuat dan URL-encode karakter khusus. Jangan commit file .env.

Panduan singkat dan script setup: [Local development & regression](docs/LOCAL_ATLAS_REGRESSION.md).

**Opsional: sinkronisasi IP Atlas otomatis saat development.** Jika ISP sering mengganti IP publik, instal [MongoDB Atlas CLI untuk Windows](https://www.mongodb.com/docs/atlas/cli/current/install-atlas-cli/) dan buka ulang PowerShell. Login dengan akun Atlas yang memiliki izin mengelola Network Access pada project Salestra:

```powershell
atlas --version
atlas auth login --authType UserAccount --profile salestra --output plaintext
```

Tambahkan pengaturan berikut pada file `backend/.env` yang sudah ada (jangan mengganti konfigurasi database, JWT, atau Python yang lama). Isi Project ID dari pengaturan project Salestra di Atlas.

```env
ATLAS_AUTO_IP=true
ATLAS_PROJECT_ID=YOUR_ATLAS_PROJECT_ID
ATLAS_CLI_PROFILE=salestra
```

Saat `npm run dev`, npm menjalankan `predev` untuk mendeteksi IPv4 publik, memeriksa IP Access List, mendaftarkan IP baru sebagai akses sementara 24 jam bila perlu, dan memastikan koneksi MongoDB siap. Entri yang sudah ada tidak diubah atau dihapus. Hanya satu IP individual yang ditambahkan, bukan seluruh internet. Tidak ada password akun Atlas atau API key yang disimpan di repository. Jika autentikasi CLI kedaluwarsa, jalankan kembali perintah login di atas.

Untuk menguji sinkronisasi saja, gunakan `npm run atlas:sync` dari folder backend. Jika Atlas CLI tidak tersedia atau sinkronisasi gagal, perbaiki pesan kesalahan sebelum memulai kembali; untuk menggunakan prosedur Network Access manual, set `ATLAS_AUTO_IP=false` pada .env. Otomatisasi ini tidak berjalan pada `npm start` maupun MongoDB lokal, dan dijalankan sekali setiap pemanggilan `npm run dev`, bukan pada setiap restart internal Node watch. Apabila IP berubah ketika backend sudah berjalan, hentikan dengan Ctrl+C lalu jalankan ulang.

### 3. Siapkan Python untuk XGBoost

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r ml\requirements.txt
python -c "import xgboost; print('XGBoost:', xgboost.__version__)"
```

Apabila PowerShell menolak aktivasi skrip, Anda dapat menjalankan `backend\.venv\Scripts\python.exe` secara langsung tanpa aktivasi.

### 4. Instal dan atur backend Express.js

Masih dalam folder `backend`:

```powershell
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Buka file `backend/.env`, isi `MONGO_URI` dengan URI Atlas yang benar dan `MONGO_DB_NAME=salestra_dev`, lalu **ganti `JWT_SECRET`** menjadi teks acak rahasia minimal 32 karakter. Pastikan variabel `PYTHON_BIN` menunjuk ke virtual environment Python yang benar. Pada Windows, Anda dapat mengisinya sebagai:

```env
PYTHON_BIN=.venv/Scripts/python.exe
```

**Catatan:** `PYTHON_BIN` diproses oleh backend relatif terhadap folder `backend`; jalankan backend dari folder itu, seperti pada petunjuk ini.

Jalankan:

```powershell
npm run dev
```

Jika berhasil, API berjalan di **http://localhost:5000**. Cek **http://localhost:5000/api/health** untuk memastikan `database: connected`.

### 5. Jalankan frontend React

Buka **terminal VS Code kedua**, lalu:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Buka **http://localhost:5173** di browser.

### 6. Masuk dan uji data demo

1. Klik **Daftar sekarang** dan buat akun baru. Tidak ada password demo bawaan.
2. Di Dashboard, klik **Muat Data Demo**. Tombol hanya aktif ketika `DEMO_MODE=true` pada backend/.env dan belum ada produk.
3. Lihat grafik dan produk; buka **Transaksi** untuk mencatat penjualan baru.
4. Buka **Prediksi XGBoost**, pilih produk serta horizon **7 hari**, lalu klik **Latih & Prediksi**.
5. Periksa nilai MAPE, MAE, jumlah data uji, dan grafik hasil.
6. Buka **Laporan** untuk ekspor CSV transaksi maupun penjualan harian.

**Penting:** dataset simulasi digunakan khusus demonstrasi dan tidak boleh diklaim berasal dari UMKM riil. Untuk penggunaan dengan data riil, mekanisme import, validasi, dan governance perlu ditambahkan.

## Import data historis aktual (Fase 3B)

Pada Laporan Penjualan, unduh template CSV, isi `date,sku,quantity,revenue` dengan total harian per produk, lalu preview dan konfirmasi. Produk harus sudah terdaftar. Histori tidak mengubah stok atau invoice, tidak menimpa tanggal yang ada, dan hanya memakai data akun yang login. Untuk prediksi dari histori impor, isi hari tanpa penjualan dengan nol yang terverifikasi dan lengkapi tanggal kosong; hari ini dikecualikan dari pelatihan. Lihat [panduan import](docs/HISTORY_IMPORT.md).

## Fase 4B — Workspace refinement

- Jalankan `npm install` di frontend setelah pull untuk memasang font Inter Variable yang dibundel lokal.
- Tombol bulan/matahari mengubah tema, dan chevron pada desktop menutup/membuka sidebar. Preferensi disimpan di browser.
- Sesi UI berakhir setelah 15 menit tanpa aktivitas, dengan peringatan setelah 14 menit; masa berlaku JWT server tetap 8 jam. Ini bukan pencabutan token server.
- Dengan DEMO_MODE=true, pilih **Muat simulasi 90 hari** pada Ringkasan untuk menambahkan hingga 10 produk baru dan 900 catatan harian plus invoice simulasi yang setara. Data lama tetap ada. Nama/SKU yang bentrok dilewati; dataset hanya dapat dimuat sekali per akun.
- Nama produk dibandingkan dengan normalisasi Unicode, kapitalisasi, dan spasi. Pemeriksaan produk lama serta indeks unik parsial menjaga data lama tanpa migrasi destruktif.
- Filter periode grafik hanya memanggil endpoint tren; endpoint ringkasan memakai agregasi paralel dan indeks tanggal. Request baca biasa dibatasi 15 detik, sedangkan proses XGBoost dan seeding diberi waktu tersendiri.

## Struktur folder

```text
UMKM-Sales-XGBoost/
├── backend/
│   ├── src/
│   │   ├── index.js                # Express app
│   │   ├── models/index.js         # User, Product, Sale, DailySale, ForecastRun
│   │   ├── middleware/auth.js      # JWT auth
│   │   ├── routes/                # Auth, produk, transaksi, analitik, prediksi, demo
│   │   └── services/python.js      # Node.js spawn -> Python
│   ├── ml/
│   │   ├── forecast.py             # REAL XGBRegressor, MAE, MAPE
│   │   └── requirements.txt
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── pages/                 # Halaman React
│   │   ├── components/            # Layout dan komponen
│   │   ├── context/               # Autentikasi
│   │   └── lib/api.js             # Axios
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── ARSITEKTUR_DAN_API.md
│   ├── PEMETAAN_BAB_III.md
│   └── SUMBER_DAN_LISENSI.md
├── tests/test_forecast.py
└── docker-compose.yml
```

## Model XGBoost dan evaluasi

- **Target**: unit terjual per produk per hari, bukan nominal rupiah.
- **Feature engineering**: `dayofweek`, `month`, `dayofyear`, `is_weekend`, `lag1`, `lag7`, `lag14`, `rolling7`, `rolling14`.
- **Pemisahan data**: kronologis 80% train dan 20% test pada baris berfitur.
- **Backtest satu langkah**: fitur untuk setiap sampel test memakai data aktual periode sebelumnya.
- **Backtest horizon**: blok uji utuh tanpa tumpang tindih dengan panjang 7/14/30 hari. Model dilatih pada 80% awal dan tidak dilatih ulang selama evaluasi; tiap blok menggunakan aktual sebelum awal blok dan prediksi rekursif di dalam blok. Dibandingkan dengan seasonal naive lag 7 pada tanggal yang sama. Sisa blok tidak dihitung; jika data uji tidak cukup, hasil horizon ditandai belum tersedia.
- **MAPE**: hanya pada pengamatan dengan actual > 0; jumlah pengamatan nol dilaporkan.
- **MAE**: mencakup seluruh pengamatan test, termasuk actual = 0.
- **Prediksi masa depan**: setelah evaluasi, model dilatih ulang dengan seluruh data; fitur lag berikutnya dihitung secara rekursif dari hasil prediksi sebelumnya.
- **Missing dates**: pada prototype, tanggal yang hilang diasumsikan memiliki 0 unit penjualan. Untuk data usaha nyata ini harus dikaji karena tanggal kosong bisa juga menandakan toko tutup atau catatan hilang.
- **Model**: dilatih ulang ketika pengguna meminta prediksi (tidak memakai nilai simulasi tetap); hasil tiap eksekusi disimpan dalam koleksi `ForecastRun`.

## Pengujian yang dapat dilakukan mandiri

Di folder utama project:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install pytest
cd ..
.\backend\.venv\Scripts\python.exe -m pytest tests\test_forecast.py -v
```

Untuk memeriksa sintaks backend JavaScript:

```powershell
cd backend
npm run check
```

Untuk memverifikasi build frontend (setelah `npm install`):

```powershell
cd frontend
npm run build
```

Lihat `docs/TESTING_CHECKLIST.md` untuk daftar pengujian integrasi yang harus dilakukan di Windows.

## Batasan prototype dan keamanan

1. **Belum dilakukan uji end-to-end dengan MongoDB dan browser pada mesin pengembang saat paket dibuat**; pengujian Python XGBoost dan pemeriksaan sintaks JavaScript backend telah dilakukan. Setelah menginstal dependensi, jalankan checklist pengujian pada perangkat Anda.
2. Transaksi dibatasi ke **satu produk per invoice** agar proses belajar lebih sederhana.
3. Pembaruan stok, transaksi dan agregasi harian memakai transaksi ACID MongoDB pada replica set atau sharded cluster. Aplikasi riset/prototype, bukan software kasir siap produksi.
4. JWT disimpan di localStorage untuk kesederhanaan pengembangan. Sistem produksi sebaiknya memakai strategi sesi yang lebih ketat, perlindungan XSS, audit, backup, dan izin berbasis peran.
5. Mode seed demo (`DEMO_MODE=true`) **hanya untuk lingkungan development**. Ubah menjadi `false` jika dipublikasikan.
6. Tidak ada integrasi pembayaran, pajak, pengadaan stok otomatis, atau multi-cabang.
7. Lisensi MIT dalam folder ini **hanya untuk kode orisinal di arsip ini**; tidak berlaku bagi repository P.I.R.E. maupun dependensi pihak ketiga.

## Perubahan selama development dan BAB III

Setelah hasil implementasi diverifikasi, sinkronkan khususnya bagian **3.3 (Prototype), 3.4 (Arsitektur dan database), 3.5 (XGBoost), dan 3.6 (MAPE serta black-box)**. Jangan menuliskan hasil MAPE pada proposal sebagai hasil nyata sebelum pengujian di lingkungan pengguna dilakukan.

### Cache data frontend (TanStack Query)

React + Vite tetap menjadi fondasi frontend. TanStack Query v5 mengelola data GET yang digunakan oleh Ringkasan, Produk, Transaksi, Laporan, Prediksi dan Pengaturan. Katalog produk dibagikan antarsesi halaman, grafik dan laporan memakai key berdasarkan filter, data segar digunakan ulang selama 30 detik (health 10 detik), cache tidak aktif dibuang setelah lima menit. Tidak ada polling atau penyimpanan cache data pengguna ke localStorage. Logout, timeout, ataupun pergantian token menghasilkan QueryClient baru; permintaan GET lama dibatalkan. Mutasi tetap memakai Axios tanpa auto-retry, dengan cache diperbarui dari respons server dan invalidasi kelompok yang terdampak. Untuk data eksternal yang berubah, refetch saat fokus/reconnect atau tombol Perbarui tersedia. Perubahan ini tidak mengganti backend, MongoDB Atlas, ataupun XGBoost.

Referensi: [TanStack Query](https://github.com/TanStack/query), [query keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys), [invalidation](https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation), [cancellation](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation).

### Penyempurnaan kontrol UI dan invoice
Dropdown produk, stok, horizon dan sumber laporan memakai Radix Select; tanggal memakai Radix Popover dan React DayPicker (locale Indonesia), tanpa menu bawaan OS. Filter laporan memakai React Hook Form + Zod untuk validasi rentang tanggal. CSS tetap mengatur tema terang/gelap dan animasi tab 200 ms dengan reduced-motion. Kalender dan validasi laporan dimuat hanya pada route laporan. Tidak perlu Motion, React Compiler, atau migrasi framework untuk perubahan ini.

Invoice aktual maupun simulasi baru menggunakan format `INV-` + 24 karakter heksadesimal ID transaksi. Invoice lama tetap disimpan apa adanya di MongoDB, namun API menyajikan alias konsisten dari ObjectId; nomor lama dapat dicari melalui laporan, dilihat pada tooltip invoice, dan tersedia di kolom tambahan "Invoice lama" pada CSV. Alias penuh dan sebagian juga dapat dicari. Sumber data Aktual/Simulasi tetap berdasarkan isDemo. Tidak ada migrasi destruktif atau pengubahan nilai transaksi historis.

### Fase 5 — Evaluasi dan optimasi XGBoost

- Dashboard: pilih 90, 180, atau 365 hari simulasi. Jika batch retail sudah ada, pilih 180/365 untuk memperpanjang histori ke belakang tanpa mengganti transaksi, harga, atau stok sebelumnya. Hari tanpa penjualan mempunyai baris harian nol, tanpa invoice. Data simulasi bukan bukti akurasi pada UMKM nyata.
- Prediksi: minimal 90 hari lengkap, tanggal unik dan berurutan, jumlah nonnegatif. Hari berjalan dikecualikan; sumber simulasi dan aktual tidak boleh dicampur. Bila terdapat celah, gunakan histori CSV untuk melengkapi data aktual, dan isi 0 hanya untuk hari yang memang tidak ada penjualan. Data lama yang berhenti sebelum kemarin menghasilkan prediksi dari tanggal terakhir, bukan otomatis dari hari ini.
- Setelah 14 hari pembentukan fitur lag, 80% awal merupakan data pelatihan dan 20% akhir merupakan holdout. Dua validasi expanding-window di dalam pelatihan memilih konfigurasi (MAE terkecil) dari XGBoost awal dan dua kandidat alternatif. Jika horizon terlalu panjang, validasi memakai horizon yang lebih pendek dan diberi label. Hasil holdout tidak menentukan pilihan model.
- Evaluasi akhir membandingkan model awal, kandidat alternatif terbaik saat validasi, dan seasonal naive 7 hari pada blok rekursif yang sama. MAE/RMSE dalam unit; MAPE mengecualikan aktual nol; WAPE menggunakan total aktual (tidak terdefinisi jika total nol). Jika tidak ada blok lengkap, evaluasi horizon ditandai tidak tersedia. Model terpilih dilatih ulang menggunakan seluruh histori yang tersedia sebelum membuat estimasi.
- Bagian Prediksi menampilkan konfigurasi terpilih, hasil validasi, kualitas data, feature importance berdasarkan gain, dan waktu komputasi Python. Estimasi selisih kebutuhan stok hanya muncul jika periode prediksi mulai hari ini; bukan pemesanan otomatis, tidak memperhitungkan stok pengaman maupun transaksi hari ini.
- Pengujian Python: `python -m pytest tests/test_forecast.py -q`. Pengujian API dengan database replica set lokal terisolasi menggunakan konfigurasi CI (bukan Atlas produksi).

## Fase 6 — Salestra XGBoost Testing Lab

Lab pengujian terpisah, berjalan di komputer lokal dan memanggil fungsi `backend/ml/forecast.py:train` yang sama dengan backend. Tidak menghubungi MongoDB Atlas atau membutuhkan API key. Tidak mengubah data penjualan, model produksi, ataupun frontend Salestra.

### Menjalankan dashboard (Windows PowerShell)

Dari root repository (bukan `backend`), gunakan virtual environment Python 3.12 yang terpisah:

```powershell
py -3.12 -m venv .venv-lab
.\.venv-lab\Scripts\python.exe -m pip install -r testing_lab/requirements.txt
.\.venv-lab\Scripts\python.exe -m streamlit run testing_lab/app.py --server.address 127.0.0.1
```

Buka http://127.0.0.1:8501. Mode Cepat = 6 skenario; Lengkap = 162 (6 pola × 3 histori × 3 horizon × 3 seed); Kustom dapat memilih kombinasi. Tombol Jalankan pengujian menjalankan model secara berurutan dengan dua thread XGBoost. Tunggu hingga selesai, lalu gunakan tab Ekspor laporan.

### CLI otomatis (tanpa dashboard)

```powershell
.\.venv-lab\Scripts\python.exe -m testing_lab --quick
.\.venv-lab\Scripts\python.exe -m testing_lab
.\.venv-lab\Scripts\python.exe -m testing_lab --patterns stable seasonal --days 180 --horizons 7 14 --seeds 11 42
```

Hasil JSON, CSV, dan Excel tersimpan otomatis di `testing_lab/runs/<timestamp>/`; gunakan `--out <direktori-baru>` untuk lokasi lain. Program mengembalikan exit code bukan nol jika ada error model atau validasi data gagal; holdout tidak tersedia bukan error. Untuk pengujian regresi:

```powershell
.\.venv-lab\Scripts\python.exe -m pytest tests -q
```

### Metodologi dan interpretasi

- Enam pola sintetis: stabil, naik, turun, musiman mingguan, lonjakan, fluktuasi/nol. Seed menentukan variasi dataset secara reproducible. Setiap kombinasi mempunyai 90/180/365 hari histori dan horizon 7/14/30 hari. Generator prefix-stabil: bagian histori tidak berubah saat horizon diperpanjang.
- Holdout internal mengikuti implementasi produksi: pemilihan konfigurasi memakai validasi kronologis dalam train; perbandingan original, alternatif dan naive mingguan memakai blok holdout yang sama. Skenario 90 hari × horizon 30 tidak mempunyai blok internal lengkap; tidak diklaim memiliki metrik tersebut.
- Uji masa depan sintetis terpisah: model hanya menerima histori, lalu prediksi produksi dibandingkan dengan lanjutan dataset sebanyak horizon. Baseline mengulang tujuh hari terakhir. Ini bukan bukti akurasi UMKM nyata. Ekspor membedakan metrik holdout, one-step (JSON), dan masa depan sintetis; MAPE mengecualikan aktual nol dan WAPE tidak terdefinisi jika total aktual nol.
- Laporan menyimpan seed, waktu proses, hash sumber forecast, versi Python dan library, nilai aktual/prediksi, pilihan model, serta validasi data. Ringkasan merata-ratakan metrik lintas seed per pola/horison/periode, bukan menggabungkan seluruh unit aktual sebagai satu WAPE.
- Validasi data: tanggal kosong, duplikat, kuantitas negatif/kosong, histori 89 hari, dan semua aktual nol. Metrik yang tidak terdefinisi tetap kosong di Excel/CSV (null di JSON), bukan nol.

### Bukti eksperimen awal (17 Desember 2026)

Pada run lokal sintetis 162 skenario: 162 selesai, 0 error, 18 holdout internal tidak tersedia, 6/6 validasi lulus. Waktu total 71,36 detik pada lingkungan pengujian. Pada data masa depan sintetis, XGBoost terpilih memiliki MAE lebih rendah dari baseline dalam 97 skenario, lebih tinggi dalam 65. Rata-rata MAE per skenario (bobot sama) XGBoost 8,29 unit vs baseline 5,47 unit. Model terutama tertinggal pada pola naik dan turun; hasil ini tidak membuktikan keunggulan XGBoost pada data nyata. Tidak ada perubahan konfigurasi produksi berdasarkan hasil tersebut.
