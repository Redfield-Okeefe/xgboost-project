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
 const today=dateKey(new Date());
 const daily=await DailySale.find({owner:req.userId,product:productId,date:{$lt:today}}).sort({date:1}).select('date quantity isDemo source -_id').limit(1801).lean();
 const hasImport=daily.some(x=>x.source==='csv');
 const hasDemo=daily.some(x=>x.isDemo);
 if(hasDemo&&daily.some(x=>!x.isDemo))return res.status(422).json({message:'Data sintetis dan aktual tidak boleh dicampur dalam pelatihan.'});
 if(daily.length>1800)return res.status(422).json({message:'Data melebihi batas 1800 hari pelatihan.'});
 if(daily.length<90)return res.status(422).json({message:'Minimal 90 hari lengkap diperlukan. Data hari ini belum dihitung.'});
 for(let i=1;i<daily.length;i++){
  if(Date.parse(daily[i].date)-Date.parse(daily[i-1].date)!==86400000)return res.status(422).json({message:'Histori memiliki tanggal kosong. Lengkapi hari yang hilang; isi 0 hanya bila tidak ada penjualan.'});
 }
 if(daily.some(x=>!Number.isFinite(x.quantity)||x.quantity<0))return res.status(422).json({message:'Jumlah penjualan historis tidak valid.'});
 const result=await runForecast({productName:product.name,rows:daily.map(x=>({date:x.date,quantity:x.quantity})),horizon:Number(horizon)});
 const saved=await ForecastRun.create({owner:req.userId,product:productId,productName:product.name,horizon:Number(horizon),metrics:result.metrics,testPreview:result.testPreview,history:result.history,predictions:result.predictions,trainedRows:result.trainedRows,lastDataDate:result.lastDataDate,dataSource:daily.some(x=>x.isDemo)?'Memuat data sintetis':hasImport?'Data historis impor CSV dan/atau transaksi pengguna':'Data transaksi pengguna'});
 res.json(saved);
}));
export default router;
