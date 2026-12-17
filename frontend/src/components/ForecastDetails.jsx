import React from 'react';
import {Info} from 'lucide-react';
import {int,shortDate} from '../lib/api';
import {Badge} from './UI';

const modelNames={trend:'XGBoost + tren linear',original:'XGBoost awal',regularized:'Pohon lebih sederhana',extended:'Fitur tambahan'};
const featureNames={dayofweek:'Hari dalam minggu',month:'Bulan',dayofyear:'Hari dalam tahun',is_weekend:'Akhir pekan',lag1:'Penjualan 1 hari sebelumnya',lag7:'Penjualan 7 hari sebelumnya',lag14:'Penjualan 14 hari sebelumnya',rolling7:'Rata-rata 7 hari',rolling14:'Rata-rata 14 hari',rolling7_std:'Variasi 7 hari',lag_change:'Perubahan lag 1 dan 7',is_month_end:'Akhir bulan'};
const number=(v,unit='')=>v==null?'—':Number(v).toFixed(2)+unit;

export function ForecastDetails({metrics}){
 const experiment=metrics?.experiment,quality=metrics?.dataQuality,features=metrics?.featureImportance;
 if(!experiment)return null;
 const selected=experiment.candidates.find(c=>c.id===experiment.selected);
 return <div className="forecast-details">
  <section className="panel">
   <div className="panel-head"><div><h2>Pemilihan model</h2><p>{experiment.folds} validasi kronologis × {experiment.validationHorizon} hari, sebelum data uji akhir.</p></div><Badge tone="success">{modelNames[experiment.selected]}</Badge></div>
   <div className="table-scroll"><table className="data-table"><thead><tr><th>Konfigurasi</th><th>Jumlah pohon</th><th>Kedalaman</th><th>MAE validasi</th></tr></thead><tbody>{experiment.candidates.map(c=><tr key={c.id}><td>{modelNames[c.id]} {c.id===experiment.selected&&<Badge tone="success">Terpilih</Badge>}</td><td>{c.parameters.n_estimators}</td><td>{c.parameters.max_depth}</td><td>{Number(c.mae).toFixed(4)}</td></tr>)}</tbody></table></div>
   <div className="table-footer">Pelatihan sampai {shortDate(experiment.trainingEnd)} · Pengujian mulai {shortDate(experiment.holdoutStart)} · Learning rate terpilih {selected?.parameters.learning_rate}</div>
   <div className="disclaimer"><Info size={18}/><p>Model dipilih berdasarkan MAE validasi terkecil, bukan data pengujian akhir. Model awal dapat tetap terpilih apabila lebih baik. {experiment.validationHorizon!==metrics.horizonBacktest?.horizon?'Horizon validasi lebih pendek karena jumlah data terbatas.':''}</p></div>
  </section>
  <div className="prediction-grid">
   <section className="panel"><div className="panel-head"><div><h2>Kualitas data &amp; pengujian</h2><p>Data harian lengkap sebelum pelatihan.</p></div></div>
    <dl className="forecast-facts"><div><dt>Periode historis</dt><dd>{shortDate(quality.from)} – {shortDate(quality.to)}</dd></div><div><dt>Hari lengkap / penjualan nol</dt><dd>{int(quality.days)} / {int(quality.zeroDays)}</dd></div><div><dt>RMSE satu langkah</dt><dd>{number(metrics.rmse,' unit')}</dd></div><div><dt>WAPE satu langkah</dt><dd>{number(metrics.wape,'%')}</dd></div><div><dt>Waktu komputasi Python</dt><dd>{number(metrics.elapsedSeconds,' detik')}</dd></div></dl>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>Fitur yang digunakan model</h2><p>{experiment.selected==='trend'?'Gain pohon untuk variasi harian. Tren sebelum data uji: '+experiment.trendSlopePerDay+' unit/hari.':'Kepentingan relatif berdasarkan gain, bukan hubungan sebab akibat.'}</p></div></div><div className="feature-list">{features?.map(f=><div className="feature-row" key={f.feature}><div><span>{featureNames[f.feature]||f.feature}</span><strong>{number(f.gainPercent,'%')}</strong></div><div className="feature-track"><div style={{width:Math.max(0,Math.min(100,f.gainPercent))+'%'}}/></div></div>)}</div></section>
  </div>
 </div>;
}

export function InventoryEstimate({result,product}){
 if(!product||!result.predictions?.length)return null;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const fresh=result.predictions[0].date===today;
 const total=Math.ceil(result.predictions.reduce((sum,p)=>sum+Number(p.quantity),0));
 const gap=Math.max(0,total-product.stock);
 return <section className="panel"><div className="panel-head"><div><h2>Perkiraan kebutuhan stok</h2><p>Estimasi penjualan {result.horizon} hari dibandingkan dengan stok saat ini.</p></div></div>
 {fresh?<><dl className="forecast-facts inventory-facts"><div><dt>Estimasi total penjualan</dt><dd>{int(total)} unit</dd></div><div><dt>Stok saat ini</dt><dd>{int(product.stock)} unit</dd></div><div><dt>Selisih kebutuhan</dt><dd>{int(gap)} unit</dd></div></dl><div className="disclaimer"><Info size={18}/><p>Perkiraan kasar berdasarkan histori penjualan, bukan permintaan pasti. Belum memperhitungkan penjualan hari ini, stok pengaman atau barang dalam perjalanan. Tidak mengubah stok.</p></div></>:<div className="disclaimer"><Info size={18}/><p>Histori belum berakhir kemarin atau hasil prediksi sudah lama. Lengkapi histori dan latih ulang sebelum membandingkan dengan stok hari ini.</p></div>}
 </section>
}
