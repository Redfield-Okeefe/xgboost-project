import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

test('Simulasi penelitian, interpretasi harian dan reset',async({page,request},info)=>{
 const api=process.env.VITE_API_URL||'http://127.0.0.1:5000/api';
 const response=await request.post(api+'/auth/register',{data:{name:'Uji simulasi',email:randomUUID()+'@example.test',password:'Salestra-test-123!'}});
 expect(response.status()).toBe(201);
 const session=await response.json();
 await page.addInitScript(({token,user,dark})=>{
  localStorage.setItem('umkm_token',token);
  localStorage.setItem('umkm_user',JSON.stringify(user));
  localStorage.setItem('umkm_token:activity',String(Date.now()));
  if(dark)localStorage.setItem('salestra.theme','dark');
 },{...session,dark:info.project.name==='mobile'});
 await page.goto('/prediksi');
 await page.getByRole('button',{name:'Simulasi penelitian'}).click();
 await expect(page.getByText(/Dataset sintetis/)).toBeVisible();
 await page.getByLabel('Pilih produk').click();
 await page.getByRole('option',{name:/Botol minum/}).click();
 await page.getByRole('button',{name:'Latih & Prediksi'}).click();
 await expect(page.getByText('Analisis model dan penjelasan prediksi',{exact:true})).toBeVisible({timeout:60000});
 await page.getByText('Analisis model dan penjelasan prediksi',{exact:true}).click();
 await expect(page.getByText('Mengapa prediksi ini muncul?')).toBeVisible();
 await expect(page.getByText('Stok asumsi',{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const date=page.getByLabel('Tanggal interpretasi');
 await date.click();
 await page.getByRole('option').nth(1).click();
 await expect(date).toContainText('22 Des');
 await page.screenshot({path:info.outputPath('interpretasi.png'),fullPage:true});
 await page.getByRole('button',{name:'Reset hasil simulasi'}).click();
 await expect(page.getByText('Mengapa prediksi ini muncul?')).toHaveCount(0);
 await page.getByRole('button',{name:'Workspace',exact:true}).click();
 await expect(page.getByText('Belum ada hasil prediksi')).toBeVisible();
});
