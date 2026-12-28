import React, {useEffect,useRef,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,CartesianGrid,XAxis,YAxis,Tooltip} from 'recharts';
import {BrainCircuit,ArrowRight,Info,RotateCcw} from 'lucide-react';
import {api,errorMessage,int,shortDate} from '../lib/api';
import {SectionHead,Empty,Loading,Notice,Badge} from '../components/UI';
import {ForecastDetails,InventoryEstimate,PredictionExplanation} from '../components/ForecastDetails';
import {SelectField} from '../components/FormControls';
import {useQueryClient} from '@tanstack/react-query';
import {useProducts,useApiQuery,keys,EMPTY_LIST} from '../lib/queries';
import './forecast.css';

const metric=(value,suffix='')=>value==null||!Number.isFinite(Number(value))?'—':Number(value).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+suffix;

export default function Forecast(){
 const client=useQueryClient(), productQuery=useProducts(), products=productQuery.data??EMPTY_LIST;
 const demo=useApiQuery(keys.demo,'/demo/status');
 const simulationQuery=useApiQuery(['forecast','research-catalog'],'/forecast/simulation',undefined,{enabled:demo.data?.enabled===true});
 const catalog=demo.data?.enabled?simulationQuery.data:undefined;
 const [mode,setMode]=useState('workspace'),[pid,setPid]=useState(''),[sku,setSku]=useState(''),[horizon,setHorizon]=useState(7);
 const [simulationResult,setSimulationResult]=useState(null),[notice,setNotice]=useState(null),[training,setTraining]=useState(false);
 const simulated=mode==='simulation'&&!!catalog?.enabled, trainLock=useRef(false);
 const selected=simulated?catalog?.products?.find(p=>p.sku===sku):products.find(p=>p._id===pid);
 const latest=useApiQuery(keys.forecast(pid),'/forecast/latest',{productId:pid},{enabled:!!pid&&!simulated});
 const result=simulated?simulationResult:latest.data,backtest=result?.metrics?.horizonBacktest;
 useEffect(()=>{setPid(prev=>products.some(x=>x._id===prev)?prev:(products[0]?._id||''))},[products]);
 useEffect(()=>{if(catalog?.products?.length)setSku(prev=>catalog.products.some(x=>x.sku===prev)?prev:catalog.products[0].sku)},[catalog]);
 useEffect(()=>{if(catalog?.enabled===false){setMode('workspace');setSimulationResult(null)}},[catalog?.enabled]);
 function switchMode(next){setMode(next);setNotice(null);}
 function changeSku(next){setSku(next);setSimulationResult(null);setNotice(null);}
 async function train(e){
  e.preventDefault();if(trainLock.current||!selected||![7,14,30].includes(horizon))return;
  trainLock.current=true;setTraining(true);setNotice(null);
  try{
   const {data}=await api.post(simulated?'/forecast/train-simulation':'/forecast/train',simulated?{sku,horizon}:{productId:pid,horizon});
   if(simulated)setSimulationResult(data);
   else{await client.cancelQueries({queryKey:keys.forecast(pid)});client.setQueryData(keys.forecast(pid),data);}
   setNotice({type:'success',message:'XGBoost Regressor berhasil dilatih dan hasil evaluasi telah dihitung.'});
  }catch(e){setNotice({type:'error',message:errorMessage(e)})}
  finally{trainLock.current=false;setTraining(false)}
 }
 const chart=result?[...(result.history||[]).map(x=>({date:x.date,actual:x.quantity,forecast:null})),...(result.predictions||[]).map(x=>({date:x.date,actual:null,forecast:x.quantity}))]:[];
 const firstForecast=chart.findIndex(x=>x.forecast!==null);
 if(firstForecast>0)chart[firstForecast-1].forecast=chart[firstForecast-1].actual;
 const total=(result?.predictions||[]).reduce((sum,x)=>sum+Number(x.quantity),0);
 const previous=(result?.history||[]).slice(-Number(result?.horizon||7));
 const pastMean=previous.length?previous.reduce((sum,x)=>sum+Number(x.quantity),0)/previous.length:null;
 const change=pastMean>0&&result?.predictions?.length?(total/result.predictions.length/pastMean-1)*100:null;
 const comparison=backtest?.available?backtest.baseline.mae-backtest.xgboost.mae:null;
 return <>
  <SectionHead title="Prediksi penjualan" subtitle="Estimasi penjualan dan kebutuhan stok per produk."/>
  {notice?<Notice type={notice.type} onClose={()=>setNotice(null)}>{notice.message}</Notice>:(simulated?simulationQuery.error:productQuery.error||latest.error)&&<Notice type="error">{errorMessage(simulated?simulationQuery.error:productQuery.error||latest.error)}</Notice>}
  <section className="panel predict-controls phase5-controls">
   <div className="panel-head"><div><h2>Jalankan model</h2><p>Model XGBoost · Minimal 90 hari histori lengkap sebelum hari ini untuk data workspace.</p></div>{catalog?.enabled&&<div className="forecast-switch" role="group" aria-label="Sumber data">
    <button type="button" aria-pressed={!simulated} disabled={training} onClick={()=>switchMode('workspace')}>Workspace</button>
    <button type="button" aria-pressed={simulated} disabled={training} onClick={()=>switchMode('simulation')}>Simulasi penelitian</button>
   </div>}</div>
   {simulated&&<div className="research-source"><Info size={18}/><div><b>Dataset sintetis · {catalog.days} hari · {catalog.products.length} produk</b><p>{shortDate(catalog.from)} – {shortDate(catalog.to)}. Pola ritel UCI Online Retail (CC BY 4.0). Tidak masuk ke transaksi atau stok workspace. <a href="https://doi.org/10.24432/C5BW33" target="_blank" rel="noreferrer">Sumber dataset</a>.</p></div></div>}
   {!simulated&&productQuery.isPending?<Loading/>:<form className="predict-form" onSubmit={train}>
    <div className="field"><span>Pilih produk</span><SelectField label="Pilih produk" value={simulated?sku:pid} onChange={simulated?changeSku:v=>{setPid(v);setNotice(null)}} disabled={training} placeholder="Pilih produk" options={simulated?(catalog?.products||[]).map(p=>({value:p.sku,label:p.name+' · '+p.frequency})):products.map(p=>({value:p._id,label:p.name+(p.isDemo?' (simulasi)':'')}))}/></div>
    <div className="field"><span>Horizon prediksi</span><SelectField label="Horizon prediksi" value={horizon} onChange={v=>setHorizon(Number(v))} disabled={training} options={[7,14,30].map(x=>({value:String(x),label:x+' hari ke depan'}))}/></div>
    <button className="btn btn-primary" disabled={!selected||training} type="submit"><BrainCircuit size={18}/>{training?'Memproses...':'Latih & Prediksi'}<ArrowRight size={16}/></button>
   </form>}
   {simulated&&<div className="phase5-reset"><button type="button" className="btn btn-ghost" disabled={training||!simulationResult} onClick={()=>{setSimulationResult(null);setNotice(null)}}><RotateCcw size={16}/>Reset hasil simulasi</button></div>}
  </section>
  {training?<div className="training-state" role="status"><div className="ml-loader"/><div><b>Model sedang memproses histori...</b><p>Melatih XGBoost, menghitung estimasi, dan menguji hasilnya.</p></div></div>:!simulated&&latest.isPending&&pid?<Loading text="Memuat hasil prediksi..."/>:result?<>
   <div className="forecast-result-heading"><div><h2>{result.productName||selected?.name}</h2><p>{result.horizon} hari · {shortDate(result.predictions[0].date)} – {shortDate(result.predictions.at(-1).date)}</p></div><Badge tone="neutral">{result.dataSource||'Sumber tidak tercatat'}</Badge></div>
   {result.metrics?.experiment?.modelVersion!=='salestra-xgb-single-v1'&&<Notice type="info">Hasil ini tersimpan dari versi sebelumnya atau belum memiliki penanda versi baru. Jalankan Latih &amp; Prediksi setelah backend diperbarui untuk memperoleh hasil model tunggal.</Notice>}
   {Number(result.horizon)!==horizon&&<Notice type="info">Hasil di bawah masih menggunakan horizon {result.horizon} hari. Jalankan prediksi baru untuk {horizon} hari.</Notice>}
   <div className="metric-grid phase5-metrics">
    <div className="metric-card"><span>Estimasi total penjualan</span><strong>{metric(total,' unit')}</strong><small>Selama {result.horizon} hari</small></div>
    <div className="metric-card"><span>Perubahan rata-rata</span><strong>{change==null?'—':(change>0?'+':'')+metric(change,'%')}</strong><small>Dibanding {previous.length} hari terakhir</small></div>
    <div className="metric-card"><span>MAE horizon {result.horizon} hari</span><strong>{metric(backtest?.xgboost?.mae,' unit')}</strong><small>{comparison==null?'Evaluasi belum tersedia':comparison>0?'Galat lebih kecil dari pola mingguan':comparison<0?'Galat lebih besar dari pola mingguan':'Galat sama dengan pola mingguan'}</small></div>
    <div className="metric-card"><span>MAE satu langkah</span><strong>{result.metrics?.mae==null?'—':Number(result.metrics.mae).toFixed(2)}</strong><small>Rata-rata selisih per hari · {int(result.metrics?.testCount)} hari uji</small></div>
   </div>
   <section className="panel forecast-chart-panel"><div className="panel-head"><div><h2>Historis dan prediksi</h2><p>Estimasi volume penjualan harian</p></div><div className="chart-legend"><span><i style={{background:'#5E79C9'}}/>Historis</span><span><i style={{background:'var(--brand)'}}/>Prediksi</span></div></div>
    <div className="chart-area"><ResponsiveContainer width="100%" height={285}><LineChart data={chart} margin={{top:15,right:14,left:-12,bottom:0}}><CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 4"/><XAxis dataKey="date" tickFormatter={v=>v.slice(5)} minTickGap={22} tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><YAxis tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><Tooltip labelFormatter={shortDate} formatter={(v,name)=>[metric(v,' unit'),name==='actual'?'Historis':'Prediksi']} contentStyle={{borderRadius:8,border:'1px solid var(--line)',background:'var(--surface)',color:'var(--ink)'}}/><Line isAnimationActive={false} dataKey="actual" name="actual" stroke="#5E79C9" strokeWidth={2.5} dot={false}/><Line isAnimationActive={false} dataKey="forecast" name="forecast" stroke="var(--brand)" strokeWidth={2.5} strokeDasharray="6 4" dot={{r:2.5}}/></LineChart></ResponsiveContainer></div>
   </section>
   <div className="phase5-stack">
   <InventoryEstimate result={result} product={selected}/>
   <section className="panel"><div className="panel-head"><div><h2>Evaluasi prediksi {result.horizon} hari</h2><p>Perbandingan pada blok waktu pengujian yang sama.</p></div></div>
    {backtest?.available?<><div className="table-scroll"><table className="data-table"><thead><tr><th>Model</th><th>MAE (unit)</th><th>RMSE (unit)</th><th>MAPE</th><th>WAPE</th></tr></thead><tbody>{[['XGBoost',backtest.xgboost],['Pola 7 hari sebelumnya (baseline)',backtest.baseline]].map(([name,m])=><tr key={name}><td>{name}</td><td>{metric(m.mae)}</td><td>{metric(m.rmse)}</td><td>{metric(m.mape,'%')}</td><td>{metric(m.wape,'%')}</td></tr>)}</tbody></table></div><div className="table-footer">{backtest.blocks} blok × {backtest.horizon} hari · {backtest.xgboost.testCount} observasi · {backtest.xgboost.excludedZeros} aktual nol tidak dihitung pada MAPE · {backtest.unusedDays} hari sisa tidak diuji</div></>:<div className="disclaimer"><Info size={18}/><p>{backtest?.reason||'Latih ulang untuk menghitung evaluasi horizon.'}</p></div>}
    <div className="disclaimer"><Info size={18}/><p>MAE dan RMSE lebih kecil berarti galat lebih rendah pada data uji. MAPE hanya untuk aktual positif. Prediksi rekursif tidak membaca aktual masa depan dalam blok. Hasil simulasi bukan jaminan akurasi UMKM nyata.</p></div>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>Rincian prediksi</h2><p>Estimasi, bukan penjualan yang telah terjadi.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Tanggal</th><th>Estimasi (unit)</th></tr></thead><tbody>{result.predictions?.map(x=><tr key={x.date}><td>{shortDate(x.date)}</td><td className="row-strong">{metric(x.quantity)}</td></tr>)}</tbody></table></div></section>
   <details className="panel forecast-analysis"><summary>Analisis model dan penjelasan prediksi</summary><p className="analysis-description">Informasi teknis tentang data, evaluasi, dan faktor yang memengaruhi hasil perkiraan.</p>
    <ForecastDetails metrics={result.metrics}/>
    <PredictionExplanation key={result._id||sku+'-'+result.horizon} result={result}/>
   </details>
   </div>
  </>:<div className="panel"><Empty icon={BrainCircuit} title="Belum ada hasil prediksi" subtitle="Pilih produk dan periode untuk menjalankan model."/></div>}
 </>
}
