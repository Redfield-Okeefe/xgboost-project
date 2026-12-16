import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { Product, DailySale } from '../models/index.js';
import { transaction, conflict } from '../services/database.js';
import { dateKey, wrap } from '../services/utils.js';
import { parseHistoryCsv, previewFingerprint } from '../services/historyCsv.js';
const router=Router();
router.use(auth);

async function inspect(owner,csv,parsed,session){
 const errors=[...parsed.errors], skus=[...new Set(parsed.rows.map(x=>x.sku))];
 const products=await Product.find({owner,sku:{$in:skus}}).session(session||null).lean();
 const bySku=new Map(products.map(p=>[p.sku,p]));
 const productIds=products.map(p=>p._id);
 const dates=[...new Set(parsed.rows.map(x=>x.date))];
 const existing=await DailySale.find({owner,product:{$in:productIds},date:{$in:dates}}).session(session||null).lean();
 const byKey=new Map(existing.map(x=>[String(x.product)+'\0'+x.date,x]));
 const rows=[];
 for(const row of parsed.rows){
  const p=bySku.get(row.sku);
  if(!p||p.isDemo){
   errors.push({line:row.line,message:!p?'SKU tidak ditemukan pada akun Anda.':'Produk simulasi tidak dapat menerima histori aktual.'});continue;
  }
  const productId=String(p._id);
  const old=byKey.get(productId+'\0'+row.date);
  if(old&&!(old.source==='csv'&&!old.isDemo&&old.quantity===row.quantity&&old.revenue===row.revenue)){
   errors.push({line:row.line,message:'Histori pada SKU/tanggal ini sudah ada dan tidak boleh ditimpa.'});continue;
  }
  rows.push({...row,productId,productName:p.name,status:old?'duplicate':'new'});
 }
 errors.sort((a,b)=>a.line-b.line);
 const newRows=rows.filter(x=>x.status==='new').length;
 const duplicates=rows.length-newRows;
 return {rows,errors,total:parsed.total,newRows,duplicates,canImport:errors.length===0,
  fingerprint:previewFingerprint(csv,rows,errors)};
}

function publicResult(result){
 return {total:result.total,newRows:result.newRows,duplicates:result.duplicates,
  errorCount:result.errors.length,errors:result.errors.slice(0,50),preview:result.rows.slice(0,20),
  canImport:result.canImport,fingerprint:result.fingerprint};
}

router.get('/template.csv',(_req,res)=>{
 res.setHeader('Content-Type','text/csv; charset=utf-8');
 res.setHeader('Content-Disposition','attachment; filename="template-histori-salestra.csv"');
 // Header only: never accidentally import fabricated example data as actual.
 res.send('\uFEFFdate,sku,quantity,revenue\r\n');
});
router.post('/preview',wrap(async(req,res)=>{
 const csv=req.body?.csv,parsed=parseHistoryCsv(csv,dateKey(new Date()));
 res.json(publicResult(await inspect(req.userId,csv,parsed)));
}));
router.post('/import',wrap(async(req,res)=>{
 const {csv,fingerprint}=req.body||{};
 const parsed=parseHistoryCsv(csv,dateKey(new Date()));
 if(typeof fingerprint!=='string'||!(/^[a-f0-9]{64}$/.test(fingerprint)))return res.status(400).json({message:'Lakukan preview terlebih dahulu.'});
 const result=await transaction(async session=>{
  // Serialize import vs product deletion/edit, without changing stock.
  const keys=[...new Set(parsed.rows.map(x=>x.sku))];
  const products=await Product.find({owner:req.userId,sku:{$in:keys},isDemo:false}).select('_id').sort({_id:1}).session(session).lean();
  for(const p of products)await Product.updateOne({_id:p._id,owner:req.userId},{$currentDate:{updatedAt:true}},{session,timestamps:false});
  const check=await inspect(req.userId,csv,parsed,session);
  if(!check.canImport)throw conflict('CSV memiliki konflik atau kesalahan. Lakukan preview ulang.');
  if(check.fingerprint!==fingerprint)throw conflict('Data berubah sejak preview. Lakukan preview ulang.');
  const docs=check.rows.filter(x=>x.status==='new').map(x=>({owner:req.userId,product:x.productId,date:x.date,quantity:x.quantity,revenue:x.revenue,isDemo:false,source:'csv'}));
  if(docs.length)await DailySale.insertMany(docs,{session,ordered:true});
  return {inserted:docs.length,duplicates:check.duplicates,total:check.total};
 });
 res.status(result.inserted?201:200).json(result);
}));
export default router;
