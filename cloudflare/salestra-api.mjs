// Salestra only: same-origin API relay to the fixed Uppcoder HTTPS backend.
// Static React assets are served by Cloudflare; no database credentials live here.
const BACKEND='https://dceiva0a-express-salestra-backend.apps-2.websson.cloud';
const METHODS=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
const REQUEST_HEADERS=['accept','authorization','content-type','if-none-match','if-modified-since'];
const reply=(status,message)=>new Response(JSON.stringify({message}),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname!=='/api'&&!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  const origin=request.headers.get('Origin');
  if(origin&&origin!==url.origin)return reply(403,'Origin tidak diizinkan.');
  if(!METHODS.has(request.method))return reply(405,'Metode tidak diizinkan.');
  // Fixed upstream: a caller cannot supply a destination URL or override credentials.
  const target=new URL(BACKEND);
  target.pathname=url.pathname;
  target.search=url.search;
  const headers=new Headers();
  for(const name of REQUEST_HEADERS){const value=request.headers.get(name);if(value!==null)headers.set(name,value);}
  try{
   const response=await fetch(target,{method:request.method,headers,body:['GET','HEAD'].includes(request.method)?undefined:request.body,redirect:'manual',cf:{cacheEverything:false,cacheTtl:0}});
   if(response.status>=300&&response.status<400&&response.status!==304)return reply(502,'Redirect backend tidak diizinkan.');
   const resultHeaders=new Headers(response.headers);
   // Do not forward cookies or cross-origin access headers. Auth stays with Salestra's JWT.
   for(const name of [...resultHeaders.keys()])if(name==='set-cookie'||name.startsWith('access-control-')||['connection','transfer-encoding','content-length'].includes(name))resultHeaders.delete(name);
   resultHeaders.set('Cache-Control','no-store');
   return new Response(response.body,{status:response.status,headers:resultHeaders});
  }catch{return reply(502,'Backend Salestra tidak dapat dihubungi. Coba lagi nanti.');}
 }
};
