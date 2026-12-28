import React, {useEffect,useRef,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,CartesianGrid,XAxis,YAxis,Tooltip} from 'recharts';
import {BrainCircuit,ArrowRight,Info,RotateCcw,AlertTriangle,ChartNoAxesCombined,CalendarDays,ClipboardList,ChevronLeft,ChevronRight} from 'lucide-react';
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
 const [activeView,setActiveView]=useState('summary');
 const horizonChosen=useRef(false);
 const simulated=mode==='simulation'&&!!catalog?.enabled, trainLock=useRef(false);
 const selected=simulated?catalog?.products?.find(p=>p.sku===sku):products.find(p=>p._id===pid);
 const latest=useApiQuery(keys.forecast(pid),'/forecast/latest',{productId:pid},{enabled:!!pid&&!simulated});
 const result=simulated?simulationResult:latest.data;
 useEffect(()=>{if(!horizonChosen.current&&[7,14,30].includes(Number(result?.horizon)))setHorizon(Number(result.horizon))},[result?.horizon]);
 useEffect(()=>{setActiveView('summary')},[mode,pid,sku]);

 useEffect(()=>{setPid(prev=>products.some(x=>x._id===prev)?prev:(products[0]?._id||''))},[products]);
 useEffect(()=>{if(catalog?.products?.length)setSku(prev=>catalog.products.some(x=>x.sku===prev)?prev:catalog.products[0].sku)},[catalog]);
 useEffect(()=>{if(catalog?.enabled===false){setMode('workspace');setSimulationResult(null)}},[catalog?.enabled]);
 function switchMode(next){setMode(next);setNotice(null);}
 function changeSku(next){setSku(next);setSimulationResult(null);setNotice(null);}
 async function train(e){
  e.preventDefault();if(trainLock.current||!selected||![7,14,30].includes(horizon))return;
  trainLock.current=true;horizonChosen.current=true;setTraining(true);setNotice(null);
  try{
   const {data}=await api.post(simulated?'/forecast/train-simulation':'/forecast/train',simulated?{sku,horizon}:{productId:pid,horizon});
   if(simulated)setSimulationResult(data);
   else{await client.cancelQueries({queryKey:keys.forecast(pid)});client.setQueryData(keys.forecast(pid),data);}
   setActiveView('summary');
   setNotice({type:'success',message:'XGBoost Regressor berhasil dilatih dan hasil evaluasi telah dihitung.'});
  }catch(e){setNotice({type:'error',message:errorMessage(e)})}
  finally{trainLock.current=false;setTraining(false)}
 }
 return <>
  <SectionHead title="Prediksi penjualan" subtitle="Perkirakan penjualan mendatang dan rencanakan persediaan."/>
  {notice?<Notice type={notice.type} onClose={()=>setNotice(null)}>{notice.message}</Notice>:(simulated?simulationQuery.error:productQuery.error||latest.error)&&<Notice type="error">{errorMessage(simulated?simulationQuery.error:productQuery.error||latest.error)}</Notice>}
  <section className="panel predict-controls phase5-controls">
   <div className="panel-head"><div><h2>Jalankan model</h2><p>Data workspace memerlukan minimal 90 hari riwayat lengkap sebelum hari ini.</p></div>{catalog?.enabled&&<div className="forecast-switch" role="group" aria-label="Sumber data">
    <button type="button" aria-pressed={!simulated} disabled={training} onClick={()=>switchMode('workspace')}>Workspace</button>
    <button type="button" aria-pressed={simulated} disabled={training} onClick={()=>switchMode('simulation')}>Simulasi penelitian</button>
   </div>}</div>
   {simulated&&<div className="research-source"><Info size={18}/><div><b>Dataset sintetis · {catalog.days} hari · {catalog.products.length} produk</b><p>{shortDate(catalog.from)} – {shortDate(catalog.to)}. Pola ritel UCI Online Retail (CC BY 4.0). Tidak masuk ke transaksi atau stok workspace. <a href="https://doi.org/10.24432/C5BW33" target="_blank" rel="noreferrer">Sumber dataset</a>.</p></div></div>}
   {!simulated&&productQuery.isPending?<Loading/>:<form className="predict-form" onSubmit={train}>
    <div className="field"><span>Pilih produk</span><SelectField label="Pilih produk" value={simulated?sku:pid} onChange={simulated?changeSku:v=>{setPid(v);setNotice(null)}} disabled={training} placeholder="Pilih produk" options={simulated?(catalog?.products||[]).map(p=>({value:p.sku,label:p.name+' · '+p.frequency})):products.map(p=>({value:p._id,label:p.name+(p.isDemo?' (simulasi)':'')}))}/></div>
    <div className="field"><span>Periode prediksi</span><SelectField label="Periode prediksi" value={horizon} onChange={v=>{horizonChosen.current=true;setHorizon(Number(v))}} disabled={training} options={[7,14,30].map(x=>({value:String(x),label:x+' hari ke depan'}))}/></div>
    <button className="btn btn-primary" disabled={!selected||training} type="submit"><BrainCircuit size={18}/>{training?'Memproses...':'Latih & Prediksi'}<ArrowRight size={16}/></button>
   </form>}
   {simulated&&<div className="phase5-reset"><button type="button" className="btn btn-ghost" disabled={training||!simulationResult} onClick={()=>{setSimulationResult(null);setNotice(null)}}><RotateCcw size={16}/>Reset hasil simulasi</button></div>}
  </section>
  {training?<div className="training-state" role="status"><div className="ml-loader"/><div><b>Model sedang memproses histori...</b><p>Melatih XGBoost, menghitung estimasi, dan menguji hasilnya.</p></div></div>:!simulated&&latest.isPending&&pid?<Loading text="Memuat hasil prediksi..."/>:result?.predictions?.length?<ForecastResult key={simulated?sku:pid} result={result} selected={selected} horizon={horizon} activeView={activeView} onView={setActiveView} onTrain={train}/>:<div className="panel"><Empty icon={BrainCircuit} title="Belum ada hasil prediksi" subtitle="Pilih produk dan periode untuk menjalankan model."/></div>}
 </>
}

