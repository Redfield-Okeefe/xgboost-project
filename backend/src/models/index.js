import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const owner = { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true };
export const User = model('User', new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true }
}, { timestamps: true }));
const productSchema = new Schema({
  owner, sku: { type: String, trim: true, required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  nameKey: { type: String, select: false },
  demoBatch: { type: String },
  category: { type: String, required: true, default: 'Lainnya' },
  price: { type: Number, required: true, min: 0 },
  stock: { type: Number, required: true, min: 0 },
  minStock: { type: Number, default: 10, min: 0 },
  color: { type: String, default: '#DCFCE7' },
  isDemo: { type: Boolean, default: false }
}, { timestamps: true });
productSchema.index({ owner: 1, sku: 1 }, { unique: true });
// Partial index leaves pre-existing products untouched; new writes are race-safe.
productSchema.index({ owner: 1, nameKey: 1 }, { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } });
export const Product = model('Product', productSchema);
const saleSchema = new Schema({
  owner, product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  sku: { type: String, required: true },
  quantity: { type: Number, min: 1, required: true },
  unitPrice: { type: Number, min: 0, required: true },
  total: { type: Number, min: 0, required: true },
  soldAt: { type: Date, default: Date.now, required: true },
  invoice: { type: String, required: true },
  isDemo: { type: Boolean, default: false }
}, { timestamps: true });
saleSchema.index({ owner: 1, soldAt: -1 });
export const Sale = model('Sale', saleSchema);
const dailySaleSchema = new Schema({
  owner, product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  date: { type: String, required: true },
  quantity: { type: Number, min: 0, required: true },
  revenue: { type: Number, min: 0, required: true },
  source: { type: String, enum: ['csv'] }, // absent for existing live/demo aggregates
  isDemo: { type: Boolean, default: false }
}, { timestamps: true });
dailySaleSchema.index({ owner: 1, product: 1, date: 1 }, { unique: true });
dailySaleSchema.index({ owner: 1, date: 1 });
export const DailySale = model('DailySale', dailySaleSchema);
const forecastSchema = new Schema({
  owner, product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: String,
  horizon: Number,
  metrics: Schema.Types.Mixed,
  testPreview: [Schema.Types.Mixed],
  history: [Schema.Types.Mixed],
  predictions: [Schema.Types.Mixed],
  trainedRows: Number,
  lastDataDate: String,
  dataSource: String
}, { timestamps: true });
forecastSchema.index({ owner: 1, product: 1, createdAt: -1 });
export const ForecastRun = model('ForecastRun', forecastSchema);
