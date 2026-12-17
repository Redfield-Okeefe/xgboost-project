const text=v=>typeof v==='string'?v.trim():'';
const number=v=>typeof v==='number'||(typeof v==='string'&&v.trim()!=='')?Number(v):NaN;
const integer=v=>Number.isSafeInteger(number(v))&&number(v)>=0;
export function authErrors(form,register){
 const e={};
 if(register&&(text(form.name).length<2||text(form.name).length>80))e.name='Nama harus 2–80 karakter.';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(form.email))||text(form.email).length>254)e.email='Masukkan alamat email yang valid.';
 if(!form.password)e.password='Password wajib diisi.';
 else if(register&&(form.password.length<8||new TextEncoder().encode(form.password).length>72))e.password='Password minimal 8 karakter dan maksimal 72 byte.';
 return e;
}
export const productNameKey=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('id-ID');
export function duplicateProductErrors(form,rows=[],exceptId){
 const e={},others=rows.filter(p=>!exceptId||String(p._id)!==String(exceptId));
 if(productNameKey(form.name)&&others.some(p=>productNameKey(p.name)===productNameKey(form.name)))e.name='Nama produk sudah digunakan.';
 if(text(form.sku)&&others.some(p=>text(p.sku).toUpperCase()===text(form.sku).toUpperCase()))e.sku='SKU sudah digunakan.';
 return e;
}
export function productErrors(form,rows=[],exceptId){
 const e={};
 if(text(form.name).length<2||text(form.name).length>120)e.name='Nama harus 2–120 karakter.';
 if(!text(form.sku)||text(form.sku).length>120||/[\x00-\x1f\x7f]/.test(text(form.sku)))e.sku='SKU wajib diisi, maksimal 120 karakter tanpa karakter kontrol.';
 if(!text(form.category)||text(form.category).length>80)e.category='Kategori wajib diisi, maksimal 80 karakter.';
 if(!Number.isFinite(number(form.price))||number(form.price)<0)e.price='Harga harus berupa angka nonnegatif.';
 for(const k of ['stock','minStock'])if(!integer(form[k]))e[k]='Masukkan bilangan bulat nonnegatif.';
 return {...e,...duplicateProductErrors(form,rows,exceptId)};
}
export function quantityError(q,stock){
 const n=number(q);
 if(!Number.isSafeInteger(n)||n<1||n>100000)return 'Jumlah harus bilangan bulat 1–100.000.';
 if(n>stock)return 'Jumlah penjualan melebihi stok yang tersedia.';
 return '';
}
export function dateRangeError(from,to){return from&&to&&from>to?'Tanggal akhir tidak boleh sebelum tanggal awal.':'';}
export function focusInvalid(form){requestAnimationFrame(()=>form?.querySelector('[aria-invalid="true"]')?.focus());}
