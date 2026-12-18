import {test,expect} from '@playwright/test';

for(const seeded90 of [false,true]) for(const theme of ['light','dark']){
 test(`Histori simulasi: ${seeded90?'perpanjang':'awal'}, ${theme}`,async({page})=>{
  const writes=[];
  await page.addInitScript(({theme})=>{
   localStorage.setItem('umkm_token','test-only');
   localStorage.setItem('umkm_user',JSON.stringify({name:'Penguji',email:'test@example.test'}));
   localStorage.setItem('umkm_token:activity',String(Date.now()));
   localStorage.setItem('salestra.theme',theme);
  },{theme});
  await page.route('**/api/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(route.request().method()==='POST'){
    writes.push({path,body:route.request().postDataJSON()});
    return route.fulfill({json:{products:0,dailyRows:1,transactions:1}});
   }
   const json=path.endsWith('/demo/status')?{enabled:true,seeded:seeded90,seeded90}:path.endsWith('/analytics/summary')?{products:12,stockUnits:1101,lowStock:2,revenue30d:57864000,sold30d:6149,recentSales:[]}:[];
   await route.fulfill({json});
  });
  await page.goto('/');
  const banner=page.locator('.demo-90'), group=banner.getByRole('group',{name:'Periode simulasi'});
  const days=seeded90?[180,365]:[90,180,365];
  await expect(group.getByRole('button')).toHaveCount(days.length);
  await expect(group.getByRole('button',{name:days[0]+' hari simulasi'})).toHaveAttribute('aria-pressed','true');
  // Adjacent choices should stay together, never grow into full-width mobile rows.
  const rects=await group.getByRole('button').evaluateAll(els=>els.map(el=>({x:el.offsetLeft,y:el.offsetTop,w:el.offsetWidth,h:el.offsetHeight})));
  for(let i=1;i<rects.length;i++){
   const a=rects[i-1],b=rects[i];
   if(a.y===b.y)expect(b.x-(a.x+a.w)).toBeLessThanOrEqual(10);
   expect(b.w).toBeLessThanOrEqual(120);
  }
  const actual=await group.getByRole('button').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right}}));
  const box=await banner.boundingBox();
  for(const b of actual){expect(b.left).toBeGreaterThanOrEqual(box.x);expect(b.right).toBeLessThanOrEqual(box.x+box.width);}
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(process.env.SALESTRA_UI_SCREENSHOTS)await page.screenshot({path:test.info().outputPath("dashboard.png")});
  await group.getByRole('button',{name:'365 hari simulasi'}).click();
  await expect(group.getByRole('button',{name:'365 hari simulasi'})).toHaveAttribute('aria-pressed','true');
  await banner.locator('.demo-action').click();
  await expect(page.getByRole('dialog')).toContainText('Muat simulasi 365 hari?');
  await page.getByRole('button',{name:'Tidak',exact:true}).click();
  expect(writes).toHaveLength(0);
  await banner.locator('.demo-action').click();
  await page.getByRole('button',{name:'Ya, muat',exact:true}).click();
  await expect.poll(()=>writes).toEqual([{path:'/api/demo/seed-90',body:{days:365}}]);
 });
}
