import React,{useState} from 'react';
import {SelectField} from './FormControls';
import {Info} from 'lucide-react';
import {int,shortDate} from '../lib/api';
import {Badge} from './UI';

const modelNames={robust:'XGBoost galat absolut',trend:'XGBoost + tren linear',original:'XGBoost awal',regularized:'Pohon lebih sederhana',extended:'Fitur tambahan'};
const featureNames={
 lag21:'Penjualan 21 hari sebelumnya',lag28:'Penjualan 28 hari sebelumnya',
 median28:'Median penjualan hingga 28 hari',zero_share28:'Proporsi hari tanpa penjualan (hingga 28 hari)',
 positive_mean28:'Rata-rata saat terjual (hingga 28 hari)',days_since_sale:'Jarak sejak penjualan terakhir (maks. 29 hari)',
 dayofweek:'Hari dalam minggu',month:'Bulan',dayofyear:'Hari dalam tahun',is_weekend:'Akhir pekan',lag1:'Penjualan 1 hari sebelumnya',lag7:'Penjualan 7 hari sebelumnya',lag14:'Penjualan 14 hari sebelumnya',rolling7:'Rata-rata 7 hari',rolling14:'Rata-rata 14 hari',rolling7_std:'Variasi 7 hari',lag_change:'Perubahan lag 1 dan 7',is_month_end:'Akhir bulan'};
const number=(v,unit='')=>v==null?'—':Number(v).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+unit;

export function ForecastDetails({metrics}){
 const experiment=metrics?.experiment,quality=metrics?.dataQuality,features=metrics?.featureImportance;
 if(!experiment)return null;
 const selected=experiment.candidates.find(c=>c.id===experiment.selected);
 return <div className="forecast-details">
  <section className="panel">
   <div className="panel-head"><div><h2>Pemilihan model</h2><p>{experiment.folds} validasi kronologis × {experiment.validationHorizon} hari, sebelum data uji akhir.</p></div><Badge tone="success">{modelNames[experiment.selected]}</Badge></div>
   <div className="table-scroll"><table className="data-table"><thead><tr><th>Konfigurasi</th><th>Jumlah pohon</th><th>Kedalaman</th><th>MAE validasi</th></tr></thead><tbody>{experiment.candidates.map(c=><tr key={c.id}><td>{modelNames[c.id]} {c.id===experiment.selected&&<Badge tone="success">Terpilih</Badge>}</td><td>{c.parameters.n_estimators}</td><td>{c.parameters.max_depth}</td><td>{Number(c.mae).toFixed(4)}</td></tr>)}</tbody></table></div>
   <div className="table-footer">Pelatihan sampai {shortDate(experiment.trainingEnd)} · Pengujian mulai {shortDate(experiment.holdoutStart)} · Learning rate terpilih {selected?.parameters.learning_rate}</div>
   {(experiment.selected==='robust'||experiment.sparseHistory)&&<div className="disclaimer"><Info size={18}/><p>{experiment.sparseHistory?'Setidaknya separuh hari dalam data latih tidak memiliki penjualan. Kandidat galat absolut dinonaktifkan untuk mengurangi risiko prediksi mendekati nol.':'Model ini memperkirakan penjualan tipikal. Lonjakan sesekali dapat membuat kebutuhan aktual lebih tinggi.'} Periksa juga total penjualan sebelum menentukan stok.</p></div>}
   <div className="disclaimer"><Info size={18}/><p>Model dipilih berdasarkan MAE validasi terkecil, bukan data pengujian akhir. Model awal dapat tetap terpilih apabila lebih baik. {experiment.validationHorizon!==metrics.horizonBacktest?.horizon?'Horizon validasi lebih pendek karena jumlah data terbatas.':''}</p></div>
  </section>
  <div className="prediction-grid">
   <section className="panel"><div className="panel-head"><div><h2>Kualitas data &amp; pengujian</h2><p>Data harian lengkap sebelum pelatihan.</p></div></div>
    <dl className="forecast-facts"><div><dt>Periode historis</dt><dd>{shortDate(quality.from)} – {shortDate(quality.to)}</dd></div><div><dt>Hari lengkap / penjualan nol</dt><dd>{int(quality.days)} / {int(quality.zeroDays)}</dd></div><div><dt>MAE satu langkah</dt><dd>{number(metrics.mae,' unit')}</dd></div><div><dt>MAPE satu langkah</dt><dd>{number(metrics.mape,'%')}</dd></div><div><dt>RMSE satu langkah</dt><dd>{number(metrics.rmse,' unit')}</dd></div><div><dt>WAPE satu langkah</dt><dd>{number(metrics.wape,'%')}</dd></div><div><dt>Waktu komputasi Python</dt><dd>{number(metrics.elapsedSeconds,' detik')}</dd></div></dl>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>Fitur yang digunakan model</h2><p>{experiment.selected==='trend'?'Gain pohon untuk variasi harian. Tren sebelum data uji: '+experiment.trendSlopePerDay+' unit/hari.':'Kepentingan relatif berdasarkan gain, bukan hubungan sebab akibat.'}</p></div></div><div className="feature-list">{features?.map(f=><div className="feature-row" key={f.feature}><div><span>{featureNames[f.feature]||f.feature}</span><strong>{number(f.gainPercent,'%')}</strong></div><div className="feature-track"><div style={{width:Math.max(0,Math.min(100,f.gainPercent))+'%'}}/></div></div>)}</div></section>
  </div>
 </div>;
}

