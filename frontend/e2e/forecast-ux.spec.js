import {test,expect} from '@playwright/test';

const iso=(start,i)=>new Date(Date.parse(start)+i*86400000).toISOString().slice(0,10);
const history=Array.from({length:30},(_,i)=>({date:iso('2026-11-27',i),quantity:i<22?2:1}));
const preds=Array.from({length:30},(_,i)=>({date:iso('2026-12-27',i),quantity:i===0?2.4:i===1?0:1.3}));
const oldResult={productName:'Beras Premium 1 kg',horizon:30,dataSource:'Memuat data sintetis',history,predictions:preds,metrics:{mae:1.28,rmse:1.82,mape:41.75,wape:89.01,testCount:16,experiment:{selected:'legacy'},dataQuality:{from:'2026-09-28',to:'2026-12-26',days:90,zeroDays:25},featureImportance:[{feature:'dayofweek',gainPercent:34}],horizonBacktest:{available:false,holdoutDays:16,reason:'Data uji belum cukup untuk satu blok horizon lengkap.'},explanation:{days:[{date:preds[0].date,bias:1.73,raw:2.37,prediction:2.4,adjustment:0,features:[{feature:'dayofweek',value:6,contribution:.65}]}]}}};

test('saved forecast, clear horizon, daily pagination and technical details',async({page},info)=>{
 let trained=null;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 await page.addInitScript(()=>{localStorage.setItem('umkm_token','test-only');localStorage.setItem('umkm_user',JSON.stringify({name:'Penguji'}));localStorage.setItem('umkm_token:activity',String(Date.now()));});
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  const routes={'/api/auth/me':{user:{name:'Penguji'}},'/api/products':[{_id:'demo',name:'Beras Premium 1 kg',stock:8,isDemo:true}],'/api/demo/status':{enabled:false},'/api/forecast/latest':oldResult};
  if(path==='/api/forecast/train'){trained=route.request().postDataJSON();return route.fulfill({json:{...oldResult,horizon:trained.horizon,predictions:Array.from({length:trained.horizon},(_,i)=>({date:iso(today,i),quantity:2.4})),metrics:{...oldResult.metrics,experiment:{modelVersion:'salestra-xgb-single-v1'}}},headers});}
  return route.fulfill({json:routes[path]??null,headers});
 });
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/prediksi');
 await expect(page.getByLabel('Periode prediksi')).toContainText('30 hari');
 await expect(page.getByText('Versi sebelumnya',{exact:true}).first()).toBeVisible();
 await expect(page.getByText('Data simulasi',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Tren penjualan'})).toBeVisible();
 const ticks=page.locator('.forecast-date-tick');
 await expect(ticks.first()).toContainText('27 Nov');
 await expect(ticks.first()).toContainText('2026');
 await expect(ticks.last()).toContainText('25 Jan');
 await expect.poll(async()=>(await ticks.allTextContents()).some(t=>t.includes('2027'))).toBe(true);
 await expect.poll(()=>ticks.first().evaluate(el=>{
  const chart=el.closest('svg');
  const gridLines=Array.from(chart.querySelectorAll('.recharts-cartesian-grid-horizontal line'));
  const baseline=Math.max(...gridLines.map(line=>line.getBoundingClientRect().bottom));
  return gridLines.length>0&&el.getBoundingClientRect().top-baseline>=20;
 })).toBe(true);
 await expect.poll(()=>ticks.evaluateAll(labels=>{
  const bounds=document.querySelector('.forecast-chart-panel .chart-area').getBoundingClientRect();
  const rects=labels.map(el=>el.getBoundingClientRect());
  return rects.length>=2&&rects.length<=10&&rects.every((r,i)=>r.left>=bounds.left-1&&r.right<=bounds.right+1&&(!i||rects[i-1].right+4<=r.left));
 })).toBe(true);
 await expect(page.getByRole('heading',{name:'Evaluasi prediksi 30 hari'})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('summary.png'),fullPage:true,animations:'disabled'});
 await page.getByLabel('Periode prediksi').click();
 await page.getByRole('option',{name:'7 hari ke depan'}).click();
 await expect(page.getByText(/Menampilkan 30 hari, bukan 7 hari/)).toBeVisible();
 await page.getByRole('button',{name:'Prediksi harian',exact:true}).click();
 await expect(page.locator('.forecast-daily tbody tr')).toHaveCount(7);
 await expect(page.locator('.forecast-views')).toHaveAttribute('data-view','daily');
 expect(await page.locator('.forecast-views').evaluate(el=>getComputedStyle(el,'::before').transitionDuration)).not.toBe('0s');
 expect(await page.locator('.forecast-daily tbody tr').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('forecast-row-enter');
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await page.locator('.forecast-daily tbody tr').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 expect(await page.locator('.forecast-views').evaluate(el=>getComputedStyle(el,'::before').content)).toBe('none');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect(page.getByText('1–7 dari 30 hari')).toBeVisible();
 await page.getByRole('button',{name:'Halaman berikutnya'}).click();
 await expect(page.getByText('8–14 dari 30 hari')).toBeVisible();
 await page.screenshot({path:info.outputPath('daily.png'),fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Evaluasi model',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Evaluasi prediksi 30 hari'})).toBeVisible();
 await expect(page.getByText('Belum dapat dievaluasi')).toBeVisible();
 await expect(page.getByText('Data masukan: Minggu')).toBeVisible();
 await page.getByText('Arti metrik pengujian',{exact:true}).click();
 await expect(page.getByText(/bukan persentase akurasi/)).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('evaluation.png'),fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Perbarui prediksi'}).click();
 await expect(page.getByRole('heading',{name:'Tren penjualan'})).toBeVisible();
 await expect(page.getByText('Versi sebelumnya',{exact:true})).toHaveCount(0);
 expect(trained.horizon).toBe(7);
 await expect(page.getByText('Tambahan stok estimasi')).toBeVisible();
 await expect(page.getByRole('button',{name:'Ringkasan',exact:true})).toHaveAttribute('aria-pressed','true');
});
