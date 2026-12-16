import { createHash } from 'node:crypto';

export const MAX_ROWS = 2000;
export const MAX_BYTES = 100 * 1024;
const HEADER = ['date','sku','quantity','revenue'];
const fail = message => Object.assign(new Error(message), {statusCode:400});

// Strict comma or semicolon CSV, including UTF-8 BOM, CRLF and escaped quotes.
// A quoted field can contain the delimiter, but not a newline (daily records).
export function parseHistoryCsv(input, today) {
 if(typeof input!=='string'||!input.trim())throw fail('CSV kosong.');
 if(Buffer.byteLength(input,'utf8')>MAX_BYTES)throw fail('Ukuran CSV maksimal 100 KiB.');
 const lines=input.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
 const first=lines.findIndex(line=>line.trim());
 if(first<0)throw fail('CSV kosong.');
 const delimiter=lines[first].includes(';')?';':',';
 function cells(line,number){
  const values=[];let value='',state='start';
  for(let i=0;i<line.length;i++){
   const c=line[i];
   if(state==='quoted'){
    if(c==='"'){if(line[i+1]==='"'){value+='"';i++;}else state='closed';}
    else value+=c;
   }else if(c===delimiter){values.push(value.trim());value='';state='start';}
   else if(state==='closed'){if(!/\s/.test(c))throw fail('Format kutip CSV salah pada baris '+number+'.');}
   else if(c==='"'){if(state!=='start')throw fail('Format kutip CSV salah pada baris '+number+'.');state='quoted';}
   else {value+=c;state='plain';}
  }
  if(state==='quoted')throw fail('Kutip CSV belum ditutup pada baris '+number+'.');
  values.push(value.trim());return values;
 }
 const header=cells(lines[first],first+1).map(v=>v.toLowerCase());
 if(header.length!==4||HEADER.some((v,i)=>header[i]!==v))throw fail('Header wajib: date,sku,quantity,revenue (urutan sama).');
 const rows=[],errors=[],seen=new Set();let total=0;
 const oldest=new Date(Date.parse(today+'T00:00:00Z')-1800*86400000).toISOString().slice(0,10);
 const numeric=(s,max)=>/^\d+$/.test(s)&&Number.isSafeInteger(Number(s))&&Number(s)<=max;
 for(let i=first+1;i<lines.length;i++){
  if(!lines[i].trim())continue;
  if(++total>MAX_ROWS)throw fail('Maksimal 2.000 baris data per file.');
  const fields=cells(lines[i],i+1);
  const [date,rawSku,q,r]=fields;
  const sku=rawSku?.toUpperCase();
  let error;
  if(fields.length!==4)error='Harus berisi 4 kolom.';
  else if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)error='Tanggal harus valid (YYYY-MM-DD).';
  else if(date>=today||date<oldest)error='Tanggal harus sebelum hari ini dan maksimal 1.800 hari ke belakang.';
  else if(!sku||sku.length>120||/[\x00-\x1F\x7F]/.test(sku))error='SKU tidak valid.';
  else if(!numeric(q,100000)||!numeric(r,1000000000000))error='Quantity/revenue harus bilangan bulat nonnegatif tanpa pemisah (maks. 100.000 unit / Rp1 triliun).';
  else if(Number(q)===0&&Number(r)!==0)error='Quantity nol harus memiliki revenue nol.';
  else if(seen.has(sku+'\0'+date))error='SKU dan tanggal duplikat dalam file.';
  if(error){errors.push({line:i+1,message:error});continue;}
  seen.add(sku+'\0'+date);
  rows.push({line:i+1,date,sku,quantity:Number(q),revenue:Number(r)});
 }
 if(!total)throw fail('CSV tidak memiliki baris data.');
 return {rows,errors,total};
}

export function previewFingerprint(csv,rows,errors){
 return createHash('sha256').update(JSON.stringify([csv,rows.map(({line,productId,status})=>[line,productId,status]),errors])).digest('hex');
}
