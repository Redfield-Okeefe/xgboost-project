import { Router } from 'express';
import mongoose from 'mongoose';
import { newInvoice, publicSale, invoiceSearchClause } from '../services/invoice.js';
import { transaction, conflict } from '../services/database.js';
import { Product, Sale, DailySale } from '../models/index.js';
import { auth } from '../middleware/auth.js';
import { wrap, positiveInteger, safeId, csvCell, dateKey } from '../services/utils.js';
const router = Router();
router.use(auth);
function reportQuery(req){
 const bad=message=>Object.assign(new Error(message),{statusCode:400});
 const filter={owner:new mongoose.Types.ObjectId(req.userId)};
 const {from,to,q,source}=req.query;
 for(const d of [from,to])if(d!==undefined&&d!==''&&(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T00:00:00Z'))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d))throw bad('Tanggal tidak valid.');
 if(from&&to&&from>to)throw bad('Tanggal awal melebihi tanggal akhir.');
 if(from||to){filter.soldAt={};if(from)filter.soldAt.$gte=new Date(from+'T00:00:00+07:00');if(to)filter.soldAt.$lt=new Date(new Date(to+'T00:00:00+07:00').getTime()+86400000)}
 if(q!==undefined&&typeof q!=='string')throw bad('Pencarian tidak valid.');
 if(q?.trim()){const escaped=q.trim().slice(0,100).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');filter.$or=['productName','sku','invoice'].map(k=>({[k]:{$regex:escaped,$options:'i'}}));const alias=invoiceSearchClause(q.trim(),escaped);if(alias)filter.$or.push(alias)}
 if(source&&source!=='all'){if(!['actual','demo'].includes(source))throw bad('Sumber tidak valid.');filter.isDemo=source==='demo'?true:{$ne:true}}
 return filter;
}
router.get('/report',wrap(async(req,res)=>{
 const filter=reportQuery(req);
 const page=Number(req.query.page||1),size=Number(req.query.size||20);
 if(!Number.isSafeInteger(page)||page<1||page>100000||!Number.isSafeInteger(size)||size<1||size>100)return res.status(400).json({message:'Pagination tidak valid.'});
 const [result]=await Sale.aggregate([{$match:filter},{$facet:{items:[{$sort:{soldAt:-1,_id:-1}},{$skip:(page-1)*size},{$limit:size}],summary:[{$group:{_id:null,count:{$sum:1},revenue:{$sum:'$total'},units:{$sum:'$quantity'}}}]}}]);
 const summary=result.summary[0]||{count:0,revenue:0,units:0};res.json({items:result.items.map(publicSale),summary,page,size,pages:Math.max(1,Math.ceil(summary.count/size))});
}));
router.get('/', wrap(async (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const q = { owner: req.userId };
  if (req.query.from || req.query.to) {
    q.soldAt = {};
    if (req.query.from) q.soldAt.$gte = new Date(String(req.query.from) + 'T00:00:00+07:00');
    if (req.query.to) q.soldAt.$lte = new Date(String(req.query.to) + 'T23:59:59+07:00');
  }
  res.json((await Sale.find(q).sort({ soldAt: -1 }).limit(limit).lean()).map(publicSale));
}));
router.get('/export.csv', wrap(async (req, res) => {
  const filter=reportQuery(req);
  const sales=await Sale.find(filter).sort({soldAt:-1,_id:-1}).limit(10001).lean();
  if(sales.length>10000)return res.status(400).json({message:'Ekspor maksimal 10.000 transaksi. Persempit filter tanggal.'});
  const rows = [['Invoice','Tanggal','Produk','SKU','Jumlah','Harga Satuan','Total','Demo','Invoice lama'], ...sales.map(publicSale).map(x=>[x.invoice,x.soldAt.toISOString(),x.productName,x.sku,x.quantity,x.unitPrice,x.total,x.isDemo?'Ya':'Tidak',x.legacyInvoice||''])];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="laporan-penjualan.csv"');
  res.send('\uFEFF' + rows.map(r=>r.map(csvCell).join(',')).join('\r\n'));
}));
router.post('/', wrap(async (req, res) => {
  const { productId, quantity } = req.body || {};
  if (!safeId(productId) || !positiveInteger(quantity) || Number(quantity) > 100000) return res.status(400).json({ message: 'Pilih produk dan masukkan jumlah penjualan yang valid.' });
  const q = Number(quantity);
  const soldAt = new Date();
  const invoice = newInvoice();
  const result=await transaction(async session=>{
    const product=await Product.findOneAndUpdate({_id:productId,owner:req.userId,stock:{$gte:q}},{$inc:{stock:-q}},{new:true,session});
    if(!product)throw conflict('Produk tidak ditemukan atau stok tidak mencukupi.');
    const [sale]=await Sale.create([{owner:req.userId,product:product._id,productName:product.name,sku:product.sku,quantity:q,unitPrice:product.price,total:q*product.price,soldAt,...invoice,isDemo:product.isDemo===true}],{session});
    await DailySale.findOneAndUpdate({owner:req.userId,product:product._id,date:dateKey(soldAt)},{$inc:{quantity:q,revenue:sale.total},$setOnInsert:{isDemo:product.isDemo===true}},{upsert:true,session});
    return {sale,stock:product.stock};
  });
  res.status(201).json({...result,sale:publicSale(result.sale)});
}));
export default router;
