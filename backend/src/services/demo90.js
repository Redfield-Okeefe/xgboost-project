export const DEMO_BATCH = 'retail-90-v1';
export const demoCatalog90 = [
  ['Air Mineral 600 ml','Minuman',5000,160,25,28],
  ['Teh Melati Botol','Minuman',8000,120,20,20],
  ['Susu Cokelat UHT','Minuman',12000,90,15,15],
  ['Roti Keju','Makanan',15000,60,12,14],
  ['Biskuit Cokelat','Snack',10000,90,15,18],
  ['Mie Instan Goreng','Sembako',4000,220,40,35],
  ['Beras Premium 1 kg','Sembako',16500,80,10,13],
  ['Minyak Goreng 1 L','Sembako',19000,70,12,12],
  ['Sabun Mandi Batang','Lainnya',6500,36,40,11],
  ['Tisu Wajah 250 Lembar','Lainnya',12500,28,30,9]
].map(([name,category,price,stock,minStock,baseline],i)=>({
  name,category,price,stock,minStock,baseline,sku:'SIM90-'+String(i+1).padStart(3,'0')
}));
const dayMs=86_400_000;
const noise=n=>{const x=Math.sin(n*78.233+12.345)*43758.5453;return x-Math.floor(x)};
export function makeDemo90History(items, today, owner) {
  const start=Date.parse(today+'T00:00:00Z')-90*dayMs;
  const daily=[],sales=[];
  for(let d=0;d<90;d++){
    const dt=new Date(start+d*dayMs),date=dt.toISOString().slice(0,10);
    for(const p of items){
      const i=demoCatalog90.findIndex(x=>x.sku===p.sku),base=demoCatalog90[i].baseline;
      const quantity=Math.max(1,Math.round(base*(dt.getUTCDay()%6===0?1.25:1)*(0.75+noise(d*37+i*13)*0.5)*(1+d/450)));
      const revenue=quantity*p.price;
      daily.push({owner,product:p._id,date,quantity,revenue,isDemo:true});
      sales.push({owner,product:p._id,productName:p.name,sku:p.sku,quantity,unitPrice:p.price,total:revenue,soldAt:new Date(date+'T10:00:00+07:00'),invoice:'SIM90-'+date.replaceAll('-','')+'-'+String(i+1).padStart(3,'0'),isDemo:true});
    }
  }
  return {daily,sales,from:new Date(start).toISOString().slice(0,10),to:new Date(start+89*dayMs).toISOString().slice(0,10)};
}
