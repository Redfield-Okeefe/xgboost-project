# Deployment terpisah — Cloudflare dan GitHub Pages

- `main`: deployment Cloudflare Workers (pengaturan Cloudflare tetap menggunakan branch main).
- `prototype`: GitHub Pages di https://redfield-okeefe.github.io/xgboost-project/
- Alamat lama /prototype/ diarahkan ke halaman utama prototype.

## Aktivasi
1. Settings > Pages > Build and deployment > Source: GitHub Actions.
2. Push ke branch prototype otomatis memicu workflow Deploy prototype to GitHub Pages. Push ke main tidak memicu workflow Pages.
3. Untuk deploy manual, pilih Actions > Deploy prototype to GitHub Pages > Run workflow. Pilih prototype; workflow juga tersedia di main untuk memenuhi persyaratan workflow_dispatch pada default branch. Keduanya selalu checkout prototype, bukan main.
4. Bila deployment ditolak oleh deployment branch policy, buka Settings > Environments > github-pages dan izinkan branch prototype. Pertahankan aturan lain yang masih diperlukan. Alternatif: jalankan workflow secara manual dari main (kode yang dibangun tetap prototype).
5. Periksa status build/deploy sebelum membuka URL. Jangan merge main ke prototype hanya untuk deploy.

## Batasan
Pages hanya meng-host frontend statis. Backend Express, Python XGBoost dan MongoDB tidak berjalan pada Pages. Jika belum ada API HTTPS, halaman login menampilkan pesan preview dan tombol submit dinonaktifkan. Ini bukan demo fungsional penuh. Pengujian prototype menyeluruh tetap bisa dilakukan lokal.

## Menghubungkan backend cloud
Deploy backend dan Python dependencies pada host server yang mendukung proses Node.js dan Python. Gunakan MongoDB yang dapat diakses server dengan kredensial privat. Konfigurasi JWT_SECRET, MONGO_URI, PYTHON_BIN dan NODE_ENV pada host backend, bukan di frontend atau repository. Untuk public staging, batasi akses dan evaluasi keamanan; DEMO_MODE=false secara default. Untuk demo yang membutuhkan seed, aktifkan hanya pada lingkungan pengujian terisolasi dan terkontrol.

Tambahkan Actions repository variables (Settings > Secrets and variables > Actions > Variables):
- PROTOTYPE_API_URL: URL HTTPS backend prototype, diakhiri /api.

Gunakan database dan JWT secret terpisah untuk kedua deployment. FRONTEND_URL backend harus mengizinkan origin https://redfield-okeefe.github.io (tanpa path). Jangan memasukkan rahasia ke VITE_* karena semua nilai itu menjadi bagian dari JavaScript publik.

HashRouter digunakan pada build Pages agar refresh rute tidak menghasilkan 404. Development lokal tetap memakai BrowserRouter dan API localhost. Build saat ini memakai npm install karena baseline belum mempunyai package-lock.json; lockfile perlu ditambahkan dalam stabilisasi.

Status sukses harus dibuktikan dari Actions dan uji URL. Workflow ini tidak memprovisikan hosting backend atau mengubah visibility repository.
