# Salestra — Fase 3 dan 4 (lokal + Atlas)

## Roadmap ringkas
1. Prototype dan fondasi backend (tersedia).
2. Integrasi lokal + Atlas dan regression testing (tahap aktif; Fase 3–4 lama).
3. Pengembangan fitur, UI/UX, dan validasi XGBoost dengan data nyata.
4. Automated testing, audit keamanan dan dokumentasi Bab III.
5. Deployment cloud (ditunda).

## Fase 3: Setup Windows
Cluster Atlas: salestra-cluster, AWS Singapore, database salestra_dev. Gunakan database user salestra_app yang sudah ada. Frontend, Express, dan Python berjalan di laptop. Tidak perlu Docker untuk menjalankan aplikasi. Docker tetap diperlukan untuk tes CI terisolasi.

```powershell
git switch main
git pull --ff-only origin main
powershell -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1
```

Script tidak menimpa .env yang telah ada. Periksa backend/.env: NODE_ENV=development, PORT=5000, MONGO_DB_NAME=salestra_dev, MONGO_URI dengan host cluster dan password yang di-URL-encode, JWT_SECRET acak minimal 32 karakter, FRONTEND_URL=http://localhost:5173,http://127.0.0.1:5173, PYTHON_BIN=.venv/Scripts/python.exe, DEMO_MODE=true hanya untuk akun pengujian. Frontend/.env: VITE_API_URL=http://127.0.0.1:5000/api. Pastikan Atlas Network Access mengizinkan IP publik jaringan laptop. Jangan memasukkan secret ke GitHub atau screenshot.

Terminal 1: `cd backend; npm run dev`. Terminal 2: `cd frontend; npm run dev`. Dari root di terminal 3: `powershell -ExecutionPolicy Bypass -File .\scripts\check-local.ps1`. Smoke check hanya melakukan GET; tidak mengubah data.

## Fase 4: Regression
Baseline video prototype 9 Desember 2026: Kopi Susu 35 x 17.000 = 595.000; Nasi Goreng Rakyat 46 x 18.000 = 828.000; total 81 unit, Rp1.423.000. Untuk main, seeding menghasilkan 1.080 baris historis + 6 agregat hari ini dan 14 transaksi hari ini; berbeda dari prototype. Uji model minimal 90 baris; jangan membandingkan MAPE demo lintas tanggal sebagai target tetap.

GitHub Actions menguji backend dengan replica set sementara dan Python asli, serta build frontend. Jangan menggunakan MONGO_URI Atlas untuk TEST_MONGO_URI. Untuk menjalankan tes yang sama di laptop, gunakan Docker Desktop hanya sebagai database tes terisolasi:

```powershell
docker compose -f docker-compose.dev.yml up -d --wait
$env:TEST_MONGO_URI='mongodb://127.0.0.1:27018/?replicaSet=rs0&directConnection=true'
$env:PYTHON_BIN='.venv/Scripts/python.exe'
cd backend
npm run check
npm test
cd ..
.\backend\.venv\Scripts\python.exe -m pytest tests\test_forecast.py -q
Remove-Item Env:TEST_MONGO_URI, Env:PYTHON_BIN
```

Jangan menjalankan tes destruktif pada Atlas. Integration test menolak URI non-local dan memakai database acak sementara. CI otomatis tidak memerlukan secret Atlas. Uji browser pada akun pengujian terpisah dan ikuti checklist; jangan seed pada akun usaha yang sudah berisi produk. Tidak ada klaim PASS sampai hasil aktual tersedia.
