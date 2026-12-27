import {test,expect} from '@playwright/test';
import {warningFor} from '../src/lib/warnings.js';

const account = {id:'warning-test',name:'Pengguna Uji',email:'uji@example.test'};
const cors = {'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
const respond = (route,status,body) => route.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(body)});
async function mockApi(page, overrides = {}) {
  await page.route('**/api/**', async route => {
    if(route.request().method()==='OPTIONS')return respond(route,200,{});
    const path=new URL(route.request().url()).pathname.replace('/api','');
    if(overrides[path])return overrides[path](route);
    if(path==='/auth/me')return respond(route,200,{user:account});
    if(path==='/analytics/summary')return respond(route,200,{products:0,stockUnits:0,revenue30d:0,sold30d:0,lowStock:0,recentSales:[]});
    if(path==='/demo/status')return respond(route,200,{enabled:false});
    return respond(route,200,[]);
  });
}
async function fillLogin(page) {
  await page.getByLabel('Alamat email').fill(account.email);
  await page.getByLabel('Password',{exact:true}).fill('Test-only-password');
}
test('classifies timeout, network failure, duplicate email and rate limit',()=>{
  expect(warningFor({code:'ECONNABORTED'},'login',true).key).toBe('timeout');
  expect(warningFor({},'login',true).key).toBe('network');
  expect(warningFor({},'login',false).key).toBe('offline');
  expect(warningFor({response:{status:409}},'register',true).key).toBe('duplicate-email');
  expect(warningFor({response:{status:429}},'login',true).key).toBe('rate-limit');
});
test('login failures are modal, dismissed without losing typed input',async({page})=>{
  let attempt=0;
  await mockApi(page,{'/auth/login':route=>++attempt===1?respond(route,401,{message:'Email atau password salah.'}):route.abort('failed')});
  await page.goto('/login');
  await fillLogin(page);
  await page.getByRole('button',{name:'Masuk ke dashboard'}).click();
  const warning=page.getByRole('alertdialog');
  await expect(warning).toHaveAccessibleName('Login gagal');
  await expect(warning.getByText('Email atau password salah.',{exact:false})).toBeVisible();
  await expect(warning.getByRole('button',{name:'Mengerti'})).toBeFocused();
  await warning.getByRole('button',{name:'Mengerti'}).click();
  await expect(warning).toHaveCount(0);
  await expect(page.getByLabel('Alamat email')).toHaveValue(account.email);
  await expect(page.getByLabel('Password',{exact:true})).toHaveValue('Test-only-password');
  await page.getByRole('button',{name:'Masuk ke dashboard'}).click();
  await expect(warning).toHaveAccessibleName('Tidak dapat terhubung ke server');
  await page.keyboard.press('Escape');
  await expect(warning).toHaveCount(0);
});
test('duplicate registration shows one warning and preserves form',async({page})=>{
  await mockApi(page,{'/auth/register':route=>respond(route,409,{message:'Email sudah terdaftar.'})});
  await page.goto('/register');
  await page.getByLabel('Nama lengkap').fill(account.name);
  await page.getByLabel('Alamat email').fill(account.email);
  await page.getByLabel('Password',{exact:true}).fill('Test-only-password');
  await page.getByLabel('Konfirmasi password',{exact:true}).fill('Test-only-password');
  await page.getByRole('button',{name:'Daftar sekarang'}).click();
  const warning=page.getByRole('alertdialog');
  await expect(warning).toHaveAccessibleName('Email sudah terdaftar');
  await warning.getByRole('button',{name:'Mengerti'}).click();
  await expect(page.getByLabel('Alamat email')).toHaveValue(account.email);
});
test('dashboard failure can be retried and offline warning recovers',async({page,context})=>{
  let fail=true;
  await page.addInitScript(({account})=>{
    localStorage.setItem('umkm_token','mock-token');
    localStorage.setItem('umkm_user',JSON.stringify(account));
    localStorage.setItem('umkm_token:activity',String(Date.now()));
    localStorage.setItem('salestra.theme','dark');
  },{account});
  await mockApi(page,{'/analytics/summary':route=>fail?respond(route,503,{message:'unavailable'}):respond(route,200,{products:0,stockUnits:0,revenue30d:0,sold30d:0,lowStock:0,recentSales:[]})});
  await page.goto('/');
  const warning=page.getByRole('alertdialog');
  await expect(warning).toHaveAccessibleName('Server tidak tersedia');
  await warning.getByRole('button',{name:'Mengerti'}).click();
  fail=false;
  await page.getByRole('button',{name:'Coba lagi',exact:true}).click();
  await expect(page.getByText('Pendapatan 30 Hari',{exact:true})).toBeVisible();
  await context.setOffline(true);
  await expect(warning).toHaveAccessibleName('Koneksi internet terputus');
  await expect(warning).toBeVisible();
  await context.setOffline(false);
  await expect(warning).toHaveCount(0);
});

test('warning has no divider, counts down and closes immediately at expiry',async({page},testInfo)=>{
  await page.clock.install();
  await mockApi(page,{'/auth/login':route=>respond(route,401,{message:'Email atau password salah.'})});
  await page.goto('/login');
  await fillLogin(page);
  await page.getByRole('button',{name:'Masuk ke dashboard'}).click();
  const warning=page.getByRole('alertdialog');
  const timer=warning.locator('.warning-countdown');
  await expect(timer).toHaveText('(10s)');
  await expect(warning.locator('.modal-actions')).toHaveCSS('border-top-width','0px');
  await expect(warning.locator('h2')).toBeVisible();
  await expect(warning.getByRole('button',{name:'Mengerti'})).toBeFocused();
  await page.mouse.move(1,1);
  await page.clock.runFor(1100);
  await expect(timer).toHaveText('(9s)');
  if(!testInfo.project.use.hasTouch){
    await warning.locator('.warning-dialog-message').hover();
    await page.clock.runFor(3000);
    await expect(timer).toHaveText('(9s)');
    await page.mouse.move(1,1);
  }
  await page.clock.runFor(9000);
  await expect(warning).toHaveCount(0);
  await expect(page.getByLabel('Alamat email')).toHaveValue(account.email);
  await page.getByRole('button',{name:'Masuk ke dashboard'}).click();
  await expect(timer).toHaveText('(10s)');
  await warning.getByRole('button',{name:'Tutup',exact:true}).click();
  await expect(warning).toHaveCount(0);
  await page.clock.runFor(12000);
  await expect(warning).toHaveCount(0);
});
