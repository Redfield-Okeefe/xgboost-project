import { Router } from 'express';
import { cleanProductName, productNameKey, duplicateProductName } from '../services/productIdentity.js';
import { transaction, conflict } from '../services/database.js';
import { Product, Sale, DailySale } from '../models/index.js';
import { auth } from '../middleware/auth.js';
import { wrap, money, safeId, numericInput } from '../services/utils.js';
const validText=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max;
const validSku=v=>validText(v,1,120)&&!/[\x00-\x1f\x7f]/.test(v.trim());
const stockNumber=v=>numericInput(v)&&Number.isSafeInteger(Number(v))&&Number(v)>=0;
async function ensureUniqueName(owner, name, exceptId) {
  const filter = { owner, ...(exceptId ? { _id: { $ne: exceptId } } : {}) };
  const key = productNameKey(name);
  if(await Product.exists({ ...filter, nameKey: key })) throw conflict('Nama produk sudah digunakan.');
  const legacy = await Product.find({ ...filter, nameKey: { $exists: false } }).select('name').lean();
  if(duplicateProductName(legacy, name, exceptId)) throw conflict('Nama produk sudah digunakan.');
}
const router = Router();
router.use(auth);
router.get('/', wrap(async (req, res) => {
  const query = { owner: req.userId };
  if (req.query.q) query.$or = [{ name: { $regex: String(req.query.q).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }, { sku: { $regex: String(req.query.q).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }];
  res.json(await Product.find(query).sort({ createdAt: -1 }).lean());
}));
router.post('/', wrap(async (req, res) => {
  const { name, sku, category, price, stock, minStock = 10 } = req.body || {};
  if (!validText(name,2,120) || !validSku(sku) || (category!==undefined&&!validText(category,1,80)) ||
      !money(price) || !stockNumber(stock) || !stockNumber(minStock)) {
    return res.status(400).json({ message: 'Data produk tidak valid. Periksa nama, SKU, harga dan stok.' });
  }
  const cleanName = cleanProductName(name);
  if(!validText(cleanName,2,120)) return res.status(400).json({message:'Nama produk tidak valid.'});
  await ensureUniqueName(req.userId, cleanName);
  const item = await Product.create({ owner: req.userId, name: cleanName, nameKey: productNameKey(cleanName), sku: sku.trim().toUpperCase(), category: category?.trim() || 'Lainnya', price: Number(price), stock: Number(stock), minStock: Number(minStock) });
  res.status(201).json(item);
}));
router.patch('/:id', wrap(async (req, res) => {
  if (!safeId(req.params.id)) return res.status(400).json({ message: 'ID produk tidak valid.' });
  const allowed = {};
  for (const key of ['name', 'sku', 'category', 'price', 'stock', 'minStock']) if (Object.hasOwn(req.body || {}, key)) allowed[key] = req.body[key];
  if (!Object.keys(allowed).length) return res.status(400).json({ message: 'Tidak ada data untuk diperbarui.' });
  if (allowed.name !== undefined && !validText(allowed.name,2,120)) return res.status(400).json({ message: 'Nama minimal 2 karakter.' });
  if (allowed.sku !== undefined && !validSku(allowed.sku)) return res.status(400).json({ message: 'SKU tidak valid.' });
  for (const key of ['stock','minStock']) if (allowed[key] !== undefined && !stockNumber(allowed[key])) return res.status(400).json({ message: `${key} harus bilangan bulat nonnegatif.` });
  if (allowed.category !== undefined && !validText(allowed.category,1,80)) return res.status(400).json({message:'Kategori tidak valid.'});
  if (allowed.category !== undefined) allowed.category=allowed.category.trim();
  if (allowed.price !== undefined && !money(allowed.price)) return res.status(400).json({ message: 'Harga tidak valid.' });
  for (const key of ['stock','minStock','price']) if (allowed[key] !== undefined) allowed[key] = Number(allowed[key]);
  if (allowed.sku !== undefined) allowed.sku = allowed.sku.trim().toUpperCase();
  if (allowed.name !== undefined) {
    allowed.name = cleanProductName(allowed.name);
    if(!validText(allowed.name,2,120)) return res.status(400).json({message:'Nama produk tidak valid.'});
    await ensureUniqueName(req.userId, allowed.name, req.params.id);
    allowed.nameKey = productNameKey(allowed.name);
  }
  const item = await Product.findOneAndUpdate({ _id: req.params.id, owner: req.userId }, { $set: allowed }, { new: true, runValidators: true });
  if (!item) return res.status(404).json({ message: 'Produk tidak ditemukan.' });
  res.json(item);
}));
router.delete('/:id', wrap(async (req, res) => {
  if (!safeId(req.params.id)) return res.status(400).json({ message: 'ID produk tidak valid.' });
  const filter = { product: req.params.id, owner: req.userId };
  const item=await transaction(async session=>{
    // Delete first inside the transaction: concurrent sales update the same product.
    const deleted=await Product.findOneAndDelete({_id:req.params.id,owner:req.userId},{session});
    if(deleted&&((await Sale.exists(filter).session(session))||(await DailySale.exists(filter).session(session))))throw conflict('Produk dengan riwayat penjualan tidak boleh dihapus.');
    return deleted;
  });
  if (!item) return res.status(404).json({ message: 'Produk tidak ditemukan.' });
  res.json({ message: 'Produk dihapus.' });
}));
export default router;
