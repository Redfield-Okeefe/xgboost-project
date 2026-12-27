import React,{useEffect,useRef,useState} from 'react';
import {Link,Navigate,useLocation,useNavigate} from 'react-router-dom';
import {ArrowRight,ChartNoAxesCombined,Eye,EyeOff,BrainCircuit,BarChart3,ShieldCheck,CheckCircle2,LoaderCircle} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {api,apiConfigured} from '../lib/api';
import {useWarning} from '../context/WarningProvider';
import {warningFor,configurationWarning} from '../lib/warnings';
import {FieldError,Notice} from '../components/UI';
import {authErrors,focusInvalid} from '../lib/validation';

function AuthField({prefix,name,label,error,children}){
 return <label className="field" htmlFor={prefix+'-'+name}>{label}{children}<FieldError id={prefix+'-'+name+'-error'} message={error}/></label>
}
function PasswordInput({prefix,name='password',label='Password',value,onChange,error,busy,registration=false}){
 const [show,setShow]=useState(false),id=prefix+'-'+name;
 return <AuthField prefix={prefix} name={name} label={label} error={error}><div className="input-password">
 <input id={id} aria-label={label} aria-invalid={!!error} aria-describedby={error?id+'-error':undefined} disabled={busy} type={show?'text':'password'} placeholder={name==='confirmPassword'?'Masukkan ulang password':registration?'Minimal 8 karakter':'Masukkan password'} value={value} onChange={e=>onChange(e.target.value)} required autoComplete={registration?'new-password':'current-password'}/>
 <button type="button" disabled={busy} onClick={()=>setShow(v=>!v)} aria-label={(show?'Sembunyikan ':'Lihat ')+label.toLowerCase()}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></AuthField>
}
export function Registration(){
 const {token}=useAuth(),navigate=useNavigate(),location=useLocation(),showWarning=useWarning();
 const initialEmail=typeof location.state?.email==='string'?location.state.email:'';
 const [form,setForm]=useState({name:'',email:initialEmail,password:'',confirmPassword:''}),[attempted,setAttempted]=useState(false),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{document.getElementById('register-heading')?.focus();if(!apiConfigured)showWarning(configurationWarning)},[showWarning]);
 function validate(){const e=authErrors(form,true);if(!form.confirmPassword||form.confirmPassword!==form.password)e.confirmPassword='Konfirmasi password harus sama dengan password.';return e}
 const errors=attempted?validate():{};
 function change(key,value){setForm(v=>({...v,[key]:value}))}
 async function submit(e){
  e.preventDefault();if(lock.current||!apiConfigured)return;setAttempted(true);
  if(Object.keys(validate()).length){focusInvalid(e.currentTarget);return}
  lock.current=true;setBusy(true);
  try{const {name,email,password}=form;const {data}=await api.post('/auth/register',{name:name.trim(),email:email.trim(),password});
   // Registration returns a token for legacy clients. Do not store it or establish a session.
   navigate('/login',{replace:true,state:{registered:true,email:data.user?.email||email.trim().toLowerCase()}});
  }catch(err){const warning=warningFor(err,'register');showWarning(!err.response?{...warning,message:warning.message+' Jika pendaftaran sudah berhasil, coba masuk dengan email tersebut.'}:warning)}
  finally{lock.current=false;setBusy(false)}
 }
 if(token)return <Navigate to="/" replace/>;
 return <main className="registration-page"><div className="registration-content"><div className="registration-brand"><div className="brand-icon"><ChartNoAxesCombined size={22}/></div><span>salestra<span className="brand-dot">.</span></span></div><h1 id="register-heading" tabIndex={-1}>Buat akun baru</h1><p className="register-intro">Daftar untuk mulai mengelola penjualan dan persediaan usaha Anda.</p>
 {!apiConfigured&&<Notice type="error">Backend belum dikonfigurasi. Pendaftaran membutuhkan API aktif.</Notice>}
 <form className="register-form" noValidate onSubmit={submit}>
 <AuthField prefix="register" name="name" label="Nama lengkap" error={errors.name}><input id="register-name" aria-label="Nama lengkap" aria-invalid={!!errors.name} aria-describedby={errors.name?'register-name-error':undefined} disabled={busy} autoComplete="name" placeholder="Masukkan nama lengkap" value={form.name} onChange={e=>change('name',e.target.value)} required/></AuthField>
 <AuthField prefix="register" name="email" label="Alamat email" error={errors.email}><input id="register-email" aria-label="Alamat email" aria-invalid={!!errors.email} aria-describedby={errors.email?'register-email-error':undefined} disabled={busy} type="email" autoComplete="email" placeholder="Masukkan alamat email" value={form.email} onChange={e=>change('email',e.target.value)} required/></AuthField>
 <PasswordInput prefix="register" value={form.password} onChange={v=>change('password',v)} error={errors.password} busy={busy} registration/>
 <PasswordInput prefix="register" name="confirmPassword" label="Konfirmasi password" value={form.confirmPassword} onChange={v=>change('confirmPassword',v)} error={errors.confirmPassword} busy={busy} registration/>
 <div className="register-actions"><button type="submit" className="btn btn-primary auth-submit" disabled={busy||!apiConfigured}>{busy?<><LoaderCircle size={17} className="spin"/>Mendaftarkan akun...</>:<>Daftar sekarang<ArrowRight size={18}/></>}</button><Link to="/login" replace className="register-return-link" aria-disabled={busy} tabIndex={busy?-1:0} onClick={e=>{if(lock.current)e.preventDefault()}}>Kembali ke login</Link></div>
 </form><p className="register-footer">Setelah pendaftaran berhasil, masuk menggunakan email dan password Anda.</p></div></main>
}

