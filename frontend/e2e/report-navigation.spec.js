import {test,expect} from '@playwright/test';

async function login(page,theme){
 await page.addInitScript(({theme})=>{
  localStorage.setItem('umkm_token','test-only');
  localStorage.setItem('umkm_user',JSON.stringify({name:'Penguji',email:'test@example.test'}));
  localStorage.setItem('umkm_token:activity',String(Date.now()));
  localStorage.setItem('salestra.theme',theme);
 },{theme});
}

const noOverflow=page=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);

test('Laporan: ukuran halaman, nomor urut, halaman terakhir dan filter',async({page},info)=>{
 await login(page,info.project.name==='mobile'?'dark':'light');
 const requests=[];
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname!=='/api/sales/report')return route.fulfill({json:{user:{name:'Penguji'}}});
  const size=Number(url.searchParams.get('size')),pageNumber=Number(url.searchParams.get('page')),q=url.searchParams.get('q');
  const count=q==='Tidak ditemukan'?0:q==='Kopi'?13:3567;
  requests.push({size,page:pageNumber,q});
  const totalPages=Math.max(1,Math.ceil(count/size));
  const offset=(pageNumber-1)*size,length=Math.max(0,Math.min(size,count-offset));
  const items=Array.from({length},(_,i)=>({_id:String(offset+i+1),invoice:'INV-'+String(offset+i+1).padStart(24,'0'),soldAt:'2026-12-15T08:00:00Z',productName:q||'Produk uji',quantity:1,unitPrice:1000,total:1000,isDemo:true}));
  await route.fulfill({json:{items,summary:{count,revenue:count*1000,units:count},page:pageNumber,size,pages:totalPages}});
 });
 await page.goto('/laporan');
 const nav=page.getByRole('navigation',{name:'Navigasi halaman transaksi'});
 const selector=page.getByRole('combobox',{name:'Baris per halaman'});
 const numbers=page.locator('.report-row-number');
 const status=page.locator('.report-pagination-info [role=status]');
 await expect(status).toHaveText('Menampilkan 1–20 dari 3.567 transaksi');
 await expect(numbers).toHaveCount(20);
 await expect(nav.getByRole('button',{name:'Halaman 1',exact:true})).toHaveAttribute('aria-current','page');
 await expect(nav.getByRole('button',{name:'Sebelumnya'})).toBeDisabled();
 await nav.getByRole('button',{name:'Halaman 2',exact:true}).click();
 await expect(status).toHaveText('Menampilkan 21–40 dari 3.567 transaksi');
 await expect(numbers.first()).toHaveText('21');
 await expect(numbers.last()).toHaveText('40');
 await selector.click();
 for(let i=10;i<=100;i+=10)await expect(page.getByRole('option',{name:String(i),exact:true})).toHaveCount(1);
 await page.getByRole('option',{name:'10',exact:true}).click();
 await expect(status).toHaveText('Menampilkan 1–10 dari 3.567 transaksi');
 await expect(numbers).toHaveCount(10);
 await selector.click();
 await page.getByRole('option',{name:'100',exact:true}).click();
 await expect(status).toHaveText('Menampilkan 1–100 dari 3.567 transaksi');
 await expect(numbers).toHaveCount(100);
 await nav.getByRole('button',{name:'Halaman 36',exact:true}).click();
 await expect(status).toHaveText('Menampilkan 3.501–3.567 dari 3.567 transaksi');
 await expect(numbers).toHaveCount(67);
 await expect(numbers.last()).toHaveText('3.567');
 await expect(nav.getByRole('button',{name:'Berikutnya'})).toBeDisabled();
 await noOverflow(page);
 await nav.getByRole('button',{name:'Sebelumnya'}).click();
 await expect(status).toHaveText('Menampilkan 3.401–3.500 dari 3.567 transaksi');
 await page.getByLabel('Cari invoice / produk').fill('Kopi');
 await page.getByRole('button',{name:'Terapkan',exact:true}).click();
 await expect(status).toHaveText('Menampilkan 1–13 dari 13 transaksi');
 await expect(numbers.first()).toHaveText('1');
 await expect(numbers).toHaveCount(13);
 expect(requests.at(-1)).toEqual({size:100,page:1,q:'Kopi'});
 await page.getByLabel('Cari invoice / produk').fill('Tidak ditemukan');
 await page.getByRole('button',{name:'Terapkan',exact:true}).click();
 await expect(status).toHaveText('Menampilkan 0–0 dari 0 transaksi');
 await expect(nav.getByRole('button',{name:'Sebelumnya'})).toBeDisabled();
 await expect(nav.getByRole('button',{name:'Berikutnya'})).toBeDisabled();
 await noOverflow(page);
});

test('Tren 365 hari dan toggle sidebar tanpa border',async({page},info)=>{
 await login(page,info.project.name==='mobile'?'dark':'light');
 const requested=[];
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;
  let json=[];
  if(path==='/api/auth/me')json={user:{name:'Penguji'}};
  if(path==='/api/demo/status')json={enabled:false};
  if(path==='/api/analytics/summary')json={products:1,stockUnits:100,lowStock:0,revenue30d:30000,sold30d:30,recentSales:[]};
  if(path==='/api/analytics/trend'){
   const days=Number(url.searchParams.get('days'));requested.push(days);
   json=Array.from({length:days},(_,i)=>({date:new Date(Date.UTC(2025,11,22+i)).toISOString().slice(0,10),revenue:i===0?500:1000,units:1}));
  }
  await route.fulfill({json});
 });
 await page.goto('/');
 const group=page.getByRole('group',{name:'Periode tren pendapatan'});
 await expect(group.getByRole('button',{name:'30 hari',exact:true})).toHaveAttribute('aria-pressed','true');
 await group.getByRole('button',{name:'365 hari',exact:true}).click();
 await expect(group.getByRole('button',{name:'365 hari',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>requested.includes(365)).toBe(true);
 await expect(page.locator('.recharts-area-area')).toBeVisible();
 await expect(page.locator('.chart-area')).toHaveAttribute('aria-busy','false');
 await noOverflow(page);
 if(page.viewportSize().width>=1024){
  const toggle=page.getByRole('button',{name:'Tutup sidebar'});
  await expect(toggle).toHaveCSS('border-top-width','0px');
  await expect(toggle).toHaveCSS('box-shadow','none');
  await toggle.click();
  const open=page.getByRole('button',{name:'Tampilkan sidebar'});
  await expect(open).toHaveAttribute('aria-expanded','false');
  await expect(open).toHaveCSS('border-top-width','0px');
  await expect(page.locator('.shell')).toHaveClass(/sidebar-collapsed/);
  await open.click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await noOverflow(page);
 }
});
