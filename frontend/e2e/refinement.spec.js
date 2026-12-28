import {test,expect} from '@playwright/test';
const user={name:'Toko Demo',email:'demo@example.test'};
const product={_id:'123',name:'Kopi Susu',sku:'KOP-01',category:'Minuman',price:12000,stock:15,minStock:5};
async function setup(page){
 const calls=[];let inventory={...product},second=false;const laterUser={name:"Toko Kedua",email:"second@example.test"};
 await page.addInitScript(u=>{if(!sessionStorage.getItem('mock-init')){sessionStorage.setItem('mock-init','1');localStorage.setItem('umkm_token','test-token');localStorage.setItem('umkm_user',JSON.stringify(u));localStorage.setItem('umkm_token:activity',String(Date.now()));}},user);
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname.replace('/api','');
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  calls.push(path);
  if(path==='/auth/login'){second=true;return route.fulfill({json:{token:'second-token',user:laterUser},headers});}
  if(path==='/sales'&&req.method()==='POST'){
   const quantity=req.postDataJSON().quantity;inventory={...inventory,stock:inventory.stock-quantity};
   return route.fulfill({status:201,json:{stock:inventory.stock,sale:{_id:'sale-1',invoice:'INV-MOCK-1',productName:inventory.name,quantity,total:quantity*inventory.price,soldAt:'2026-12-16T01:00:00Z'}},headers});
  }
  if(path==='/sales/report'){
   const rows=[{_id:'111111111111111111111111',invoice:'INV-111111111111111111111111',legacyInvoice:'INV-legacy-actual',productName:'Kopi Susu',quantity:1,unitPrice:12000,total:12000,soldAt:'2026-12-16T01:00:00Z',isDemo:false},{_id:'222222222222222222222222',invoice:'INV-222222222222222222222222',legacyInvoice:'SIM90-20261216-001',productName:'Teh Melati',quantity:2,unitPrice:8000,total:16000,soldAt:'2026-12-16T01:00:00Z',isDemo:true}];
   const source=url.searchParams.get('source');const items=rows.filter(x=>source==='demo'?x.isDemo:source==='actual'?!x.isDemo:true);
   return route.fulfill({json:{items,summary:{count:items.length,revenue:items.reduce((a,x)=>a+x.total,0),units:items.reduce((a,x)=>a+x.quantity,0)},pages:1},headers});
  }
  const data={'/auth/me':{user:second?laterUser:user},'/analytics/summary':{products:1,stockUnits:15,lowStock:0,revenue30d:12000,sold30d:1,recentSales:[]},'/analytics/top-products':[{name:'Kopi Susu',units:1}],'/analytics/trend':[{date:'2026-12-16',revenue:12000}],'/demo/status':{enabled:true,seeded:false,seeded90:false},'/products':second?[{...product,_id:'456',name:'Teh Akun Kedua'}]:[inventory],'/demo/seed-90':{products:10,dailyRows:900,transactions:900}}[path]??[];
  await route.fulfill({json:data,headers});
 });
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Tren pendapatan'})).toBeVisible();
 return calls;
}
test('theme, responsive navigation, demo and duplicate validation',async({page})=>{
 const calls=await setup(page);
 await expect(page.getByRole('button',{name:'Muat simulasi 90 hari'})).toBeVisible();
 const count=calls.filter(p=>p==='/analytics/summary').length;
 await page.getByRole('button',{name:'90 hari',exact:true}).click();
 await expect.poll(()=>calls.filter(p=>p==='/analytics/trend').length).toBeGreaterThan(1);
 expect(calls.filter(p=>p==='/analytics/summary').length).toBe(count);
 await page.getByRole('button',{name:'Aktifkan mode malam'}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 if(await page.getByRole('button',{name:'Tutup sidebar'}).isVisible()){
  await page.getByRole('button',{name:'Tutup sidebar'}).click();
  await expect(page.getByRole('button',{name:'Tampilkan sidebar'})).toBeVisible();
  await page.getByRole('button',{name:'Tampilkan sidebar'}).click();
 }else await page.getByRole('button',{name:'Buka menu'}).click();
 await page.getByRole('link',{name:'Produk & Stok'}).click();
 await expect(page.getByText('Kopi Susu',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Tambah Produk',exact:true}).click();
 await page.getByRole('textbox',{name:'Nama produk'}).fill('  KOPI  SUSU  ');
 await expect(page.getByRole('textbox',{name:'Nama produk'})).toHaveAttribute('aria-invalid','true');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});
test('idle warning and automatic expiry',async({page})=>{
 await page.clock.install();
 await setup(page);
 await page.clock.fastForward(14*60_000+2000);
 await expect(page.getByText('Sesi akan berakhir',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Tetap masuk'}).click();
 await expect(page.getByText('Sesi akan berakhir',{exact:true})).toHaveCount(0);
 await page.clock.fastForward(15*60_000+2000);
 await expect(page).toHaveURL(/\/login$/);
 expect(await page.evaluate(()=>localStorage.getItem('umkm_token'))).toBeNull();
});

test('shared cache, mutation consistency and session isolation',async({page})=>{
 const calls=await setup(page);
 async function nav(name){const trigger=page.getByRole('button',{name:'Buka menu'});if(await trigger.isVisible())await trigger.click();await page.getByRole('navigation',{name:'Menu utama'}).getByRole('link',{name,exact:true}).click()}
 const initialTrend=calls.filter(p=>p==='/analytics/trend').length;
 await page.getByRole('button',{name:'90 hari',exact:true}).click();
 await expect.poll(()=>calls.filter(p=>p==='/analytics/trend').length).toBeGreaterThan(initialTrend);
 const trendCount=calls.filter(p=>p==='/analytics/trend').length;
 await page.getByRole('button',{name:'30 hari',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tren pendapatan'})).toBeVisible();
 await nav('Produk & Stok');
 await expect(page.getByRole('heading',{name:'Produk & Stok',exact:true})).toBeVisible();
 await expect(page.getByText('Kopi Susu',{exact:true})).toBeVisible();
 const productCalls=calls.filter(p=>p==='/products').length;
 await nav('Transaksi');
 await expect(page.getByText('15 stok',{exact:true})).toBeVisible();
 expect(calls.filter(p=>p==='/products').length).toBe(productCalls);
 await page.getByLabel('Jumlah terjual').fill('2');
 await page.getByRole('button',{name:'Simpan Transaksi'}).click();
 await expect(page.getByText('13 stok',{exact:true})).toBeVisible();
 await nav('Produk & Stok');
 await expect(page.getByRole('heading',{name:'Produk & Stok',exact:true})).toBeVisible();
 await expect(page.getByText('13',{exact:true})).toBeVisible();
 expect(calls.filter(p=>p==='/products').length).toBe(productCalls);
 expect(calls.filter(p=>p==='/analytics/trend').length).toBe(trendCount);
 const menu=page.getByRole('button',{name:'Buka menu'});if(await menu.isVisible())await menu.click();
 await page.getByRole('button',{name:'Keluar akun'}).click();
 await page.getByRole('button',{name:'Ya, keluar'}).click();
 await expect(page).toHaveURL(/\/login$/);
 await page.getByLabel('Alamat email').fill('second@example.test');
 await page.getByLabel('Password',{exact:true}).fill('Password123!');
 await page.getByRole('button',{name:'Masuk ke dashboard'}).click();
 await expect(page.getByRole('heading',{name:'Ringkasan',exact:true})).toBeVisible();
 await nav('Produk & Stok');
 await expect(page.getByRole('heading',{name:'Produk & Stok',exact:true})).toBeVisible();
 await expect(page.getByText('Teh Akun Kedua',{exact:true})).toBeVisible();
 await expect(page.getByText('Kopi Susu',{exact:true})).toHaveCount(0);
 expect(calls.filter(p=>p==='/products').length).toBeGreaterThan(productCalls);
});

test('report controls, calendar, tab transition and invoice presentation',async({page},info)=>{
 await setup(page);
 async function nav(name){const trigger=page.getByRole('button',{name:'Buka menu'});if(await trigger.isVisible())await trigger.click();await page.getByRole('navigation',{name:'Menu utama'}).getByRole('link',{name,exact:true}).click()}
 await nav('Laporan');
 await expect(page.getByRole('heading',{name:'Riwayat transaksi'})).toBeVisible();
 await expect(page.getByText('INV-111111111111111111111111',{exact:true})).toBeVisible();
 await expect(page.getByText('INV-222222222222222222222222',{exact:true})).toBeVisible();
 const source=page.getByRole('combobox',{name:'Sumber'});
 await source.click();
 await expect(page.getByRole('option',{name:'Simulasi'})).toBeVisible();
 await page.screenshot({path:info.outputPath('report-dropdown.png')});
 await page.getByRole('option',{name:'Simulasi'}).click();
 await expect(source).toContainText('Simulasi');
 const date=page.getByRole('button',{name:'Dari tanggal'});
 await date.click();
 await expect(page.getByRole('dialog',{name:'Kalender Dari tanggal'})).toBeVisible();
 await page.screenshot({path:info.outputPath('report-calendar.png')});
 await page.getByRole('button',{name:'Hari ini',exact:true}).click();
 await expect(date).not.toContainText('Pilih tanggal');
 await page.getByRole('button',{name:'Terapkan'}).click();
 await expect(page.getByText('INV-111111111111111111111111',{exact:true})).toHaveCount(0);
 await expect(page.getByText('INV-222222222222222222222222',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Histori harian'}).click();
 await expect(page.locator('.report-tab-body')).toHaveCSS('animation-name','workspace-section-in');
 await expect(page.getByRole('heading',{name:'Impor penjualan harian'})).toBeVisible();
 await page.getByRole('button',{name:'Transaksi',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Riwayat transaksi'})).toBeVisible();
 await expect(source).toContainText('Simulasi');
 await page.getByRole('button',{name:'Reset'}).click();
 await expect(source).toContainText('Semua');
 await expect(date).toContainText('Pilih tanggal');
 await page.getByRole('button',{name:'Aktifkan mode malam'}).click();
 await source.click();
 await expect(page.getByRole('option',{name:'Aktual'})).toBeVisible();
 await page.keyboard.press('Escape');
 // Wait for Radix to restore focus and remove aria-hidden on the workspace.
 await expect(source).toHaveAttribute('aria-expanded','false');
 await expect(source).toBeFocused();
 if(page.viewportSize().width<1024)await expect(page.getByRole('button',{name:'Buka menu'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 await nav('Produk & Stok');
 await page.getByRole('button',{name:'Tambah Produk',exact:true}).click();
 await page.getByRole('combobox',{name:'Kategori'}).click();
 await expect(page.getByRole('option',{name:'Makanan'})).toBeVisible();
 await page.getByRole('option',{name:'Makanan'}).click();
 await expect(page.getByRole('combobox',{name:'Kategori'})).toContainText('Makanan');
});

test('forecast experiment, horizon comparison and inventory are responsive',async({page})=>{
 await setup(page);
 const now=new Date(),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const previous=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
 const metric={mae:2,mape:10,rmse:2.5,wape:9,testCount:14,excludedZeros:0};
 const result={productName:product.name,horizon:7,lastDataDate:previous,trainedRows:180,dataSource:'Simulasi',history:[{date:previous,quantity:10}],predictions:Array.from({length:7},(_,i)=>({date:new Date(Date.parse(today)+i*86400000).toISOString().slice(0,10),quantity:10})),metrics:{...metric,elapsedSeconds:2,dataQuality:{days:180,zeroDays:3,from:'2026-01-01',to:previous},featureImportance:[{feature:'lag7',gainPercent:100}],experiment:{selected:'xgboost-single',modelVersion:'salestra-xgb-single-v1',selectionMethod:'fixed_offline_development',trainingEnd:'2026-05-01',holdoutStart:'2026-05-02',parameters:{n_estimators:100,max_depth:1,learning_rate:.07},features:['lag7']},horizonBacktest:{available:true,horizon:7,blocks:2,unusedDays:0,xgboost:metric,baseline:metric}}};
 await page.route('**/api/forecast/latest?**',route=>route.fulfill({json:result,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'}}));
 const trigger=page.getByRole('button',{name:'Buka menu'});if(await trigger.isVisible())await trigger.click();
 await page.getByRole('navigation',{name:'Menu utama'}).getByRole('link',{name:'Prediksi',exact:true}).click();
 await page.getByText('Analisis model dan penjelasan prediksi',{exact:true}).click();
 await expect(page.getByRole('heading',{name:'Model prediksi'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Pemilihan model'})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Evaluasi prediksi 7 hari'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Fitur yang digunakan model'})).toBeVisible();
 await expect(page.getByText('55 unit',{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.getByRole('button',{name:'Aktifkan mode malam'}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
});
