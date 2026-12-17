import React,{useState,useRef} from 'react';
import {Upload,Download,Check,FileText} from 'lucide-react';
import {api,errorMessage,int,money} from '../lib/api';
import {Notice} from './UI';
import './history-import.css';

import {useQueryClient} from '@tanstack/react-query';
import {invalidateGroups,keys} from '../lib/queries';
export default function HistoryImport(){
 const client=useQueryClient();
 const [csv,setCsv]=useState(''),[name,setName]=useState(''),[preview,setPreview]=useState(null);
 const [busy,setBusy]=useState(''),[notice,setNotice]=useState(null),[confirmed,setConfirmed]=useState(false);
 const fileInput=useRef(null),commitLock=useRef(false);
 async function selectFile(e){
  const file=e.target.files?.[0];setCsv('');setPreview(null);setConfirmed(false);setNotice(null);setName('');
  if(!file)return;
  if(!file.name.toLowerCase().endsWith('.csv')||file.size>102400){setNotice({type:'error',message:'Pilih file CSV maksimal 100 KiB.'});e.target.value='';return;}
  setBusy('read');
  try{setCsv(await file.text());setName(file.name)}catch(err){setNotice({type:'error',message:errorMessage(err)})}finally{setBusy('')}
 }
 async function template(){
  setBusy('template');
  try{const {data}=await api.get('/history/template.csv',{responseType:'blob'});const url=URL.createObjectURL(data);const a=document.createElement('a');a.href=url;a.download='template-histori-salestra.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  catch(err){setNotice({type:'error',message:errorMessage(err)})}finally{setBusy('')}
 }
 async function inspect(){
  setBusy('preview');setPreview(null);setConfirmed(false);setNotice(null);
  try{const {data}=await api.post('/history/preview',{csv});setPreview(data)}
  catch(err){setNotice({type:'error',message:errorMessage(err)})}finally{setBusy('')}
 }
 async function commit(){
  if(commitLock.current||!confirmed||!preview?.canImport||busy)return;commitLock.current=true;
  setBusy('import');setNotice(null);
  try{
   const {data}=await api.post('/history/import',{csv,fingerprint:preview.fingerprint});
   void invalidateGroups(client,keys.analytics,keys.forecasts);
   setNotice({type:'success',message:data.inserted+' baris disimpan, '+data.duplicates+' baris identik dilewati. Data siap digunakan untuk prediksi setelah memenuhi syarat.'});
   setCsv('');setName('');if(fileInput.current)fileInput.current.value='';
  }catch(err){setNotice({type:'error',message:errorMessage(err)})}
  finally{commitLock.current=false;setBusy('');setPreview(null);setConfirmed(false)}
 }
 return <section className="panel history-import">
  <div className="panel-head"><div><div className="panel-eyebrow">DATA HISTORIS</div><h2>Impor penjualan harian</h2><p>Tambahkan data UMKM untuk pelatihan XGBoost, tanpa mengubah stok atau membuat invoice.</p></div><button type="button" className="btn btn-outline" disabled={!!busy} onClick={template}><Download size={17}/> Template CSV</button></div>
  {notice&&<Notice type={notice.type} onClose={()=>setNotice(null)}>{notice.message}</Notice>}
  <div className="history-import-body">
   <p>Daftarkan produk terlebih dahulu. Gunakan header <code>date,sku,quantity,revenue</code>, satu baris per SKU per hari, tanggal YYYY-MM-DD sebelum hari ini, angka tanpa pemisah ribuan. Isi 0 pada hari tanpa penjualan yang diketahui; jangan mengarang data yang hilang. Maks. 2.000 baris / 100 KiB.</p>
   <div className="history-import-controls">
    <label className="field"><span>File CSV</span><input ref={fileInput} type="file" accept=".csv,text/csv" disabled={!!busy} onChange={selectFile}/></label>
    <button type="button" className="btn btn-outline" disabled={!csv||!!busy} onClick={inspect}><FileText size={17}/>{busy==='preview'?'Memeriksa...':'Periksa & preview'}</button>
   </div>
   {preview&&<div className="history-preview">
    <div className="history-counts"><span><b>{int(preview.total)}</b> baris</span><span><b>{int(preview.newRows)}</b> baru</span><span><b>{int(preview.duplicates)}</b> identik</span><span><b>{int(preview.errorCount)}</b> bermasalah</span></div>
    {!!preview.errors.length&&<div role="alert"><b>Perbaiki CSV sebelum menyimpan:</b><ul>{preview.errors.map((err,i)=><li key={i}>Baris {err.line}: {err.message}</li>)}</ul>{preview.errorCount>preview.errors.length&&<p>Hanya 50 kesalahan pertama ditampilkan.</p>}</div>}
    {!!preview.preview.length&&<div className="table-scroll"><table className="data-table responsive-table"><thead><tr><th>TANGGAL</th><th>SKU / PRODUK</th><th>UNIT</th><th>PENDAPATAN</th><th>STATUS</th></tr></thead><tbody>{preview.preview.map(r=><tr key={r.line}><td data-label="Tanggal">{r.date}</td><td data-label="SKU / Produk">{r.sku} · {r.productName}</td><td data-label="Unit">{int(r.quantity)}</td><td data-label="Pendapatan">{money(r.revenue)}</td><td data-label="Status">{r.status==='new'?'Baru':'Identik (lewati)'}</td></tr>)}</tbody></table></div>}
    <p>Preview {preview.preview.length} baris valid pertama dari {name}. Histori yang sudah ada tidak akan ditimpa.</p>
    {preview.canImport&&<><label className="history-confirm"><input type="checkbox" checked={confirmed} disabled={!!busy} onChange={e=>setConfirmed(e.target.checked)}/> Saya memastikan data ini merupakan histori aktual, bukan data simulasi, dan nilai pendapatan sudah sesuai.</label><button type="button" className="btn btn-primary" disabled={!confirmed||!!busy} onClick={commit}><Check size={17}/>{busy==='import'?'Menyimpan...':'Simpan histori'}</button></>}
   </div>}
  </div>
 </section>
}
