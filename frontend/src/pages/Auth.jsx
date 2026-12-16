import React,{useRef,useState} from 'react';
import {Navigate} from 'react-router-dom';
import {ArrowRight,ChartNoAxesCombined,Eye,EyeOff,BrainCircuit,BarChart3,ShieldCheck,CheckCircle2,LoaderCircle} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {api,errorMessage,apiConfigured} from '../lib/api';
import {FieldError,Modal,Notice} from '../components/UI';
import {authErrors,focusInvalid} from '../lib/validation';

function AuthField({prefix,name,label,error,children}){
 return <label className="field" htmlFor={prefix+'-'+name}>{label}{children}<FieldError id={prefix+'-'+name+'-error'} message={error}/></label>
}
function PasswordInput({prefix,name='password',label='Password',value,onChange,error,busy,registration=false}){
 const [show,setShow]=useState(false),id=prefix+'-'+name;
 return <AuthField prefix={prefix} name={name} label={label} error={error}><div className="input-password">
 <input id={id} aria-label={label} aria-invalid={!!error} aria-describedby={error?id+'-error':undefined} disabled={busy} type={show?'text':'password'} placeholder={registration?'Minimal 8 karakter':'Masukkan password'} value={value} onChange={e=>onChange(e.target.value)} required autoComplete={registration?'new-password':'current-password'}/>
 <button type="button" disabled={busy} onClick={()=>setShow(v=>!v)} aria-label={(show?'Sembunyikan ':'Lihat ')+label.toLowerCase()}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></AuthField>
}
function Registration({initialEmail,onClose,onSuccess,restoreFocus}){
 const [form,setForm]=useState({name:'',email:initialEmail,password:'',confirmPassword:''}),[attempted,setAttempted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 function validate(){const e=authErrors(form,true);if(!form.confirmPassword||form.confirmPassword!==form.password)e.confirmPassword='Konfirmasi password harus sama dengan password.';return e}
 const errors=attempted?validate():{};
 function change(key,value){setForm(v=>({...v,[key]:value}));setError('')}
 async function submit(e){
  e.preventDefault();if(lock.current||!apiConfigured)return;setAttempted(true);setError('');
  if(Object.keys(validate()).length){focusInvalid(e.currentTarget);return}
  lock.current=true;setBusy(true);
  try{const {name,email,password}=form;const {data}=await api.post('/auth/register',{name:name.trim(),email:email.trim(),password});
   // Registration returns a token for legacy clients. Do not store it or establish a session.
   onSuccess(data.user?.email||email.trim().toLowerCase());
  }catch(err){setError(errorMessage(err)+(!err.response?' Jika akun sudah dibuat, coba masuk dengan email tersebut.':''))}
  finally{lock.current=false;setBusy(false)}
 }
 return <Modal className="registration-dialog" title="Buat akun baru" busy={busy} onClose={()=>{if(!lock.current)onClose()}} restoreFocus={restoreFocus}>
 <div className="register-popup"><p className="register-intro">Daftar untuk mulai mengelola penjualan dan persediaan usaha Anda.</p>
 {error&&<Notice type="error" onClose={()=>setError('')}>{error}</Notice>}
 <form className="register-form" noValidate onSubmit={submit}>
 <AuthField prefix="register" name="name" label="Nama lengkap" error={errors.name}><input id="register-name" aria-label="Nama lengkap" aria-invalid={!!errors.name} aria-describedby={errors.name?'register-name-error':undefined} disabled={busy} autoComplete="name" placeholder="Nama pemilik usaha" value={form.name} onChange={e=>change('name',e.target.value)} required/></AuthField>
 <AuthField prefix="register" name="email" label="Alamat email" error={errors.email}><input id="register-email" aria-label="Alamat email" aria-invalid={!!errors.email} aria-describedby={errors.email?'register-email-error':undefined} disabled={busy} type="email" autoComplete="email" placeholder="nama@email.com" value={form.email} onChange={e=>change('email',e.target.value)} required/></AuthField>
 <PasswordInput prefix="register" value={form.password} onChange={v=>change('password',v)} error={errors.password} busy={busy} registration/>
 <PasswordInput prefix="register" name="confirmPassword" label="Konfirmasi password" value={form.confirmPassword} onChange={v=>change('confirmPassword',v)} error={errors.confirmPassword} busy={busy} registration/>
 <div className="register-actions"><button type="submit" className="btn btn-primary auth-submit" disabled={busy||!apiConfigured}>{busy?<><LoaderCircle size={17} className="spin"/>Mendaftarkan akun...</>:<>Daftar sekarang<ArrowRight size={18}/></>}</button><button type="button" className="register-return-link" disabled={busy} onClick={()=>{if(!lock.current)onClose()}}>Kembali ke login</button></div>
 </form><p className="register-footer">Setelah pendaftaran berhasil, masuk menggunakan email dan password Anda.</p></div></Modal>
}

export default function Auth(){
 const {token,login,sessionExpired}=useAuth();
 const [register,setRegister]=useState(false),[form,setForm]=useState({email:'',password:''}),[loading,setLoading]=useState(false),[error,setError]=useState(''),[attempted,setAttempted]=useState(false),[success,setSuccess]=useState('');
 const lock=useRef(false),registerTrigger=useRef(null),registered=useRef(false);
 const errors=attempted?authErrors(form,false):{};
 if(token)return <Navigate to="/" replace/>;
 function openRegister(){registered.current=false;setRegister(true)}
 function registeredSuccessfully(email){registered.current=true;setForm({email,password:''});setAttempted(false);setError('');setSuccess('Pendaftaran berhasil. Silakan masuk menggunakan akun Anda.');setRegister(false)}
 async function submit(e){e.preventDefault();if(lock.current||!apiConfigured)return;setAttempted(true);setError('');setSuccess('');if(Object.keys(authErrors(form,false)).length){focusInvalid(e.currentTarget);return}lock.current=true;setLoading(true);try{const {data}=await api.post('/auth/login',{email:form.email.trim(),password:form.password});login(data)}catch(err){setError(errorMessage(err))}finally{lock.current=false;setLoading(false)}}
 return <div className="auth-layout"><div className="auth-left"><div className="auth-brand"><div className="brand-icon"><ChartNoAxesCombined size={22}/></div><span>salestra<span className="brand-dot">.</span></span></div><div className="auth-feature"><div className="auth-eyebrow">Retail workspace</div><h1>Kelola penjualan.<br/><em>Rencanakan persediaan.</em></h1><p>Satu platform sederhana untuk mengelola penjualan UMKM dan menemukan pola permintaan melalui XGBoost.</p><div className="auth-showcase"><div><BarChart3 size={20}/>Penjualan real-time</div><div><BrainCircuit size={20}/>Prediksi XGBoost</div><div><ShieldCheck size={20}/>Data lebih terstruktur</div></div></div><div className="auth-left-foot">Aplikasi akademik UMKM</div></div>
 <div className="auth-right"><div className="auth-card"><div className="auth-pill"><ChartNoAxesCombined size={22}/> salestra.</div><h2>Selamat datang kembali</h2><p className="auth-sub">Masuk untuk mengakses dashboard dan analisis penjualan Anda.</p>
 {!apiConfigured&&<div className="inline-error">Frontend preview: backend HTTPS belum dikonfigurasi. Login, registrasi, dan prediksi membutuhkan API aktif.</div>}
 {success?<Notice onClose={()=>setSuccess('')}>{success}</Notice>:sessionExpired&&<div role="status" className="session-notice">Sesi berakhir. Silakan masuk kembali.</div>}
 {error&&<div className="inline-error" role="alert">{error}</div>}
 <form noValidate onSubmit={submit}>
 <AuthField prefix="login" name="email" label="Alamat email" error={errors.email}><input id="login-email" aria-label="Alamat email" aria-invalid={!!errors.email} aria-describedby={errors.email?'login-email-error':undefined} disabled={loading} type="email" autoComplete="email" placeholder="nama@email.com" value={form.email} onChange={e=>{setForm(v=>({...v,email:e.target.value}));setError('')}} required/></AuthField>
 <PasswordInput prefix="login" value={form.password} onChange={v=>{setForm(f=>({...f,password:v}));setError('')}} error={errors.password} busy={loading}/>
 <button className="btn btn-primary auth-submit" type="submit" disabled={loading||!apiConfigured}>{loading?<><LoaderCircle size={17} className="spin"/>Memproses...</>:<>Masuk ke dashboard<ArrowRight size={18}/></>}</button>
 </form><div className="auth-switch">Belum punya akun? <button ref={registerTrigger} type="button" aria-haspopup="dialog" disabled={loading||!apiConfigured} onClick={openRegister}>Daftar sekarang</button></div><div className="auth-info"><CheckCircle2 size={18}/><span>Data simulasi tersedia untuk mencoba fitur tanpa data usaha asli.</span></div></div></div>
 {register&&<Registration initialEmail={form.email} onClose={()=>setRegister(false)} onSuccess={registeredSuccessfully} restoreFocus={()=>registered.current?document.getElementById('login-password'):registerTrigger.current}/>}
 </div>
}
