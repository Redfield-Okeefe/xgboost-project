import {test} from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {createApp} from '../src/app.js';
import {connectDatabase} from '../src/services/database.js';
import {checkPython} from '../src/services/python.js';
import {Product,Sale,DailySale,ForecastRun} from '../src/models/index.js';

test('replica set: auth, demo seed, stock consistency, isolation, actual XGBoost', {timeout:180000}, async t=>{
 const uri=process.env.TEST_MONGO_URI;
 assert.ok(uri,'TEST_MONGO_URI is required; use isolated replica set');
 // Always use an isolated temporary database. Never drop an existing named database.
 // CI regression uses a local disposable replica set only, never an Atlas URI.
 assert.match(uri,/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:[/?]|$)/,'TEST_MONGO_URI must point to the local test replica set');
 const dbName='salestra_test_'+randomUUID().replaceAll('-','');
 process.env.JWT_SECRET='ci-only-secret-not-for-production-1234567890';
 process.env.DEMO_MODE='true';
 await mongoose.connect(uri,{dbName,serverSelectionTimeoutMS:10000});
 t.after(async()=>{try{await mongoose.connection.dropDatabase()}finally{await mongoose.disconnect()}});
 const models=Object.values(mongoose.models);
 await Promise.all(models.map(m=>m.init()));
 const hello=await mongoose.connection.db.admin().command({hello:1});assert.ok(hello.setName||hello.msg==='isdbgrid');
 await checkPython();
 const server=createApp({pythonReady:true}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port+'/api';
 async function req(path,{method='GET',token,body}={}){
  const response=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const type=response.headers.get('content-type')||'';
  return {status:response.status,type,data:type.includes('application/json')?await response.json():await response.text()};
 }
 assert.equal((await req('/health/live')).status,200);
 assert.equal((await req('/products')).status,401);
 const health=await req('/health');assert.equal(health.status,200);assert.equal(health.data.python,'ready');
 assert.equal((await req('/auth/register',{method:'POST',body:{name:'Test',email:['test@example.test'],password:'Test-only-123!'}})).status,400);
 assert.equal((await req('/auth/register',{method:'POST',body:{name:'Test',email:'long@example.test',password:'x'.repeat(73)}})).status,400);
 const a={name:'Owner A',email:'a@example.test',password:'Test-only-123!'};
 const registered=await req('/auth/register',{method:'POST',body:a});assert.equal(registered.status,201);const token=registered.data.token,owner=registered.data.user.id;
 assert.equal((await req('/auth/register',{method:'POST',body:a})).status,409);
 assert.equal((await req('/auth/login',{method:'POST',body:{email:a.email,password:'wrong'}})).status,401);
 assert.equal((await req('/auth/login',{method:'POST',body:a})).status,200);
 assert.equal((await req('/auth/me',{token})).data.user.id,owner);
 const empty=await req('/analytics/summary',{token});assert.equal(empty.status,200);assert.equal(empty.data.products,0);assert.equal(empty.data.revenue30d,0);
 // Research simulation authenticates, uses the real Python model, and never writes to MongoDB.
 assert.equal((await req('/forecast/simulation')).status,401);
 const research=await req('/forecast/simulation',{token});
 assert.equal(research.data.products.length,18);
 assert.equal((await req('/forecast/train-simulation',{token,method:'POST',body:{sku:'unknown',horizon:7}})).status,400);
 const researchResult=await req('/forecast/train-simulation',{token,method:'POST',body:{sku:research.data.products[0].sku,horizon:7}});
 assert.equal(researchResult.status,200,JSON.stringify(researchResult.data));
 assert.equal(researchResult.data.simulation,true);
 assert.equal(researchResult.data.metrics.explanation.days.length,7);
 for(const model of [Product,Sale,DailySale,ForecastRun])assert.equal(await model.countDocuments({owner}),0);
 process.env.DEMO_MODE='false';
 assert.equal((await req('/forecast/simulation',{token})).data.enabled,false);
 assert.equal((await req('/forecast/train-simulation',{token,method:'POST',body:{sku:research.data.products[0].sku,horizon:7}})).status,403);
 process.env.DEMO_MODE='true';
 const seed=await Promise.all([req('/demo/seed',{method:'POST',token}),req('/demo/seed',{method:'POST',token})]);
 assert.deepEqual(seed.map(x=>x.status).sort(),[201,409]);
 assert.equal(await Product.countDocuments({owner}),6);assert.equal(await Sale.countDocuments({owner}),14);assert.equal(await DailySale.countDocuments({owner}),1086);
 for(const invalid of [{price:null},{stock:''},{stock:true},{minStock:[]},{category:{}},{sku:'x'.repeat(121)}])assert.equal((await req('/products',{method:'POST',token,body:{name:'Invalid',sku:'INVALID',category:'Minuman',price:1,stock:1,...invalid}})).status,400);
 const p=await req('/products',{method:'POST',token,body:{name:'Test product',sku:'TEST-001',category:'Minuman',price:17000,stock:10,minStock:3}});assert.equal(p.status,201);
 const productId=p.data._id;
 for(const horizon of [7.5,14.9,[7],{},true,null,'7.5','0x7']){
  assert.equal((await req('/forecast/train',{method:'POST',token,body:{productId,horizon}})).status,400);
  assert.equal((await req('/forecast/train-simulation',{method:'POST',token,body:{sku:research.data.products[0].sku,horizon}})).status,400);
 }
 assert.equal((await req('/products/'+productId,{method:'PATCH',token,body:{stock:null}})).status,400);
 assert.equal((await req('/sales',{method:'POST',token,body:{productId,quantity:true}})).status,400);
 const results=await Promise.all([req('/sales',{method:'POST',token,body:{productId,quantity:6}}),req('/sales',{method:'POST',token,body:{productId,quantity:6}})]);
 assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);
 assert.equal((await Product.findById(productId)).stock,4);
 assert.equal(await Sale.countDocuments({owner,product:productId}),1);
 assert.equal((await DailySale.findOne({owner,product:productId})).quantity,6);
 assert.equal((await req('/products/'+productId,{method:'DELETE',token})).status,409);
 // Inject a database write failure using the model method; the product and sale must roll back.
 const original=DailySale.findOneAndUpdate;
 try{DailySale.findOneAndUpdate=async()=>{throw new Error('Injected write failure')};
 assert.equal((await req('/sales',{method:'POST',token,body:{productId,quantity:2}})).status,500);
 }finally{DailySale.findOneAndUpdate=original}
 assert.equal((await Product.findById(productId)).stock,4);assert.equal(await Sale.countDocuments({owner,product:productId}),1);
 const b=await req('/auth/register',{method:'POST',body:{name:'Owner B',email:'b@example.test',password:'Test-only-456!'}});
 assert.equal(b.status,201);assert.equal((await req('/products',{token:b.data.token})).data.length,0);
 const bt=b.data.token;
 // Video baseline: two products, two sales, exact totals, stock and reports.
 const p1=await req('/products',{method:'POST',token:bt,body:{name:'Kopi Susu',sku:'KOPI-001',category:'Minuman',price:17000,stock:100,minStock:10}});
 const p2=await req('/products',{method:'POST',token:bt,body:{name:'Nasi Goreng Rakyat',sku:'NASI-001',category:'Makanan',price:18000,stock:100,minStock:10}});
 assert.equal(p1.status,201);assert.equal(p2.status,201);
 assert.equal((await req('/products/'+p1.data._id,{method:'PATCH',token:bt,body:{minStock:15}})).data.minStock,15);
 for(const [p,quantity,total,stock] of [[p1,35,595000,65],[p2,46,828000,54]]){
  const s=await req('/sales',{method:'POST',token:bt,body:{productId:p.data._id,quantity}});
  assert.equal(s.status,201);assert.equal(s.data.sale.total,total);assert.equal(s.data.stock,stock);
 }
 const report=await req('/sales?limit=100',{token:bt});assert.equal(report.status,200);assert.equal(report.data.length,2);
 assert.equal(report.data.reduce((n,s)=>n+s.total,0),1423000);
 const legacy=report.data[0];assert.match(legacy.invoice,/^INV-[A-F0-9]{24}$/);
 await Sale.updateOne({_id:legacy._id},{$set:{invoice:'INV-legacy-test-reference'}});
 const canonical=await req('/sales/report?q='+legacy.invoice,{token:bt});assert.equal(canonical.data.summary.count,1);assert.equal(canonical.data.items[0].legacyInvoice,'INV-legacy-test-reference');
 assert.equal((await req('/sales/report?q=INV-legacy-test-reference',{token:bt})).data.summary.count,1);
 assert.equal((await req('/sales/report?q='+legacy.invoice.slice(0,15),{token:bt})).data.items.some(x=>x._id===legacy._id),true);
 assert.equal((await req('/sales/report?q='+legacy.invoice,{token})).data.summary.count,0);
 assert.match((await req('/sales/export.csv?q='+legacy.invoice,{token:bt})).data,/INV-legacy-test-reference/);
 assert.equal((await Sale.findById(legacy._id)).invoice,'INV-legacy-test-reference');
 const paged=await req('/sales/report?size=1&page=1',{token:bt});assert.equal(paged.status,200);assert.equal(paged.data.items.length,1);assert.equal(paged.data.summary.count,2);assert.equal(paged.data.summary.revenue,1423000);assert.equal(paged.data.pages,2);
 const filteredReport=await req('/sales/report?q=Kopi&source=actual',{token:bt});assert.equal(filteredReport.data.summary.count,1);assert.equal(filteredReport.data.summary.revenue,595000);
 assert.equal((await req('/sales/report?q=Kopi',{token})).data.items.every(x=>String(x.owner)===owner),true);
 const filteredCsv=await req('/sales/export.csv?q=Kopi',{token:bt});assert.match(filteredCsv.data,/Kopi Susu/);assert.doesNotMatch(filteredCsv.data,/Nasi Goreng/);
 assert.equal((await req('/sales/report?from=2026-02-30',{token:bt})).status,400);
 assert.equal((await req('/sales/report?page=0',{token:bt})).status,400);
 const summary=await req('/analytics/summary',{token:bt});assert.equal(summary.data.revenue30d,1423000);assert.equal(summary.data.sold30d,81);
 const trend=await req('/analytics/trend?days=30',{token:bt});assert.equal(trend.status,200);assert.equal(trend.data.length,30);assert.equal(trend.data.reduce((n,s)=>n+s.units,0),81);
 const top=await req('/analytics/top-products',{token:bt});assert.equal(top.data[0].name,'Nasi Goreng Rakyat');
 for(const endpoint of ['/sales/export.csv','/analytics/daily.csv']){
  const csv=await req(endpoint,{token:bt});assert.equal(csv.status,200);assert.match(csv.type,/text\/csv/);assert.match(csv.data,/Kopi Susu/);assert.match(csv.data,/Nasi Goreng Rakyat/);
 }
 assert.equal((await req('/products/'+p1.data._id,{method:'PATCH',token,body:{stock:1}})).status,404);
 assert.equal((await req('/demo/seed',{method:'POST',token:bt})).status,409);
 assert.equal((await req('/forecast/train',{method:'POST',token:bt,body:{productId:p1.data._id,horizon:7}})).status,422);
 assert.equal((await req('/sales',{method:'POST',token:b.data.token,body:{productId,quantity:1}})).status,409);
 assert.equal((await req('/forecast/train',{method:'POST',token,body:{productId,horizon:7}})).status,422);
 // Historical import is preview-only until confirmation; no stock/invoice mutation.
 const dateAt=n=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()-n*86400000));
 const csv='date,sku,quantity,revenue\n'+Array.from({length:100},(_,i)=>dateAt(100-i)+',KOPI-001,'+(i%9)+','+(i%9)*17000).join('\n');
 const preview=await req('/history/preview',{method:'POST',token:bt,body:{csv}});
 assert.equal(preview.status,200);assert.equal(preview.data.canImport,true);assert.equal(preview.data.newRows,100);
 assert.equal(await DailySale.countDocuments({owner:b.data.user.id,source:'csv'}),0);
 assert.equal((await req('/history/preview',{method:'POST',body:{csv}})).status,401);
 assert.equal((await req('/history/preview',{method:'POST',token,body:{csv}})).data.canImport,false);
 const commit=await req('/history/import',{method:'POST',token:bt,body:{csv,fingerprint:preview.data.fingerprint}});
 assert.equal(commit.status,201,JSON.stringify(commit.data));assert.equal(commit.data.inserted,100);
 assert.equal((await Product.findById(p1.data._id)).stock,65);
 assert.equal(await Sale.countDocuments({owner:b.data.user.id}),2);
 assert.equal((await req('/history/import',{method:'POST',token:bt,body:{csv,fingerprint:preview.data.fingerprint}})).status,409);
 const duplicate=await req('/history/preview',{method:'POST',token:bt,body:{csv}});assert.equal(duplicate.data.duplicates,100);
 const retry=await req('/history/import',{method:'POST',token:bt,body:{csv,fingerprint:duplicate.data.fingerprint}});assert.equal(retry.status,200);assert.equal(retry.data.inserted,0);
 const conflictCsv='date,sku,quantity,revenue\n'+dateAt(100)+',KOPI-001,99,1\n'+dateAt(101)+',KOPI-001,1,1';
 const conflicting=await req('/history/preview',{method:'POST',token:bt,body:{csv:conflictCsv}});assert.equal(conflicting.data.canImport,false);
 assert.equal((await req('/history/import',{method:'POST',token:bt,body:{csv:conflictCsv,fingerprint:conflicting.data.fingerprint}})).status,409);
 assert.equal(await DailySale.countDocuments({owner:b.data.user.id,source:'csv'}),100);
 assert.equal((await req('/history/preview',{method:'POST',token,body:{csv:'date,sku,quantity,revenue\n'+dateAt(1)+',SNK-006,1,1'}})).data.canImport,false);
 const importedForecast=await req('/forecast/train',{method:'POST',token:bt,body:{productId:p1.data._id,horizon:7}});
 assert.equal(importedForecast.status,200,JSON.stringify(importedForecast.data));assert.equal(importedForecast.data.trainedRows,100);assert.equal(importedForecast.data.lastDataDate,dateAt(1));assert.match(importedForecast.data.dataSource,/impor CSV/);
 assert.match((await req('/analytics/daily.csv',{token:bt})).data,/Impor CSV/);
 const gapCsv='date,sku,quantity,revenue\n'+dateAt(102)+',KOPI-001,1,1';
 const gapPreview=await req('/history/preview',{method:'POST',token:bt,body:{csv:gapCsv}});assert.equal(gapPreview.data.canImport,true);
 assert.equal((await req('/history/import',{method:'POST',token:bt,body:{csv:gapCsv,fingerprint:gapPreview.data.fingerprint}})).status,201);
 assert.equal((await req('/forecast/train',{method:'POST',token:bt,body:{productId:p1.data._id,horizon:7}})).status,422);
 const demo=await Product.findOne({owner,isDemo:true});
 const beforeRuns=await ForecastRun.countDocuments({owner});
 const demoInput={productId:String(demo._id),horizon:7};
 assert.equal((await req('/forecast/train',{method:'POST',body:demoInput})).status,401);
 assert.equal((await req('/forecast/train',{method:'POST',token:bt,body:demoInput})).status,404);
 const sampleDay=await DailySale.findOne({owner,product:demo._id,date:{$lt:dateAt(0)}});
 assert.ok(sampleDay);
 try{
  await DailySale.updateOne({_id:sampleDay._id},{$set:{isDemo:false}});
  const mixed=await req('/forecast/train',{method:'POST',token,body:demoInput});
  assert.equal(mixed.status,422);assert.match(mixed.data.message,/tidak boleh dicampur/);
  assert.equal(await ForecastRun.countDocuments({owner}),beforeRuns);
 }finally{await DailySale.updateOne({_id:sampleDay._id},{$set:{isDemo:true}});}
 const prediction=await req('/forecast/train',{method:'POST',token,body:{productId:String(demo._id),horizon:7}});
 assert.equal(prediction.status,200,JSON.stringify(prediction.data));assert.equal(prediction.data.predictions.length,7);assert.ok(Number.isFinite(prediction.data.metrics.mae));
 assert.equal(prediction.data.trainedRows,180);assert.equal(prediction.data.lastDataDate,dateAt(1));
 const evaluation=prediction.data.metrics.horizonBacktest;assert.equal(evaluation.available,true);assert.equal(evaluation.horizon,7);assert.equal(evaluation.xgboost.testCount,evaluation.baseline.testCount);
 const latest=await req('/forecast/latest?productId='+demo._id,{token});assert.equal(latest.status,200);assert.equal(latest.data._id,prediction.data._id);
 assert.equal((await req('/forecast/latest?productId='+demo._id,{token:bt})).data,null);
 // New product identity checks, race safety, legacy compatibility and demo append.
 const newProduct=(name,sku)=>({name,sku,category:'Minuman',price:7000,stock:20,minStock:5});
 assert.equal((await req('/products',{method:'POST',token:bt,body:newProduct('  KOPI    SUSU ','OTHER-SKU')})).status,409);
 assert.equal((await req('/products/'+p2.data._id,{method:'PATCH',token:bt,body:{name:'kopi susu'}})).status,409);
 assert.equal((await req('/products/'+p1.data._id,{method:'PATCH',token:bt,body:{name:'Kopi Susu'}})).status,200);
 const race=await Promise.all([req('/products',{method:'POST',token:bt,body:newProduct('Teh Race','RACE-1')}),req('/products',{method:'POST',token:bt,body:newProduct('teh  race','RACE-2')})]);
 assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
 await Product.create({...newProduct('Produk Lama','LEGACY-1'),owner:b.data.user.id});
 assert.equal((await req('/products',{method:'POST',token:bt,body:newProduct('produk  lama','LEGACY-2')})).status,409);
 const appended=await req('/demo/seed-90',{method:'POST',token:bt});
 assert.equal(appended.status,201,JSON.stringify(appended.data));assert.equal(appended.data.products,10);assert.equal(appended.data.dailyRows,900);assert.equal(appended.data.transactions,900);
 assert.equal((await req('/demo/seed-90',{method:'POST',token:bt})).status,409);
 assert.equal((await req('/demo/status',{token:bt})).data.seeded90,true);
 assert.equal(await Sale.countDocuments({owner:b.data.user.id,isDemo:false}),2);
 assert.equal(await Sale.countDocuments({owner:b.data.user.id,isDemo:true}),900);
 assert.equal(await Product.countDocuments({owner:b.data.user.id,demoBatch:'retail-90-v1'}),10);
 assert.equal(await Product.countDocuments({owner,demoBatch:'retail-90-v1'}),0);
 const sample=await Product.findOne({owner:b.data.user.id,demoBatch:'retail-90-v1'});
 const before=await DailySale.find({owner:b.data.user.id,product:sample._id}).sort({date:1}).lean();
 const extended=await req('/demo/seed-90',{method:'POST',token:bt,body:{days:180}});
 assert.equal(extended.status,201,JSON.stringify(extended.data));assert.equal(extended.data.dailyRows,900);
 assert.equal(await DailySale.countDocuments({owner:b.data.user.id,product:sample._id}),180);
 assert.equal((await Product.findById(sample._id)).stock,sample.stock);
 assert.equal((await DailySale.findById(before[0]._id)).quantity,before[0].quantity);
 assert.equal((await req('/demo/seed-90',{method:'POST',token:bt,body:{days:180}})).status,409);
 // All supported page sizes retrieve only the requested slice with the same global count.
 const transactionCount=902+extended.data.transactions;
 assert.equal(await Sale.countDocuments({owner:b.data.user.id}),transactionCount);
 for(let size=10;size<=100;size+=10){
  const first=await req('/sales/report?page=1&size='+size,{token:bt});
  assert.equal(first.status,200);assert.equal(first.data.size,size);assert.equal(first.data.items.length,size);
  assert.equal(first.data.summary.count,transactionCount);assert.equal(first.data.pages,Math.ceil(transactionCount/size));
 }
 const lastPage=Math.ceil(transactionCount/100);
 const last=await req('/sales/report?page='+lastPage+'&size=100',{token:bt});
 assert.equal(last.status,200);assert.equal(last.data.items.length,transactionCount-(lastPage-1)*100);assert.equal(last.data.summary.count,transactionCount);
 assert.equal((await req('/sales/report?size=101',{token:bt})).status,400);
 // The annual chart includes the first requested date and excludes the preceding date.
 await DailySale.create([{owner:b.data.user.id,product:p1.data._id,date:dateAt(364),quantity:1,revenue:17000},{owner:b.data.user.id,product:p1.data._id,date:dateAt(365),quantity:1,revenue:17000}]);
 const annual=await req('/analytics/trend?days=365',{token:bt});
 assert.equal(annual.status,200);assert.equal(annual.data.length,365);
 assert.equal(annual.data[0].date,dateAt(364));assert.equal(annual.data[0].revenue,17000);
 assert.equal(annual.data.at(-1).date,dateAt(0));
 assert.equal(annual.data.some(row=>row.date===dateAt(365)),false);



});

