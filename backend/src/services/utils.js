import mongoose from 'mongoose';
export const safeId = (id) => mongoose.isValidObjectId(id);
export const dateKey = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
export function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
export const numericInput = v => typeof v==='number'||(typeof v==='string'&&v.trim()!=='');
export function positiveInteger(v) {
  return numericInput(v) && Number.isSafeInteger(Number(v)) && Number(v) > 0;
}
export function money(v) { return numericInput(v) && Number.isFinite(Number(v)) && Number(v) >= 0; }
export function csvCell(v) {
  const value = String(v ?? '');
  const guarded = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + guarded.replaceAll('"', '""') + '"';
}
