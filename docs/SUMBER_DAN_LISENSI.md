# Status sumber dan lisensi

## Referensi arsitektur

- Repository yang dipilih: https://github.com/ReshDeen/perishable-inventory-risk-engine
- Dokumentasi publik menggambarkan P.I.R.E. sebagai sistem analisis risiko kedaluwarsa dengan React, Express.js, MongoDB, dan XGBoost melalui Node.js spawn.
- Saat arsip ini dibuat, halaman utama GitHub repository tersebut yang dapat diperiksa **tidak menampilkan berkas LICENSE**. Status izin penggunaan ulang/redistribusi kode aslinya tidak dapat dikonfirmasi.
- Karena itu project di arsip ini **dibuat dari kode baru, bukan penyalinan source code P.I.R.E.** Tidak ada klaim bahwa file-file di sini berasal dari commit resmi P.I.R.E.

## Lisensi arsip ini

- Kode orisinal dalam arsip ini dibagikan dengan lisensi MIT (`LICENSE`).
- Lisensi tersebut tidak memberi hak atas kode orang lain; apabila Anda nanti mengimpor atau menyalin bagian dari P.I.R.E., dapatkan izin penulis atau pastikan lisensi yang sesuai sebelum mendistribusikan hasilnya.
- Dependensi npm/pip memiliki lisensi masing-masing. Jangan menyertakan `node_modules` atau `.venv` pada publikasi source code.

## Bagaimana beralih ke modifikasi kode P.I.R.E. yang sesungguhnya?

1. Peroleh izin atau lisensi yang jelas dari penulis repository.
2. Unduh ZIP repository dari GitHub (atau clone dari GitHub) dengan ketentuan yang diizinkan.
3. Lakukan audit struktur dan dependency; buat branch baru.
4. Bandingkan fitur inventori dan integrasi Python dengan modul pada proyek ini.
5. Pindahkan fitur transaksi dan forecasting secara terukur, disertai atribusi dan kepatuhan lisensi.

Dokumen akademik harus menggambarkan pekerjaan yang benar-benar dilakukan. Jika tetap menggunakan arsip ini tanpa mengimpor kode P.I.R.E., istilah yang akurat adalah **"mengikuti arsitektur P.I.R.E. sebagai referensi teknis"**, bukan "memodifikasi source code P.I.R.E. secara langsung".
