import {test,expect} from '@playwright/test';

test('Salestra Lab dapat membaca MAE tanpa endpoint penelitian',async({page})=>{
 const unexpected=[];
 await page.addInitScript(()=>{
  localStorage.setItem('umkm_token','test-only');
  localStorage.setItem('umkm_user',JSON.stringify({name:'Penguji'}));
  localStorage.setItem('umkm_token:activity',String(Date.now()));
 });
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const routes={
   '/api/auth/me':{user:{name:'Penguji'}},
   '/api/products':[{_id:'demo',name:'Produk uji',stock:50}],
   '/api/demo/status':{enabled:false},
   '/api/forecast/latest':null,
   '/api/forecast/train':{productName:'Produk uji',horizon:7,trainedRows:100,lastDataDate:'2026-12-20',
    metrics:{mae:1.25,testCount:18},history:[],
    predictions:Array.from({length:7},(_,i)=>({date:'2026-12-'+(21+i),quantity:10}))}
  };
  if(!Object.hasOwn(routes,path))unexpected.push(path);
  await route.fulfill({contentType:'application/json',body:JSON.stringify(routes[path]??null)});
 });
 await page.goto('/prediksi');
 await expect(page.getByRole('heading',{name:'Jalankan model'})).toBeVisible();
 await page.getByRole('button',{name:'Latih & Prediksi'}).click();
 await expect(page.getByText('XGBoost Regressor berhasil dilatih dan hasil evaluasi telah dihitung.')).toBeVisible();
 await expect(page.locator('.metric-card').filter({hasText:'MAE satu langkah'}).locator('strong')).toHaveText('1.25');
 await expect(page.getByRole('button',{name:'Simulasi penelitian'})).toHaveCount(0);
 expect(unexpected).toEqual([]);
});