export default function Auth(){
 const {token,login,sessionExpired}=useAuth(),showWarning=useWarning();
 const location=useLocation(),navigate=useNavigate();
 const registrationResult=location.state?.registered===true;
 const [form,setForm]=useState(()=>({email:registrationResult&&typeof location.state?.email==='string'?location.state.email:'',password:''})),[loading,setLoading]=useState(false),[attempted,setAttempted]=useState(false),[success,setSuccess]=useState(registrationResult?'Pendaftaran berhasil. Silakan masuk menggunakan akun Anda.':'');
 const lock=useRef(false);
 useEffect(()=>{if(registrationResult){document.getElementById('login-password')?.focus();navigate('/login',{replace:true,state:null})}},[registrationResult,navigate]);
 useEffect(()=>{if(!apiConfigured)showWarning(configurationWarning);else if(sessionExpired)showWarning({key:'session',title:'Sesi berakhir',message:'Silakan masuk kembali untuk mengakses Salestra.'})},[sessionExpired,showWarning]);
 const errors=attempted?authErrors(form,false):{};
 if(token)return <Navigate to="/" replace/>;
 async function submit(e){e.preventDefault();if(lock.current||!apiConfigured)return;setAttempted(true);setSuccess('');if(Object.keys(authErrors(form,false)).length){focusInvalid(e.currentTarget);return}lock.current=true;setLoading(true);try{const {data}=await api.post('/auth/login',{email:form.email.trim(),password:form.password});login(data)}catch(err){showWarning(warningFor(err,'login'))}finally{lock.current=false;setLoading(false)}}
 return <div className="auth-layout"><div className="auth-left"><div className="auth-brand"><div className="brand-icon"><ChartNoAxesCombined size={22}/></div><span>salestra<span className="brand-dot">.</span></span></div><div className="auth-feature"><div className="auth-eyebrow">Retail workspace</div><h1>Kelola penjualan.<br/><em>Rencanakan persediaan.</em></h1><p>Satu platform sederhana untuk mengelola penjualan UMKM dan menemukan pola permintaan melalui XGBoost.</p><div className="auth-showcase"><div><BarChart3 size={20}/>Penjualan real-time</div><div><BrainCircuit size={20}/>Prediksi XGBoost</div><div><ShieldCheck size={20}/>Data lebih terstruktur</div></div></div><div className="auth-left-foot">Aplikasi akademik UMKM</div></div>
 <div className="auth-right"><div className="auth-card"><div className="auth-pill"><ChartNoAxesCombined size={22}/> salestra.</div><h2>Selamat datang kembali</h2><p className="auth-sub">Masuk untuk mengakses dashboard dan analisis penjualan Anda.</p>
 {!apiConfigured&&<div className="inline-error">Frontend preview: backend HTTPS belum dikonfigurasi. Login, registrasi, dan prediksi membutuhkan API aktif.</div>}
 {success&&<Notice onClose={()=>setSuccess('')}>{success}</Notice>}
 <form noValidate onSubmit={submit}>
 <AuthField prefix="login" name="email" label="Alamat email" error={errors.email}><input id="login-email" aria-label="Alamat email" aria-invalid={!!errors.email} aria-describedby={errors.email?'login-email-error':undefined} disabled={loading} type="email" autoComplete="email" placeholder="Masukkan alamat email" value={form.email} onChange={e=>{setForm(v=>({...v,email:e.target.value}))}} required/></AuthField>
 <PasswordInput prefix="login" value={form.password} onChange={v=>{setForm(f=>({...f,password:v}))}} error={errors.password} busy={loading}/>
 <button className="btn btn-primary auth-submit" type="submit" disabled={loading||!apiConfigured}>{loading?<><LoaderCircle size={17} className="spin"/>Memproses...</>:<>Masuk ke dashboard<ArrowRight size={18}/></>}</button>
 </form><div className="auth-switch">Belum punya akun? <Link className="auth-register-link" to="/register" state={{email:form.email}} aria-disabled={loading||!apiConfigured} tabIndex={loading||!apiConfigured?-1:0} onClick={e=>{if(lock.current||!apiConfigured)e.preventDefault()}}>Daftar sekarang</Link></div><div className="auth-info"><CheckCircle2 size={18}/><span>Data simulasi tersedia untuk mencoba fitur tanpa data usaha asli.</span></div></div></div>
 </div>
}
