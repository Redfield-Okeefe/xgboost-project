import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './salestra-api.mjs';
const root='https://xgboost-project.bnr-futsal.workers.dev';
const env={ASSETS:{fetch:async()=>new Response('asset')}};
test('asset fallback',async()=>assert.equal(await (await worker.fetch(new Request(root+'/laporan'),env)).text(),'asset'));
test('cross origin blocked before upstream',async()=>assert.equal((await worker.fetch(new Request(root+'/api/health',{headers:{Origin:'https://other.example'}}),env)).status,403));
test('fixed target, bearer and JSON preserved, cookie omitted, no cache',async(t)=>{
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(String(url),'https://dceiva0a-express-salestra-backend.apps-2.websson.cloud/api/auth/login?check=1');
  assert.equal(options.headers.get('authorization'),'Bearer demo');
  assert.equal(options.headers.get('content-type'),'application/json');
  assert.equal(options.headers.get('cookie'),null);
  assert.equal(options.redirect,'manual');
  assert.equal(await new Response(options.body).text(),'{"demo":true}');
  return new Response('{"ok":true}',{headers:{'set-cookie':'s=demo','access-control-allow-origin':'*','cache-control':'public'}});
 });
 const r=await worker.fetch(new Request(root+'/api/auth/login?check=1',{method:'POST',headers:{Origin:root,Authorization:'Bearer demo','Content-Type':'application/json',Cookie:'s=demo'},body:'{"demo":true}'}),env);
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('set-cookie'),null);assert.equal(r.headers.get('access-control-allow-origin'),null);
});
test('upstream redirect not followed',async(t)=>{t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:302,headers:{Location:'https://other.example'}}));assert.equal((await worker.fetch(new Request(root+'/api/health'),env)).status,502);});
test('unauthorized status preserved',async(t)=>{t.mock.method(globalThis,'fetch',async()=>new Response('{"message":"login"}',{status:401}));assert.equal((await worker.fetch(new Request(root+'/api/products'),env)).status,401);});
test('network failure sanitized',async(t)=>{t.mock.method(globalThis,'fetch',async()=>{throw Error('internal');});assert.equal((await worker.fetch(new Request(root+'/api/health'),env)).status,502);});
