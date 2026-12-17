import mongoose from 'mongoose';

// The full immutable ObjectId keeps new invoice numbers unique without a counter.
// Legacy numbers remain stored in the database and searchable.
export function invoiceNumber(id) {
  const hex = String(id);
  if (!/^[a-f0-9]{24}$/i.test(hex)) throw new Error('ID invoice tidak valid.');
  return 'INV-' + hex.toUpperCase();
}
export function newInvoice() {
  const _id = new mongoose.Types.ObjectId();
  return {_id, invoice: invoiceNumber(_id)};
}
export function publicSale(row) {
  const sale = typeof row.toObject === 'function' ? row.toObject() : row;
  const invoice = invoiceNumber(sale._id);
  return {...sale, invoice, ...(sale.invoice !== invoice ? {legacyInvoice:sale.invoice} : {})};
}
export function invoiceSearchClause(q, escaped) {
  if (/^INV-[0-9a-f]{24}$/i.test(q)) return {_id:new mongoose.Types.ObjectId(q.slice(4))};
  // Match the canonical alias, including partial invoice searches on existing records.
  if (!/^(?:INV-)?[a-f0-9]*$/i.test(q) && !/^I(?:N(?:V-?)?)?$/i.test(q)) return null;
  return {$expr:{$regexMatch:{input:{$concat:['INV-',{$toString:'$_id'}]},regex:escaped,options:'i'}}};
}
