// The canonical identity is scoped to one account, independent of SKU.
export const cleanProductName = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
export const productNameKey = value => cleanProductName(value).toLocaleLowerCase('id-ID');
export const duplicateProductName = (rows, name, exceptId) =>
  rows.some(row => (!exceptId || String(row._id) !== String(exceptId)) && productNameKey(row.name) === productNameKey(name));
