import 'dotenv/config';
import mongoose from 'mongoose';
import {createApp} from './app.js';
import {connectDatabase} from './services/database.js';
import {checkPython} from './services/python.js';
const port=Number(process.env.PORT||5000);
const host=process.env.NODE_ENV==='production'?'0.0.0.0':'127.0.0.1';
let stage='configuration';
try{
 const app=createApp({pythonReady:true});
 stage='python';
 await checkPython();
 console.log('[startup] Python/XGBoost ready');
 stage='database';
 if(process.env.MONGO_URI?.includes('<PASSWORD_URL_ENCODED>'))throw new Error('Isi password database pada .env lokal.');
 await connectDatabase(process.env.MONGO_URI);
 console.log('[startup] MongoDB ready');
 stage='listen';
 const server=app.listen(port,host,()=>console.log('Salestra API ready on '+host+':'+port));
 server.on('error',async()=>{console.error('Server gagal membuka port.');await mongoose.disconnect();process.exit(1);});
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
  const deadline=setTimeout(()=>process.exit(1),10000);deadline.unref();
  server.close(async()=>{await mongoose.disconnect();clearTimeout(deadline);process.exit(0);});
 });
}catch(error){
 const safeToken=value=>typeof value==='string'||typeof value==='number'?(/^[A-Za-z0-9_-]{1,80}$/.test(String(value))?String(value):'unknown'):'unknown';
 const hints={configuration:'Periksa JWT_SECRET dan TRUST_PROXY_HOPS.',python:'Periksa PYTHON_BIN dan dependency XGBoost.',database:'Periksa MONGO_URI, autentikasi, DNS, Network Access dan replica set.',listen:'Periksa PORT.'};
 console.error('[startup] Gagal', {stage,name:safeToken(error?.name),code:safeToken(error?.code),syscall:safeToken(error?.syscall)});
 console.error(hints[stage]);
 await mongoose.disconnect().catch(()=>{});
 process.exit(1);
}