const estimate=n=>Number.isFinite(Number(n))&&n!=null?Number(n).toLocaleString('id-ID',{maximumFractionDigits:2,minimumFractionDigits:0}):'—';
const views=[['summary','Ringkasan',ChartNoAxesCombined],['daily','Prediksi harian',CalendarDays],['evaluation','Evaluasi model',ClipboardList]];
const axisDateFormat=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',timeZone:'UTC'});
function ForecastDateTick({x,y,payload,yearTicks}){
 const date=payload.value;
 return <text className="forecast-date-tick" x={x} y={y} textAnchor="middle" fill="var(--muted)" fontSize={11}><tspan x={x} dy="0.8em">{axisDateFormat.format(new Date(date+'T00:00:00Z'))}</tspan>{yearTicks.has(date)&&<tspan x={x} dy="1.3em" fontSize={10}>{date.slice(0,4)}</tspan>}</text>;
}
function ForecastResult({result,selected,horizon,activeView,onView,onTrain}){
 const [chartWidth,setChartWidth]=useState(0);
 const predictions=result.predictions, history=result.history||[], backtest=result.metrics?.horizonBacktest;
 const total=predictions.reduce((sum,x)=>sum+Number(x.quantity),0);
 const average=total/predictions.length;
 const previous=history.slice(-Number(result.horizon));
 const pastTotal=previous.length===Number(result.horizon)?previous.reduce((sum,x)=>sum+Number(x.quantity),0):null;
 const change=pastTotal>0&&predictions.length===Number(result.horizon)?(total/pastTotal-1)*100:null;
 const legacy=result.metrics?.experiment?.modelVersion!=='salestra-xgb-single-v1';
 const mismatch=Number(result.horizon)!==horizon;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const stale=!result.simulation&&predictions[0].date!==today;
 const synthetic=!!result.simulation||/sintetis|simulasi|synthetic/i.test(result.dataSource||'')||(!result.dataSource&&!!selected?.isDemo);
 const period=shortDate(predictions[0].date)+' – '+shortDate(predictions.at(-1).date);
 const chart=[...history.map(x=>({date:x.date,actual:x.quantity,forecast:null})),...predictions.map(x=>({date:x.date,actual:null,forecast:x.quantity}))];
 // Keep the beginning and end of the series visible without crowding small screens.
 const tickCount=Math.min(chart.length,Math.max(2,Math.min(10,Math.floor((chartWidth-70)/80)+1)));
 const tickDates=Array.from({length:tickCount},(_,i)=>chart[Math.round(i*(chart.length-1)/Math.max(1,tickCount-1))].date);
 const yearTicks=new Set(tickDates.filter((date,i)=>i===0||date.slice(0,4)!==tickDates[i-1].slice(0,4)));
 const firstForecast=history.length;
 if(firstForecast>0)chart[firstForecast-1].forecast=chart[firstForecast-1].actual;
 return <div className="forecast-results">
  <section className="forecast-result-heading"><div><h2>{result.productName||selected?.name}</h2><p>{result.horizon} hari · {period}</p></div><div className="forecast-badges">{legacy&&<Badge tone="neutral">Versi sebelumnya</Badge>}<Badge tone="neutral">{synthetic?'Data simulasi':result.dataSource||'Sumber tidak tercatat'}</Badge></div></section>
  {(legacy||mismatch||stale)&&<div className="forecast-status" role="status"><AlertTriangle size={20}/><div><strong>{legacy?'Hasil model sebelumnya':mismatch?'Periode belum diperbarui':'Periode hasil belum sesuai hari ini'}</strong><p>{legacy?'Latih ulang untuk menggunakan konfigurasi XGBoost terbaru. ':''}{mismatch?'Menampilkan '+result.horizon+' hari, bukan '+horizon+' hari yang dipilih. ':''}{stale?'Untuk perkiraan stok hari ini, lengkapi riwayat hingga kemarin.':''}</p></div><button className="btn btn-outline" type="button" onClick={onTrain}>Perbarui prediksi <RotateCcw size={15}/></button></div>}
  <nav className="forecast-views" data-view={activeView} aria-label="Tampilan hasil prediksi">{views.map(([id,label,Icon])=><button key={id} type="button" aria-pressed={activeView===id} onClick={()=>onView(id)}><Icon size={17}/><span>{label}</span></button>)}</nav>
  {activeView==='summary'&&<div className="forecast-view-content">
   <div className="metric-grid forecast-summary">
    <div className="metric-card estimate-main"><span>Perkiraan total terjual</span><strong>≈ {int(Math.round(total))} <em>unit</em></strong><small>Estimasi model {estimate(total)} unit · {result.horizon} hari</small></div>
    <div className="metric-card"><span>Rata-rata per hari</span><strong>{estimate(average)} <em>unit</em></strong><small>Perkiraan, bukan jumlah transaksi pasti</small></div>
    <div className="metric-card"><span>Dibanding periode sebelumnya</span><strong className={change==null||change===0?'':change>0?'trend-positive':'trend-negative'}>{change==null?'—':(change>0?'+':'')+metric(change,'%')}</strong><small>{change==null?'Belum ada pembanding setara':(change<0?'Turun':change>0?'Naik':'Tetap')+' dari '+estimate(pastTotal)+' unit pada '+result.horizon+' hari terakhir'}</small></div>
   </div>
   <section className="panel forecast-chart-panel"><div className="panel-head"><div><h2>Tren penjualan</h2><p>Jumlah unit per hari · historis dan perkiraan mendatang</p></div><div className="chart-legend"><span><i style={{background:'#5E79C9'}}/>Historis</span><span><i className="forecast-dash"/>Prediksi</span></div></div>
    <div className="chart-area"><ResponsiveContainer width="100%" height={294} onResize={width=>setChartWidth(width)}><LineChart data={chart} margin={{top:12,right:12,left:-15,bottom:4}}><CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 4"/><XAxis dataKey="date" ticks={tickDates} interval={0} height={57} tickMargin={21} padding={{left:14,right:16}} tick={<ForecastDateTick yearTicks={yearTicks}/>} axisLine={false} tickLine={false}/><YAxis tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><Tooltip content={<ForecastTooltip/>}/><Line isAnimationActive={false} dataKey="actual" name="actual" stroke="#5E79C9" strokeWidth={2.5} dot={false}/><Line isAnimationActive={false} dataKey="forecast" name="forecast" stroke="var(--brand)" strokeWidth={2.5} strokeDasharray="6 4" dot={false}/></LineChart></ResponsiveContainer></div>
   </section>
   <InventoryEstimate result={result} product={selected}/>
   <section className="panel forecast-eval-preview"><div className="metric-card"><span>MAE satu langkah</span><strong>{result.metrics?.mae==null?'—':Number(result.metrics.mae).toFixed(2)}</strong><small>Rata-rata selisih dari penjualan pada {int(result.metrics?.testCount)} hari uji (unit/hari)</small></div><div><h2>Seberapa dekat perkiraannya?</h2><p>{backtest?.available?'Lihat hasil pengujian untuk periode '+result.horizon+' hari dan perbandingan dengan pola penjualan sebelumnya.':'Evaluasi '+result.horizon+' hari belum tersedia. Galat satu hari tidak sama dengan akurasi seluruh periode.'}</p><button className="btn btn-outline" type="button" onClick={()=>onView('evaluation')}>Lihat evaluasi <ArrowRight size={16}/></button></div></section>
  </div>}
  {activeView==='daily'&&<DailyPredictions predictions={predictions} total={total}/>}
  {activeView==='evaluation'&&<div className="forecast-view-content">
   <ForecastEvaluation result={result}/>
   <ForecastDetails metrics={result.metrics}/>
   <PredictionExplanation key={result._id||result.horizon} result={result}/>
  </div>}
 </div>
}

