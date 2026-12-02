# GitHub Pages — main dan prototype

Satu site Pages memuat dua hasil build yang terpisah:
- main: https://redfield-okeefe.github.io/xgboost-project/
- prototype: https://redfield-okeefe.github.io/xgboost-project/prototype/

## Aktivasi
1. Pastikan visibility repository sesuai kebutuhan publikasi. Visibility berlaku untuk semua branch, bukan hanya main. Jangan publikasikan secret, dataset pribadi, atau riwayat yang sensitif.
2. Settings > Pages > Build and deployment > Source: GitHub Actions.
3. Actions > Deploy main and prototype to GitHub Pages > Run workflow (branch main).
4. Periksa build dan deploy berstatus sukses, kemudian buka kedua alamat. Push ke main akan membangun keduanya. Jika prototype diperbarui, jalankan workflow dari main secara manual; tidak perlu merge prototype ke main.

## Batasan
Pages hanya meng-host frontend statis. Backend Express, Python XGBoost dan MongoDB tidak berjalan pada Pages. Jika belum ada API HTTPS, halaman login menampilkan pesan preview dan tombol submit dinonaktifkan. Ini bukan demo fungsional penuh. Pengujian prototype menyeluruh tetap bisa dilakukan lokal.

## Menghubungkan backend cloud
Deploy backend dan Python dependencies pada host server yang mendukung proses Node.js dan Python. Gunakan MongoDB yang dapat diakses server dengan kredensial privat. Konfigurasi JWT_SECRET, MONGO_URI, PYTHON_BIN dan NODE_ENV pada host backend, bukan di frontend atau repository. Untuk public staging, batasi akses dan evaluasi keamanan; DEMO_MODE=false secara default. Untuk demo yang membutuhkan seed, aktifkan hanya pada lingkungan pengujian terisolasi dan terkontrol.

Tambahkan Actions repository variables (Settings > Secrets and variables > Actions > Variables):
- MAIN_API_URL: URL HTTPS backend main, diakhiri /api.
- PROTOTYPE_API_URL: URL HTTPS backend prototype, diakhiri /api.

Gunakan database dan JWT secret terpisah untuk kedua deployment. FRONTEND_URL backend harus mengizinkan origin https://redfield-okeefe.github.io (tanpa path). Kedua frontend berada pada origin yang sama; namespace localStorage memisahkan sesi secara praktis tetapi bukan batas keamanan origin. Jangan memasukkan rahasia ke VITE_* karena semua nilai itu menjadi bagian dari JavaScript publik.

HashRouter digunakan pada build Pages agar refresh rute tidak menghasilkan 404. Development lokal tetap memakai BrowserRouter dan API localhost. Build saat ini memakai npm install karena baseline belum mempunyai package-lock.json; lockfile perlu ditambahkan dalam stabilisasi.

Status sukses harus dibuktikan dari Actions dan uji URL. Workflow ini tidak memprovisikan hosting backend atau mengubah visibility repository.
