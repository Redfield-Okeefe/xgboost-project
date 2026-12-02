import { Router } from 'express';
import { Product, Sale, DailySale } from '../models/index.js';
import { auth } from '../middleware/auth.js';
import { wrap, positiveInteger, safeId, csvCell, dateKey } from '../services/utils.js';
const router = Router();
router.use(auth);
router.get('/', wrap(async (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const q = { owner: req.userId };
  if (req.query.from || req.query.to) {
    q.soldAt = {};
    if (req.query.from) q.soldAt.$gte = new Date(String(req.query.from) + 'T00:00:00+07:00');
    if (req.query.to) q.soldAt.$lte = new Date(String(req.query.to) + 'T23:59:59+07:00');
  }
  res.json(await Sale.find(q).sort({ soldAt: -1 }).limit(limit).lean());
}));
router.get('/export.csv', wrap(async (req, res) => {
  const sales = await Sale.find({ owner: req.userId }).sort({ soldAt: -1 }).limit(10000).lean();
  const rows = [['Invoice','Tanggal','Produk','SKU','Jumlah','Harga Satuan','Total','Demo'], ...sales.map(x=>[x.invoice,x.soldAt.toISOString(),x.productName,x.sku,x.quantity,x.unitPrice,x.total,x.isDemo?'Ya':'Tidak'])];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="laporan-penjualan.csv"');
  res.send('\uFEFF' + rows.map(r=>r.map(csvCell).join(',')).join('\r\n'));
}));
router.post('/', wrap(async (req, res) => {
  const { productId, quantity } = req.body || {};
  if (!safeId(productId) || !positiveInteger(quantity) || Number(quantity) > 100000) return res.status(400).json({ message: 'Pilih produk dan masukkan jumlah penjualan yang valid.' });
  const q = Number(quantity);
  const product = await Product.findOneAndUpdate({ _id: productId, owner: req.userId, stock: { $gte: q } }, { $inc: { stock: -q } }, { new: true });
  if (!product) return res.status(409).json({ message: 'Produk tidak ditemukan atau stok tidak mencukupi.' });
  const soldAt = new Date();
  const invoice = `INV-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  let sale;
  try {
    sale = await Sale.create({ owner: req.userId, product: product._id, productName: product.name, sku: product.sku, quantity: q, unitPrice: product.price, total: q * product.price, soldAt, invoice });
  } catch (err) {
    await Product.updateOne({ _id: product._id, owner: req.userId }, { $inc: { stock: q } });
    throw err;
  }
  try {
    await DailySale.findOneAndUpdate({ owner: req.userId, product: product._id, date: dateKey(soldAt) }, { $inc: { quantity: q, revenue: sale.total }, $setOnInsert: { isDemo: false } }, { upsert: true });
  } catch (err) {
    // Surface partial failure prominently. Sale persists for manual reconciliation; do not silently duplicate it.
    return res.status(500).json({ message: 'Transaksi tersimpan, tetapi agregasi harian gagal. Perlu rekonsiliasi.', saleId: sale._id });
  }
  res.status(201).json({ sale, stock: product.stock });
}));
export default router;
