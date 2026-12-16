import mongoose from 'mongoose';
import {User,Product,Sale,DailySale,ForecastRun} from '../models/index.js';
export async function connectDatabase(uri){
 if(!uri)throw new Error('MONGO_URI wajib diisi.');
 const dbName=process.env.MONGO_DB_NAME?.trim();
 if(dbName&&!/^[a-zA-Z0-9_-]{1,63}$/.test(dbName))throw new Error('MONGO_DB_NAME tidak valid.');
 await mongoose.connect(uri,{serverSelectionTimeoutMS:10000,maxPoolSize:10,...(dbName?{dbName}:{})});
 try{
  const hello=await mongoose.connection.db.admin().command({hello:1});
  if(!hello.setName&&hello.msg!=='isdbgrid')throw new Error('MongoDB harus berupa replica set atau sharded cluster untuk transaksi atomik. Gunakan Atlas atau docker-compose.dev.yml.');
  await Promise.all([User,Product,Sale,DailySale,ForecastRun].map(model=>model.init()));
 }catch(error){await mongoose.disconnect();throw error;}
}
export function conflict(message){return Object.assign(new Error(message),{statusCode:409});}
export const transaction=fn=>mongoose.connection.transaction(fn);