function ForecastTooltip({active,payload,label}){
 if(!active||!payload?.length)return null;
 const point=payload[0].payload, historical=point.actual!=null;
 return <div className="forecast-chart-tooltip"><strong>{shortDate(label)}</strong><span>{historical?'Historis':'Prediksi'}: {estimate(historical?point.actual:point.forecast)} unit</span></div>
}
function DailyPredictions({predictions,total}){
 const [page,setPage]=useState(0),size=7,pages=Math.ceil(predictions.length/size),offset=page*size;
 return <section className="panel forecast-daily"><div className="panel-head"><div><h2>Rincian prediksi</h2><p>Angka desimal menunjukkan perkiraan model, bukan barang yang benar-benar terjual.</p></div><div className="daily-total"><span>Total estimasi</span><strong>{estimate(total)} unit</strong></div></div>
  <div className="table-scroll"><table className="data-table"><thead><tr><th>Tanggal</th><th>Estimasi terjual (unit)</th></tr></thead><tbody key={page}>{predictions.slice(offset,offset+size).map(x=><tr key={x.date}><td>{shortDate(x.date)}</td><td className="row-strong">{estimate(x.quantity)}</td></tr>)}</tbody></table></div>
  <div className="forecast-pagination"><span>{offset+1}–{Math.min(offset+size,predictions.length)} dari {predictions.length} hari</span><div><button className="btn btn-outline" type="button" aria-label="Halaman sebelumnya" disabled={page===0} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={18}/></button><span>{page+1} / {pages}</span><button className="btn btn-outline" type="button" aria-label="Halaman berikutnya" disabled={page>=pages-1} onClick={()=>setPage(p=>p+1)}><ChevronRight size={18}/></button></div></div>
 </section>
}

