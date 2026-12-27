export const offlineWarning = {
  key: 'offline',
  title: 'Koneksi internet terputus',
  message: 'Periksa koneksi Wi-Fi atau data seluler Anda. Setelah terhubung kembali, coba lagi.'
};

export const configurationWarning = {
  key: 'configuration',
  title: 'Backend belum terhubung',
  message: 'Layanan API belum dikonfigurasi. Hubungi pengelola aplikasi untuk mengaktifkan backend.'
};

export function warningFor(error, context = 'dashboard', online = globalThis.navigator?.onLine !== false) {
  if (!online) return offlineWarning;
  const status = error?.response?.status;
  if (context === 'login' && status === 401) return {
    key: 'login', title: 'Login gagal',
    message: 'Email atau password salah. Periksa kembali email dan password Anda.'
  };
  if (context === 'register' && status === 409) return {
    key: 'duplicate-email', title: 'Email sudah terdaftar',
    message: 'Gunakan alamat email lain atau masuk dengan akun yang sudah terdaftar.'
  };
  if (status === 429) return {
    key: 'rate-limit', title: 'Terlalu banyak percobaan',
    message: 'Tunggu beberapa saat sebelum mencoba kembali.'
  };
  if (status === 401) return {
    key: 'session', title: 'Sesi berakhir',
    message: 'Silakan masuk kembali untuk mengakses Salestra.'
  };
  if (status === 504 || error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') return {
    key: 'timeout', title: 'Waktu permintaan habis',
    message: 'Server membutuhkan waktu lebih lama dari biasanya. Periksa koneksi dan coba lagi.'
  };
  if (status >= 500) return {
    key: 'server', title: 'Server tidak tersedia',
    message: 'Layanan Salestra sedang mengalami gangguan. Silakan coba lagi beberapa saat.'
  };
  if (!error?.response) return {
    key: 'network', title: 'Tidak dapat terhubung ke server',
    message: 'Periksa koneksi internet dan pastikan layanan backend Salestra sedang aktif. Kemudian coba lagi.'
  };
  const supplied = error.response.data?.message;
  return {
    key: context + '-request', title: context === 'login' ? 'Login gagal' : context === 'register' ? 'Pendaftaran gagal' : 'Permintaan tidak berhasil',
    message: typeof supplied === 'string' && supplied.trim() ? supplied.slice(0, 300) : 'Periksa kembali masukan Anda atau coba lagi.'
  };
}
