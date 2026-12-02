import axios from 'axios';
export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api', timeout: 100000 });
api.interceptors.request.use(config=>{ const token=localStorage.getItem('umkm_token');if(token)config.headers.Authorization=`Bearer ${token}`;return config; });
api.interceptors.response.use(r=>r,err=>{if(err.response?.status===401 && !String(err.config?.url).includes('/auth/login')){localStorage.removeItem('umkm_token');localStorage.removeItem('umkm_user');window.dispatchEvent(new Event('umkm:logout'));}return Promise.reject(err);});
export const errorMessage = e=>e?.response?.data?.message||e?.message||'Terjadi kesalahan.';
export const money = n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n)||0);
export const int = n=>new Intl.NumberFormat('id-ID').format(Number(n)||0);
export const shortDate = s=>new Date(String(s).slice(0,10)+'T12:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'});