export function InventoryEstimate({result,product}){
 if(!product||!result.predictions?.length)return null;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const fresh=result.simulation||result.predictions[0].date===today;
 const total=Math.ceil(result.predictions.reduce((sum,p)=>sum+Math.round(Number(p.quantity)*10),0)/10);
 const gap=Math.max(0,total-product.stock);
 return <section className="panel"><div className="panel-head"><div><h2>Perkiraan kebutuhan stok</h2><p>Estimasi penjualan {result.horizon} hari dibandingkan dengan {result.simulation?'stok asumsi simulasi':'stok saat ini'}.</p></div></div>
 {fresh?<><dl className="forecast-facts inventory-facts"><div><dt>Kebutuhan dibulatkan ke atas</dt><dd>{int(total)} unit</dd></div><div><dt>{result.simulation?'Stok asumsi':'Stok saat ini'}</dt><dd>{int(product.stock)} unit</dd></div><div><dt>Selisih kebutuhan</dt><dd>{int(gap)} unit</dd></div></dl><div className="disclaimer"><Info size={18}/><p>{result.simulation?'Stok simulasi merupakan asumsi sekitar tujuh hari dari rata-rata 28 hari terakhir, minimal 5 unit. ':''}Perkiraan kasar berdasarkan histori penjualan, bukan permintaan pasti. Belum memperhitungkan penjualan hari ini, stok pengaman atau barang dalam perjalanan. Tidak mengubah stok.</p></div></>:<div className="disclaimer"><Info size={18}/><p>Histori belum berakhir kemarin atau hasil prediksi sudah lama. Lengkapi histori dan latih ulang sebelum membandingkan dengan stok hari ini.</p></div>}
 </section>
}


export function PredictionExplanation({result}){
 const explanation=result.metrics?.explanation;
 const days=explanation?.days||[];
 const [date,setDate]=useState('');
 const day=days.find(d=>d.date===date)||days[0];
 if(!day)return <section className="panel"><div className="panel-head"><div><h2>Mengapa prediksi ini muncul?</h2><p>Latih ulang untuk melihat kontribusi fitur TreeSHAP.</p></div></div></section>;
 const sorted=[...day.features].sort((a,b)=>Math.abs(b.contribution)-Math.abs(a.contribution));
 const max=Math.max(.001,...sorted.map(f=>Math.abs(f.contribution)));
 const top=sorted[0];
 const signed=n=>(n>0?'+':'')+number(n);
 return <section className="panel phase5-explanation">
  <div className="panel-head"><div><h2>Mengapa prediksi ini muncul?</h2><p>Kontribusi TreeSHAP pada hasil prediksi harian.</p></div><div className="explain-date"><SelectField label="Tanggal interpretasi" value={day.date} onChange={setDate} options={days.map(d=>({value:d.date,label:shortDate(d.date)}))}/></div></div>
  <p className="shap-sentence">{top&&Math.abs(top.contribution)>=.005?<><b>{featureNames[top.feature]||top.feature}</b> memberi kontribusi terbesar pada {shortDate(day.date)}. Fitur ini {top.contribution>0?'menambah':'mengurangi'} estimasi sebesar {number(Math.abs(top.contribution))} unit.</>:'Kontribusi setiap fitur kurang dari 0,005 unit pada tanggal ini.'}</p>
  <div className="shap-summary"><div><span>Nilai dasar pohon</span><strong>{number(day.bias,' unit')}</strong></div>{explanation.trendAdjusted&&<div><span>Komponen tren linear</span><strong>{signed(day.trendBase)}</strong></div>}<div><span>Prediksi sebelum batas</span><strong>{number(day.raw,' unit')}</strong></div><div><span>Estimasi akhir</span><strong>{number(day.prediction,' unit')}</strong></div></div>
  <div className="shap-list" aria-label="Kontribusi fitur">{sorted.map(f=><div className="shap-row" key={f.feature}><div><b>{featureNames[f.feature]||f.feature}</b><small>Nilai fitur {number(f.value)}</small></div><span className="shap-track" aria-hidden="true"><i className={f.contribution<0?'negative':'positive'} style={{width:Math.abs(f.contribution)/max*100+'%'}}/></span><strong className={f.contribution<0?'negative':'positive'}>{signed(f.contribution)} unit</strong></div>)}</div>
  <div className="disclaimer"><Info size={18}/><p>Nilai positif menaikkan estimasi terhadap nilai dasar, nilai negatif menurunkannya. {explanation.trendAdjusted?'Fitur lag dan rata-rata pada model tren telah dikurangi tren linear; komponen tren ditambahkan terpisah. ':''}{day.adjustment!==0?'Penyesuaian batas prediksi sebesar '+signed(day.adjustment)+' unit diterapkan sebelum pembulatan. ':''} Hari berikutnya dapat menggunakan prediksi sebelumnya sebagai input. Kontribusi menjelaskan model, bukan sebab-akibat penjualan.</p></div>
 </section>
}