function ForecastEvaluation({result}){
 const m=result.metrics||{},b=m.horizonBacktest, delta=b?.available?b.baseline.mae-b.xgboost.mae:null;
 return <section className="panel forecast-evaluation"><div className="panel-head"><div><h2>Evaluasi prediksi {result.horizon} hari</h2><p>Pengujian terhadap histori yang tidak digunakan untuk melatih model.</p></div></div>
 <div className="forecast-eval-metrics"><div><span>Rata-rata meleset per hari (MAE)</span><strong>{metric(m.mae,' unit')}</strong><small>{int(m.testCount)} hari uji satu langkah</small></div><div><span>MAE periode {result.horizon} hari</span><strong>{metric(b?.xgboost?.mae,' unit')}</strong><small>{b?.available?'Rata-rata galat per hari dalam blok prediksi':'Belum dapat dievaluasi'}</small></div><div><span>Perbandingan pola mingguan</span><strong>{delta==null?'—':delta>0?'Lebih rendah':delta<0?'Lebih tinggi':'Setara'}</strong><small>{delta==null?'Belum tersedia':'Galat MAE XGBoost terhadap baseline'}</small></div></div>
 {b?.available?<><div className="table-scroll"><table className="data-table"><thead><tr><th>Metode</th><th>MAE (unit)</th><th>RMSE (unit)</th><th>MAPE</th><th>WAPE</th></tr></thead><tbody>{[['XGBoost',b.xgboost],['Pola mingguan (baseline)',b.baseline]].map(([name,v])=><tr key={name}><td>{name}</td><td>{metric(v.mae)}</td><td>{metric(v.rmse)}</td><td>{metric(v.mape,'%')}</td><td>{metric(v.wape,'%')}</td></tr>)}</tbody></table></div><div className="table-footer">{b.blocks} blok × {b.horizon} hari · {b.xgboost.testCount} observasi · {b.xgboost.excludedZeros} aktual nol dikecualikan dari MAPE · {b.unusedDays} hari sisa</div></>:<div className="forecast-note"><Info size={18}/><p>{b?.reason||'Latih ulang untuk memperoleh evaluasi periode.'} {b?.holdoutDays!=null?'Tersedia '+b.holdoutDays+' hari uji. ':''}Hasil prediksi masih dapat ditampilkan, tetapi kualitas untuk periode itu belum terukur.</p></div>}
 <details className="forecast-help"><summary>Arti metrik pengujian</summary><dl><dt>MAE</dt><dd>Rata-rata selisih absolut dalam unit. Makin kecil makin dekat.</dd><dt>RMSE</dt><dd>Galat dalam unit yang memberi bobot lebih besar pada kesalahan besar.</dd><dt>MAPE</dt><dd>Rata-rata persentase galat pada penjualan aktual positif; bukan persentase akurasi.</dd><dt>WAPE</dt><dd>Total galat absolut dibagi total penjualan aktual. Nilai tinggi berarti galat relatif besar.</dd><dt>Baseline</dt><dd>Pembanding sederhana dari pola 7 hari sebelumnya, bukan model XGBoost tambahan.</dd></dl><p>Prediksi periode diuji tanpa membaca penjualan masa depan di dalam blok. Hasil simulasi tidak menjamin akurasi pada usaha nyata.</p></details>
 </section>
}
