import {test} from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {createApp} from '../src/app.js';
import {connectDatabase} from '../src/services/database.js';
import {checkPython} from '../src/services/python.js';
import {Product,Sale,DailySale} from '../src/models/index.js';

test('replica set: auth, demo seed, stock consistency, isolation, actual XGBoost', {timeout:180000}, async t=>{
 const uri=process.env.TEST_MONGO_URI;
 assert.ok(uri,'TEST_MONGO_URI is required; use isolated replica set');
 // Always use an isolated temporary database. Never drop an existing named database.
 const dbName='arunika_test_'+randomUUID().replaceAll('-','');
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
  return {status:response.status,data:await response.json()};
 }
 const health=await req('/health');assert.equal(health.status,200);assert.equal(health.data.python,'ready');
 const a={name:'Owner A',email:'a@example.test',password:'Test-only-123!'};
 const registered=await req('/auth/register',{method:'POST',body:a});assert.equal(registered.status,201);const token=registered.data.token,owner=registered.data.user.id;
 assert.equal((await req('/auth/register',{method:'POST',body:a})).status,409);
 assert.equal((await req('/auth/login',{method:'POST',body:{email:a.email,password:'wrong'}})).status,401);
 assert.equal((await req('/auth/login',{method:'POST',body:a})).status,200);
 const seed=await Promise.all([req('/demo/seed',{method:'POST',token}),req('/demo/seed',{method:'POST',token})]);
 assert.deepEqual(seed.map(x=>x.status).sort(),[201,409]);
 assert.equal(await Product.countDocuments({owner}),6);assert.equal(await Sale.countDocuments({owner}),14);assert.equal(await DailySale.countDocuments({owner}),1086);
 const p=await req('/products',{method:'POST',token,body:{name:'Test product',sku:'TEST-001',category:'Minuman',price:17000,stock:10,minStock:3}});assert.equal(p.status,201);
 const productId=p.data._id;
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
 assert.equal((await req('/sales',{method:'POST',token:b.data.token,body:{productId,quantity:1}})).status,409);
 assert.equal((await req('/forecast/train',{method:'POST',token,body:{productId,horizon:7}})).status,422);
 const demo=await Product.findOne({owner,isDemo:true});
 const prediction=await req('/forecast/train',{method:'POST',token,body:{productId:String(demo._id),horizon:7}});
 assert.equal(prediction.status,200,JSON.stringify(prediction.data));assert.equal(prediction.data.predictions.length,7);assert.ok(Number.isFinite(prediction.data.metrics.mae));
});
