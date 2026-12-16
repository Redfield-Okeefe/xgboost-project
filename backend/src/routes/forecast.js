import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { Product, DailySale, ForecastRun } from '../models/index.js';
import { wrap, safeId, dateKey } from '../services/utils.js';
import { runForecast } from '../services/python.js';
const router=Router();router.use(auth);
router.get('/latest',wrap(async(req,res)=>{
 const {productId}=req.query;if(!safeId(productId))return res.status(400).json({message:'Pilih produk.'});
 const x=await ForecastRun.findOne({owner:req.userId,product:productId}).sort({createdAt:-1}).lean();res.json(x||null);
}));
router.post('/train',wrap(async(req,res)=>{
 const {productId,horizon=7}=req.body||{};
 if(!safeId(productId)||![7,14,30].includes(Number(horizon)))return res.status(400).json({message:'Pilih produk dan horizon 7, 14, atau 30 hari.'});
 const product=await Product.findOne({_id:productId,owner:req.userId}).lean();if(!product)return res.status(404).json({message:'Produk tidak ditemukan.'});
 let daily=await DailySale.find({owner:req.userId,product:productId}).sort({date:1}).select('date quantity isDemo source -_id').lean();
 const hasImport=daily.some(x=>x.source==='csv');
 if(hasImport){
  // An imported dataset is actual historical daily totals; never train on an incomplete current day.
  daily=daily.filter(x=>x.date<dateKey(new Date()));
  if(daily.some(x=>x.isDemo))return res.status(422).json({message:'Data sintetis dan aktual tidak boleh dicampur untuk produk impor.'});
  for(let i=1;i<daily.length;i++){
   if(Date.parse(daily[i].date)-Date.parse(daily[i-1].date)!==86400000)return res.status(422).json({message:'Histori impor memiliki tanggal kosong. Lengkapi hari yang hilang; isi 0 hanya bila tidak ada penjualan.'});
  }
 }
 if(daily.length<90)return res.status(422).json({message:'Minimal 90 hari data penjualan diperlukan untuk melatih model. Muat dataset demo atau catat data historis.'});
 const result=await runForecast({productName:product.name,rows:daily.map(x=>({date:x.date,quantity:x.quantity})),horizon:Number(horizon)});
 const saved=await ForecastRun.create({owner:req.userId,product:productId,productName:product.name,horizon:Number(horizon),metrics:result.metrics,testPreview:result.testPreview,history:result.history,predictions:result.predictions,trainedRows:result.trainedRows,lastDataDate:result.lastDataDate,dataSource:daily.some(x=>x.isDemo)?'Memuat data sintetis':hasImport?'Data historis impor CSV dan/atau transaksi pengguna':'Data transaksi pengguna'});
 res.json(saved);
}));
export default router;
