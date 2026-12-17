import { Router } from 'express';
import {newInvoice} from '../services/invoice.js';
import { productNameKey } from '../services/productIdentity.js';
import { DEMO_BATCH, demoCatalog90, makeDemo90History } from '../services/demo90.js';
import { auth } from '../middleware/auth.js';
import { Product, Sale, DailySale, User } from '../models/index.js';
import { transaction, conflict } from '../services/database.js';
import { wrap, dateKey } from '../services/utils.js';
const router=Router();router.use(auth);
const catalog=[
 {name:'Kopi Susu Gula Aren',sku:'MNM-001',category:'Minuman',price:18000,stock:190,minStock:30,color:'#DCFCE7',baseline:24},
 {name:'Es Teh Lemon',sku:'MNM-002',category:'Minuman',price:12000,stock:165,minStock:25,color:'#E0F2FE',baseline:33},
 {name:'Roti Cokelat',sku:'MKN-003',category:'Makanan',price:14000,stock:90,minStock:20,color:'#FEF3C7',baseline:19},
 {name:'Nasi Ayam Geprek',sku:'MKN-004',category:'Makanan',price:23000,stock:140,minStock:25,color:'#FCE7F3',baseline:28},
 {name:'Keripik Pisang',sku:'SNK-005',category:'Snack',price:16000,stock:36,minStock:40,color:'#EDE9FE',baseline:16},
 {name:'Cookies Premium',sku:'SNK-006',category:'Snack',price:25000,stock:21,minStock:25,color:'#FEE2E2',baseline:12}
];
function random(seed){const x=Math.sin(seed*78.233+12.345)*43758.5453;return x-Math.floor(x);}
router.get('/status',wrap(async(req,res)=>{
 const [seeded,seeded90]=await Promise.all([Product.exists({owner:req.userId,isDemo:true}),Product.exists({owner:req.userId,demoBatch:DEMO_BATCH})]);
 res.json({enabled:process.env.DEMO_MODE==='true',seeded:!!seeded,seeded90:!!seeded90});
}));
router.post('/seed',wrap(async(req,res)=>{
 if(process.env.DEMO_MODE!=='true')return res.status(403).json({message:'Mode data demo dinonaktifkan.'});
 const result=await transaction(async session=>{
  // Serialize seed requests for an account by locking its user document.
  await User.updateOne({_id:req.userId},{$set:{updatedAt:new Date()}},{session});
  if(await Product.exists({owner:req.userId}).session(session))throw conflict('Data produk sudah ada. Seed hanya untuk akun yang masih kosong.');
  const items=await Product.insertMany(catalog.map(({baseline,...p})=>({...p,nameKey:productNameKey(p.name),owner:req.userId,isDemo:true})),{session});
  const today=dateKey(new Date()),end=Date.parse(today+'T00:00:00Z')-86400000,start=end-179*86400000;
  const bulk=[];
  for(let t=start;t<=end;t+=86400000){
   const dt=new Date(t),day=dt.getUTCDay(),month=dt.getUTCMonth(),date=dt.toISOString().slice(0,10);
   items.forEach((p,i)=>{
    const season=1+0.18*Math.sin(2*Math.PI*(month+1)/12+i),weekend=day===0||day===6?1.22:1,noise=.68+random(t/86400000*7+i*11)*.66;
    const qty=Math.max(0,Math.round(catalog[i].baseline*season*weekend*(1+.12*(t-start)/(end-start))*noise));
    bulk.push({owner:req.userId,product:p._id,date,quantity:qty,revenue:qty*p.price,isDemo:true});
   });
  }
  await DailySale.insertMany(bulk,{session,ordered:true});
  // A sample of today's transactions, separate from the 180 complete historical days.
  const now=new Date(),recent=[];
  for(let i=0;i<14;i++){const p=items[i%items.length],qty=1+i%4;recent.push({owner:req.userId,product:p._id,productName:p.name,sku:p.sku,quantity:qty,unitPrice:p.price,total:p.price*qty,soldAt:now,...newInvoice(),isDemo:true});}
  await Sale.insertMany(recent,{session});
  for(const p of items){
   const rows=recent.filter(s=>String(s.product)===String(p._id)),qty=rows.reduce((n,s)=>n+s.quantity,0),revenue=rows.reduce((n,s)=>n+s.total,0);
   await Product.updateOne({_id:p._id,owner:req.userId},{$inc:{stock:-qty}},{session});
   await DailySale.create([{owner:req.userId,product:p._id,date:today,quantity:qty,revenue,isDemo:true}],{session});
  }
  return {message:'Dataset sintetis 180 hari berhasil dibuat.',products:items.length,dailyRows:bulk.length,transactions:recent.length,from:new Date(start).toISOString().slice(0,10),to:new Date(end).toISOString().slice(0,10)};
 });
 res.status(201).json(result);
}));
router.post('/seed-90',wrap(async(req,res)=>{
 if(process.env.DEMO_MODE!=='true')return res.status(403).json({message:'Mode data demo dinonaktifkan.'});
 const days=Number(req.body?.days??90);
 if(![90,180,365].includes(days))return res.status(400).json({message:'Pilih periode 90, 180 atau 365 hari.'});
 const result=await transaction(async session=>{
  await User.updateOne({_id:req.userId},{$set:{updatedAt:new Date()}},{session});
  const existingBatch=await Product.find({owner:req.userId,demoBatch:DEMO_BATCH,isDemo:true}).session(session).lean();
  let items=existingBatch,skipped=0;
  if(!items.length){
   const existing=await Product.find({owner:req.userId}).select('name sku').session(session).lean();
   const names=new Set(existing.map(p=>productNameKey(p.name))),skus=new Set(existing.map(p=>p.sku));
   const available=demoCatalog90.filter(p=>!names.has(productNameKey(p.name))&&!skus.has(p.sku));
   if(!available.length)throw conflict('Seluruh nama atau SKU simulasi sudah digunakan. Tidak ada data yang diubah.');
   items=await Product.insertMany(available.map(({baseline,...p})=>({...p,nameKey:productNameKey(p.name),owner:req.userId,isDemo:true,demoBatch:DEMO_BATCH})),{session});
   skipped=demoCatalog90.length-items.length;
  }else if(days===90)throw conflict('Dataset simulasi 90 hari sudah dimuat.');
  let daily=[],sales=[];
  if(!existingBatch.length){
   ({daily,sales}=makeDemo90History(items,dateKey(new Date()),req.userId,days));
  }else{
   // Extend backwards from the existing dataset; never overwrite or invent missing actual days.
   const today=dateKey(new Date());
   for(const p of items){
    if(!demoCatalog90.some(c=>c.sku===p.sku))continue;
    const rows=await DailySale.find({owner:req.userId,product:p._id,date:{$lt:today}}).sort({date:1}).select('date isDemo -_id').session(session).lean();
    if(!rows.length||rows.some(r=>!r.isDemo))continue;
    const anchor=new Date(Date.parse(rows.at(-1).date)+86400000).toISOString().slice(0,10);
    const batch=makeDemo90History([p],anchor,req.userId,days);
    daily.push(...batch.daily.filter(r=>r.date<rows[0].date));
    sales.push(...batch.sales.filter(r=>dateKey(r.soldAt)<rows[0].date));
   }
  }
  if(!daily.length)throw conflict('Tidak ada histori tambahan untuk periode ini. Data lama tidak diubah.');
  await DailySale.insertMany(daily,{session,ordered:true});
  if(sales.length)await Sale.insertMany(sales,{session,ordered:true});
  const dates=daily.map(r=>r.date).sort();
  return {products:existingBatch.length?0:items.length,dailyRows:daily.length,transactions:sales.length,skipped,from:dates[0],to:dates.at(-1),days};
 });
 res.status(201).json(result);
}));
export default router;
