import 'dotenv/config';
import mongoose from 'mongoose';
import {createApp} from './app.js';
import {connectDatabase} from './services/database.js';
import {checkPython} from './services/python.js';
const port=Number(process.env.PORT||5000);
try{
 const app=createApp({pythonReady:true});
 await checkPython();
 await connectDatabase(process.env.MONGO_URI);
 const server=app.listen(port,'0.0.0.0',()=>console.log('Arunika API ready on port '+port));
 server.on('error',async()=>{console.error('Server gagal membuka port.');await mongoose.disconnect();process.exit(1);});
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
  const deadline=setTimeout(()=>process.exit(1),10000);deadline.unref();
  server.close(async()=>{await mongoose.disconnect();clearTimeout(deadline);process.exit(0);});
 });
}catch(error){
 console.error('Backend gagal dimulai:',error.message.includes('replica set')?error.message:'Periksa MONGO_URI, JWT_SECRET, koneksi MongoDB, dan instalasi Python/XGBoost.');
 await mongoose.disconnect().catch(()=>{});
 process.exit(1);
}
