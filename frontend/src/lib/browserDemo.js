// Browser-only prototype store. No HTTP requests, no server authentication.
// All accounts and business data are demonstration data on this browser/origin.
const catalog=[
 ['Kopi Susu Gula Aren','MNM-001','Minuman',18000,190,30,'#DCFCE7',24],
 ['Es Teh Lemon','MNM-002','Minuman',12000,165,25,'#E0F2FE',33],
 ['Roti Cokelat','MKN-003','Makanan',14000,90,20,'#FEF3C7',19],
 ['Nasi Ayam Geprek','MKN-004','Makanan',23000,140,25,'#FCE7F3',28],
 ['Keripik Pisang','SNK-005','Snack',16000,36,40,'#EDE9FE',16],
 ['Cookies Premium','SNK-006','Snack',25000,21,25,'#FEE2E2',12]
];
const DAY=86400000;
const dateKey=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const calendarKey=t=>new Date(t).toISOString().slice(0,10);
const id=()=>globalThis.crypto.randomUUID();
const fail=(message,status=400)=>{const error=new Error(message);error.response={status,data:{message}};throw error};
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function passwordHash(password,salt){
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 return hex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:210000},key,256)));
}
function csv(rows){
 const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[\s]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
const recent=sales=>[...sales].sort((a,b)=>b.soldAt.localeCompare(a.soldAt));
const cleanEmail=v=>String(v??'').trim().toLowerCase();
const profile=a=>({id:a.id,name:a.name,email:a.email});
function productFields(input){
 const name=String(input.name??'').trim(),sku=String(input.sku??'').trim().toUpperCase(),category=String(input.category||'Lainnya');
 const nums=['price','stock','minStock'];
 if(name.length<2||!sku||nums.some(k=>input[k]===null||input[k]===undefined||String(input[k]).trim()===''||!Number.isSafeInteger(Number(input[k]))||Number(input[k])<0))fail('Data produk tidak valid. Periksa nama, SKU, harga dan stok.');
 return {name,sku,category,price:Number(input.price),stock:Number(input.stock),minStock:Number(input.minStock)};
}
function dailyRows(account){
 // Regenerate fixed synthetic history rather than consuming storage for thousands of records.
 const map=new Map(), add=(p,date,quantity,revenue,isDemo)=>{
  const key=p+'|'+date, previous=map.get(key);
  if(previous){previous.quantity+=quantity;previous.revenue+=revenue;previous.isDemo=previous.isDemo||isDemo;}
  else map.set(key,{product:p,date,quantity,revenue,isDemo});
 };
 if(account.seeded){
  for(let t=Date.UTC(2023,0,1);t<=Date.UTC(2026,9,31);t+=DAY){
   const dt=new Date(t),date=calendarKey(t),day=dt.getUTCDay(),month=dt.getUTCMonth();
   catalog.forEach((row,i)=>{
    const x=Math.sin(t/DAY*7*78.233+i*11*78.233+12.345)*43758.5453;
    const noise=.68+(x-Math.floor(x))*.66;
    const season=1+.18*Math.sin(2*Math.PI*(month+1)/12+i);
    const weekend=day===0||day===6?1.22:1;
    const growth=1+(dt.getUTCFullYear()-2023)*.04;
    const special=dt.getUTCDate()===1||dt.getUTCDate()===15?1.18:1;
    const qty=Math.max(0,Math.round(row[7]*season*weekend*growth*noise*special));
    add('demo-'+row[1],date,qty,qty*row[3],true);
   });
  }
 }
 for(const s of account.sales)add(s.product,dateKey(new Date(s.soldAt)),s.quantity,s.total,s.isDemo);
 return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function createBrowserDemo({storage,tokenKey,userKey,onLogout=()=>{}}){
 const storeKey='arunika-prototype-demo-v1:'+tokenKey;
 function read(){
  let raw;try{raw=storage.getItem(storeKey);return raw?JSON.parse(raw):{accounts:[]};}
  catch{fail('Penyimpanan browser tidak tersedia atau rusak. Gunakan browser normal dan data uji saja.',503)}
 }
 function save(data){try{storage.setItem(storeKey,JSON.stringify(data))}catch{fail('Penyimpanan browser penuh atau diblokir. Perubahan tidak tersimpan.',507)}}
 function issue(data,a){a.session=id();save(data);return {user:profile(a),token:a.session}}
 async function request(method,url,body={}){
  const u=new URL(url,'https://prototype.invalid'),p=u.pathname,q=u.searchParams;
  let data=read();
  if(method==='POST'&&p==='/auth/register'){
   const name=String(body.name??'').trim(),email=cleanEmail(body.email),password=body.password;
   if(name.length<2||name.length>80||!/^\S+@\S+\.\S+$/.test(email)||typeof password!=='string'||password.length<8||password.length>256)fail('Nama, email valid, dan password 8–256 karakter wajib diisi.');
   if(data.accounts.some(a=>a.email===email))fail('Email sudah terdaftar.',409);
   const salt=hex(crypto.getRandomValues(new Uint8Array(16))),hash=await passwordHash(password,salt);
   data=read();if(data.accounts.some(a=>a.email===email))fail('Email sudah terdaftar.',409);
   const a={id:id(),name,email,salt,hash,products:[],sales:[],seeded:false};
   data.accounts.push(a);return {data:issue(data,a)};
  }
  if(method==='POST'&&p==='/auth/login'){
   const email=cleanEmail(body.email),a=data.accounts.find(a=>a.email===email);
   if(!a||typeof body.password!=='string'||body.password.length>256||await passwordHash(body.password,a.salt)!==a.hash)fail('Email atau password salah.',401);
   data=read();const fresh=data.accounts.find(x=>x.id===a.id);if(!fresh)fail('Akun tidak ditemukan.',401);
   return {data:issue(data,fresh)};
  }
  const token=storage.getItem(tokenKey),a=token&&data.accounts.find(x=>x.session===token);
  if(!a){storage.removeItem(tokenKey);storage.removeItem(userKey);onLogout();fail('Silakan masuk kembali.',401)}
  const answer=v=>({data:v}),persist=v=>{save(data);return answer(v)};
  if(method==='GET'&&p==='/auth/me')return answer({user:profile(a)});
  if(method==='GET'&&p==='/health')return answer({ok:true,mode:'browser-demo',database:'browser-only',version:'1.0.0'});
  if(method==='GET'&&p==='/demo/status')return answer({enabled:true,seeded:a.seeded});
  if(method==='POST'&&p==='/demo/seed'){
   if(a.products.length||a.seeded)fail('Data produk sudah ada. Seed hanya untuk akun yang masih kosong.',409);
   a.products=catalog.map(row=>({_id:'demo-'+row[1],name:row[0],sku:row[1],category:row[2],price:row[3],stock:row[4],minStock:row[5],color:row[6],isDemo:true}));
   for(let i=0;i<14;i++){const product=a.products[i%6],quantity=1+i%4;
    a.sales.push({_id:id(),product:product._id,productName:product.name,sku:product.sku,quantity,unitPrice:product.price,total:quantity*product.price,soldAt:new Date(Date.now()-(i%5)*DAY).toISOString(),invoice:'DEMO-'+String(i+1).padStart(4,'0'),isDemo:true});
   }
   a.seeded=true;return persist({products:6,dailyRows:Math.round((Date.UTC(2026,9,31)-Date.UTC(2023,0,1))/DAY+1)*6,transactions:14});
  }
  if(method==='GET'&&p==='/products')return answer([...a.products].reverse());
  if(method==='POST'&&p==='/products'){
   const fields=productFields(body);
   if(a.products.some(x=>x.sku===fields.sku))fail('SKU sudah digunakan.',409);
   const item={_id:id(),...fields,isDemo:false};a.products.push(item);return persist(item);
  }
  if(p.startsWith('/products/')&&['PATCH','DELETE'].includes(method)){
   const productId=decodeURIComponent(p.slice('/products/'.length)),i=a.products.findIndex(x=>x._id===productId);
   if(i<0)fail('Produk tidak ditemukan.',404);const item=a.products[i];
   if(method==='PATCH'){
    const fields=productFields({...item,...body});if(a.products.some(x=>x._id!==productId&&x.sku===fields.sku))fail('SKU sudah digunakan.',409);
    a.products[i]={...item,...fields};return persist(a.products[i]);
   }
   if(item.isDemo||a.sales.some(x=>x.product===productId))fail('Produk dengan riwayat penjualan tidak boleh dihapus.',409);
   a.products.splice(i,1);return persist({message:'Produk dihapus.'});
  }
  if(method==='GET'&&p==='/sales'){
   const limit=Math.min(200,Math.max(1,Number(q.get('limit'))||50));
   return answer(recent(a.sales).filter(s=>{const d=dateKey(new Date(s.soldAt));return (!q.get('from')||d>=q.get('from'))&&(!q.get('to')||d<=q.get('to'));}).slice(0,limit));
  }
  if(method==='POST'&&p==='/sales'){
   const item=a.products.find(x=>x._id===body.productId),quantity=Number(body.quantity);
   if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)fail('Jumlah penjualan tidak valid.');
   if(!item||quantity>item.stock)fail('Produk tidak ditemukan atau stok tidak mencukupi.',409);
   const total=quantity*item.price;if(!Number.isSafeInteger(total))fail('Total penjualan terlalu besar.');
   const sale={_id:id(),product:item._id,productName:item.name,sku:item.sku,quantity,unitPrice:item.price,total,soldAt:new Date().toISOString(),invoice:'INV-'+Date.now()+'-'+id().slice(0,8),isDemo:true};
   item.stock-=quantity;a.sales.push(sale);return persist({sale,stock:item.stock});
  }
  if(method==='GET'&&p==='/sales/export.csv')return answer(csv([['Invoice','Tanggal','Produk','SKU','Jumlah','Harga Satuan','Total','Demo'],...recent(a.sales).slice(0,10000).map(s=>[s.invoice,s.soldAt,s.productName,s.sku,s.quantity,s.unitPrice,s.total,'Ya'])]));
  if(method==='GET'&&p==='/forecast/latest')return answer(null);
  if(method==='POST'&&p==='/forecast/train'){
   if(!a.products.some(x=>x._id===body.productId))fail('Produk tidak ditemukan.',404);
   if(![7,14,30].includes(Number(body.horizon)))fail('Pilih horizon 7, 14, atau 30 hari.');
   if(dailyRows(a).filter(x=>x.product===body.productId).length<90)fail('Minimal 90 hari data penjualan diperlukan untuk melatih model.',422);
   fail('Pelatihan XGBoost asli membutuhkan Python dan backend. Mode demo browser tidak menjalankan model atau membuat metrik palsu.',503);
  }
  if(method==='GET'&&p.startsWith('/analytics/')){
   const rows=dailyRows(a),today=dateKey(new Date()),from=days=>dateKey(new Date(Date.now()-(days-1)*DAY));
   if(p==='/analytics/summary'){
    const last=rows.filter(x=>x.date>=from(30)&&x.date<=today);
    return answer({products:a.products.length,lowStock:a.products.filter(x=>x.stock<=x.minStock).length,stockUnits:a.products.reduce((n,x)=>n+x.stock,0),revenue30d:last.reduce((n,x)=>n+x.revenue,0),sold30d:last.reduce((n,x)=>n+x.quantity,0),recentSales:recent(a.sales).slice(0,6)});
   }
   if(p==='/analytics/trend'){
    const days=[30,90,180].includes(Number(q.get('days')))?Number(q.get('days')):30;
    const values=new Map();for(const row of rows){const v=values.get(row.date)||{date:row.date,revenue:0,units:0};v.revenue+=row.revenue;v.units+=row.quantity;values.set(row.date,v)}
    return answer(Array.from({length:days},(_,i)=>{const date=from(days-i);return values.get(date)||{date,revenue:0,units:0}}));
   }
   if(p==='/analytics/top-products'){
    const values=new Map();for(const row of rows.filter(x=>x.date>=from(90)&&x.date<=today)){const v=values.get(row.product)||{name:a.products.find(x=>x._id===row.product)?.name||'Produk',units:0,revenue:0};v.units+=row.quantity;v.revenue+=row.revenue;values.set(row.product,v)}
    return answer([...values.values()].sort((x,y)=>y.units-x.units).slice(0,6));
   }
   if(p==='/analytics/daily.csv')return answer(csv([['Tanggal','SKU','Produk','Unit Terjual','Total Pendapatan','Dataset Demo'],...rows.slice(0,20000).map(x=>{const product=a.products.find(y=>y._id===x.product);return [x.date,product?.sku,product?.name,x.quantity,x.revenue,'Ya']})]));
  }
  fail('Fitur tidak tersedia pada demo browser.',404);
 }
 return {get:(u)=>request('GET',u),post:(u,b)=>request('POST',u,b),patch:(u,b)=>request('PATCH',u,b),delete:(u)=>request('DELETE',u)};
}
