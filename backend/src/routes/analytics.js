import { Router } from 'express';
import {publicSale} from '../services/invoice.js';
import mongoose from 'mongoose';
import { Product, DailySale, Sale } from '../models/index.js';
import { auth } from '../middleware/auth.js';
import { wrap, dateKey, csvCell } from '../services/utils.js';
const router = Router();
router.use(auth);
const ownerFilter = req => ({ owner: req.userId });
router.get('/summary', wrap(async (req, res) => {
  const owner = new mongoose.Types.ObjectId(req.userId);
  const today = dateKey(new Date());
  const from = dateKey(new Date(Date.now()-29*86400000));
  const [inventory,last30,recentSales] = await Promise.all([
    Product.aggregate([{ $match: { owner } }, { $group: { _id:null, products:{$sum:1}, lowStock:{$sum:{$cond:[{$lte:['$stock','$minStock']},1,0]}}, stockUnits:{$sum:'$stock'} } }]),
    DailySale.aggregate([{ $match: { owner, date: { $gte: from, $lte: today } } }, { $group: { _id: null, revenue: { $sum: '$revenue' }, sold: { $sum: '$quantity' } } }]),
    Sale.find(ownerFilter(req)).sort({ soldAt: -1 }).limit(6).lean()
  ]);
  res.json({ products:inventory[0]?.products||0, lowStock:inventory[0]?.lowStock||0, stockUnits:inventory[0]?.stockUnits||0, revenue30d:last30[0]?.revenue||0, sold30d:last30[0]?.sold||0, recentSales:recentSales.map(publicSale) });
}));
router.get('/trend', wrap(async (req, res) => {
  const days = [30,90,180,365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const now = Date.now();
  const from = dateKey(new Date(now-(days-1)*86400000));
  const today = dateKey(new Date(now));
  const rows = await DailySale.aggregate([{ $match: { owner: new mongoose.Types.ObjectId(req.userId), date: { $gte: from, $lte: today } } }, { $group: { _id: '$date', revenue: { $sum: '$revenue' }, units: { $sum: '$quantity' } } }, { $sort: { _id: 1 } }]);
  const map = new Map(rows.map(x=>[x._id,x]));
  const full = Array.from({ length: days },(_,i)=>{ const date = dateKey(new Date(now-(days-1-i)*86400000)); const v=map.get(date); return { date, revenue: v?.revenue || 0, units: v?.units || 0 }; });
  res.json(full);
}));
router.get('/top-products', wrap(async (req, res) => {
  const from=dateKey(new Date(Date.now()-89*86400000));
  const rows=await DailySale.aggregate([{ $match: { owner:new mongoose.Types.ObjectId(req.userId), date:{$gte:from} } },{$group:{_id:'$product',units:{$sum:'$quantity'},revenue:{$sum:'$revenue'}}},{$sort:{units:-1}},{$limit:6}]);
  const p=await Product.find({ owner:req.userId,_id:{$in:rows.map(r=>r._id)} }).lean();const names=new Map(p.map(x=>[String(x._id),x.name]));
  res.json(rows.map(x=>({name:names.get(String(x._id))||'Produk dihapus',units:x.units,revenue:x.revenue})));
}));
router.get('/daily.csv', wrap(async (req,res)=>{
  const docs=await DailySale.find({owner:req.userId}).sort({date:1}).limit(20000).lean();
  const ids=[...new Set(docs.map(x=>String(x.product)))];const products=await Product.find({owner:req.userId,_id:{$in:ids}}).lean();const map=new Map(products.map(x=>[String(x._id),x]));
  const rows=[['Tanggal','SKU','Produk','Unit Terjual','Total Pendapatan','Dataset Demo','Sumber'],...docs.map(x=>[x.date,map.get(String(x.product))?.sku||'',map.get(String(x.product))?.name||'',x.quantity,x.revenue,x.isDemo?'Ya':'Tidak',x.source==='csv'?'Impor CSV':x.isDemo?'Simulasi':'Transaksi'])];
  res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="data-historis-penjualan.csv"');
  res.send('\uFEFF'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n'));
}));
export default router;
