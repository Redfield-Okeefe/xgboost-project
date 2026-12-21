import React,{useEffect,useState} from 'react';
import {Download,Search} from 'lucide-react';
import {api,errorMessage,money,int,shortDate} from '../lib/api';
import {SectionHead,Empty,Loading,Notice,FieldError} from '../components/UI';
import HistoryImport from '../components/HistoryImport';
import {ReportPagination} from '../components/ReportPagination';
import {useForm,Controller,useWatch} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {reportSchema} from '../lib/reportSchema';
import {SelectField} from '../components/FormControls';
import {DateField} from '../components/DateField';
import {dateRangeError} from '../lib/validation';
import {useApiQuery,keys} from '../lib/queries';
const initial={q:'',from:'',to:'',source:'all'};
export default function Reports(){
 const [tab,setTab]=useState('invoice'),[filter,setFilter]=useState(initial),[page,setPage]=useState(1),[size,setSize]=useState(20),[notice,setNotice]=useState(null),[exporting,setExporting]=useState(false);
 const reportQuery=useApiQuery(keys.reports(filter,page,size),'/sales/report',{...filter,page,size},{enabled:tab==='invoice',
  placeholderData:(previous,query)=>JSON.stringify(query?.queryKey[2])===JSON.stringify(filter)?previous:undefined});
 const data=reportQuery.data,loading=reportQuery.isPending,changingPage=reportQuery.isPlaceholderData;
 useEffect(()=>{if(data&&!changingPage&&page>data.pages)setPage(data.pages)},[data,changingPage,page]);
 const offset=((data?.page??page)-1)*(data?.size??size);
 const {register,control,handleSubmit,reset,formState:{errors}}=useForm({defaultValues:initial,resolver:zodResolver(reportSchema)});
 const [from,to]=useWatch({control,name:['from','to']});
 const rangeError=dateRangeError(from,to);
 const apply=handleSubmit(values=>{setNotice(null);setPage(1);setFilter(values)});
 async function download(){setExporting(true);try{const endpoint=tab==='invoice'?'/sales/export.csv':'/analytics/daily.csv';const r=await api.get(endpoint,{params:tab==='invoice'?filter:{},responseType:'blob'});const url=URL.createObjectURL(r.data);const a=document.createElement('a');a.href=url;a.download=tab==='invoice'?'laporan-transaksi.csv':'data-historis.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}catch(e){let message=errorMessage(e);try{message=JSON.parse(await e.response.data.text()).message||message}catch{}setNotice({type:'error',message})}finally{setExporting(false)}}
 return <><SectionHead title="Laporan penjualan" subtitle="Telusuri invoice atau kelola histori penjualan harian." actions={<button className="btn btn-outline" disabled={exporting||(tab==='invoice'&&!data)} onClick={download}><Download size={17}/>{exporting?'Mengekspor...':tab==='invoice'?'Ekspor transaksi':'Ekspor data harian'}</button>}/>
 {notice?<Notice type={notice.type} onClose={()=>setNotice(null)}>{notice.message}</Notice>:tab==='invoice'&&reportQuery.error&&<Notice type="error">{errorMessage(reportQuery.error)}</Notice>}
 <div className="report-tabs" data-active={tab} aria-label="Jenis laporan"><button className={tab==='invoice'?'active':''} aria-pressed={tab==='invoice'} onClick={()=>setTab('invoice')}>Transaksi</button><button className={tab==='history'?'active':''} aria-pressed={tab==='history'} onClick={()=>setTab('history')}>Histori harian</button></div>
 <div className="report-tab-body" key={tab}>
 {tab==='history'?<><HistoryImport/><div className="report-note">Histori harian adalah agregat penjualan, bukan daftar invoice individual. Data harian digunakan untuk agregasi dashboard serta prediksi.</div></>:<>
 <section className="panel report-filters"><form className="list-toolbar reports-toolbar" onSubmit={apply}>
 <label className="field">Cari invoice / produk<div className="report-search"><Search size={17}/><input {...register('q')} aria-label="Cari invoice / produk" placeholder="Produk atau invoice" maxLength={100}/></div><FieldError message={errors.q?.message}/></label>
 <div className="field"><span>Dari tanggal</span><Controller control={control} name="from" render={({field})=><DateField label="Dari tanggal" value={field.value} onChange={field.onChange}/>}/></div>
 <div className="field"><span>Sampai tanggal</span><Controller control={control} name="to" render={({field})=><DateField label="Sampai tanggal" value={field.value} onChange={field.onChange} min={from} invalid={!!rangeError} describedBy={rangeError?'range-error':undefined}/>}/><FieldError id="range-error" message={rangeError}/></div>
 <div className="field"><span>Sumber</span><Controller control={control} name="source" render={({field})=><SelectField label="Sumber" value={field.value} onChange={field.onChange} options={[{value:'all',label:'Semua'},{value:'actual',label:'Aktual'},{value:'demo',label:'Simulasi'}]}/>}/></div>
 <button className="btn btn-primary" disabled={!!rangeError} type="submit">Terapkan</button><button className="btn btn-outline" type="button" onClick={()=>{reset(initial);setFilter({...initial});setPage(1);setNotice(null)}}>Reset</button></form></section>
 {loading?<Loading/>:!data?<section className="panel retry-panel"><p>Laporan belum tersedia.</p><button className="btn btn-outline" onClick={()=>reportQuery.refetch()}>Coba lagi</button></section>:<>
 <div className="stat-grid reports-stats">{[['Pendapatan',money(data.summary.revenue)],['Transaksi',int(data.summary.count)],['Unit terjual',int(data.summary.units)]].map(([label,value])=><div className="stat-card" key={label}><div className="stat-top"><span>{label}</span></div><div className="stat-value">{value}</div><div className="stat-detail">Seluruh invoice sesuai filter</div></div>)}</div>
 <section className="panel"><div className="panel-head"><h2>Riwayat transaksi</h2></div><div className="table-scroll report-page-table" aria-busy={changingPage}><table className="data-table responsive-table"><thead><tr>{['No.','Invoice','Tanggal','Produk','Unit','Harga satuan','Total','Sumber'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{data.items.length?data.items.map((s,i)=><tr key={s._id}><td data-label="No." className="report-row-number">{int(offset+i+1)}</td><td data-label="Invoice" className="mono tiny invoice-cell" title={s.legacyInvoice?'Invoice lama: '+s.legacyInvoice:s.invoice}>{s.invoice}</td><td data-label="Tanggal">{shortDate(s.soldAt)}</td><td data-label="Produk" className="row-strong">{s.productName}</td><td data-label="Unit">{int(s.quantity)}</td><td data-label="Harga satuan">{money(s.unitPrice)}</td><td data-label="Total" className="row-strong">{money(s.total)}</td><td data-label="Sumber"><span className={'tag '+(s.isDemo?'warning':'success')}>{s.isDemo?'Simulasi':'Aktual'}</span></td></tr>):<tr><td colSpan={8}><Empty title="Tidak ada transaksi"/></td></tr>}</tbody></table></div><ReportPagination data={data} page={page} size={size} loading={changingPage} onPage={setPage} onSize={next=>{setPage(1);setSize(next)}}/></section></>}
 <div className="report-note">Total di halaman ini hanya mencakup invoice, bukan histori harian impor. Ekspor mengikuti filter yang telah diterapkan (maksimal 10.000 invoice).</div></>}</div></>
}
