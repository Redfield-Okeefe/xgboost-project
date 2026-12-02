import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { Product, Sale, DailySale, ForecastRun } from '../models/index.js';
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
router.get('/status',wrap(async(req,res)=>res.json({enabled:process.env.DEMO_MODE==='true',seeded:!!await Product.exists({owner:req.userId,isDemo:true})})));
router.post('/seed',wrap(async(req,res)=>{
 if(process.env.DEMO_MODE!=='true')return res.status(403).json({message:'Mode data demo dinonaktifkan.'});
 if(await Product.exists({owner:req.userId}))return res.status(409).json({message:'Data produk sudah ada. Seed hanya untuk akun yang masih kosong.'});
 const items=await Product.insertMany(catalog.map(({baseline,...p})=>({ ...p,owner:req.userId,isDemo:true })),{ordered:true});
 try{
  const bulk=[];const start=Date.UTC(2023,0,1),end=Date.UTC(2026,9,31);
  for(let t=start;t<=end;t+=86400000){const dt=new Date(t),day=dt.getUTCDay(),month=dt.getUTCMonth(),date=dateKey(dt);
   items.forEach((p,i)=>{const ref=catalog[i].baseline;const season=1+0.18*Math.sin(2*Math.PI*(month+1)/12+i);const weekend=(day===0||day===6)?1.22:1;const growth=1+(dt.getUTCFullYear()-2023)*.04;const noise=.68+random((t/86400000)*7+i*11)*.66;const special=(dt.getUTCDate()===1||dt.getUTCDate()===15)?1.18:1;
    const qty=Math.max(0,Math.round(ref*season*weekend*growth*noise*special));
    bulk.push({owner:req.userId,product:p._id,date,quantity:qty,revenue:qty*p.price,isDemo:true});
   });
  }
  for(let i=0;i<bulk.length;i+=1000)await DailySale.insertMany(bulk.slice(i,i+1000),{ordered:false});
  const now=new Date();const recent=[];
  for(let i=0;i<14;i++){const p=items[i%items.length],qty=1+i%4,dt=new Date(now.getTime()-(i%5)*86400000);recent.push({owner:req.userId,product:p._id,productName:p.name,sku:p.sku,quantity:qty,unitPrice:p.price,total:p.price*qty,soldAt:dt,invoice:`DEMO-${String(i+1).padStart(4,'0')}`,isDemo:true});}
  await Sale.insertMany(recent);
  const add=new Map();for(const s of recent){const key=String(s.product)+'|'+dateKey(s.soldAt);const x=add.get(key)||{owner:req.userId,product:s.product,date:dateKey(s.soldAt),quantity:0,revenue:0,isDemo:true};x.quantity+=s.quantity;x.revenue+=s.total;add.set(key,x);}
  for(const row of add.values())await DailySale.updateOne({owner:row.owner,product:row.product,date:row.date},{ $inc:{quantity:row.quantity,revenue:row.revenue},$setOnInsert:{isDemo:true} },{upsert:true});
  res.status(201).json({message:'Dataset sintetis 2023–2026 berhasil dibuat.',products:items.length,dailyRows:bulk.length,transactions:recent.length});
 }catch(e){await Promise.all([Product.deleteMany({owner:req.userId,isDemo:true}),DailySale.deleteMany({owner:req.userId,isDemo:true}),Sale.deleteMany({owner:req.userId,isDemo:true}),ForecastRun.deleteMany({owner:req.userId})]);throw e;}
}));
export default router;
