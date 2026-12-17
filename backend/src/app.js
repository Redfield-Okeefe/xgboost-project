import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import authRoutes from './routes/auth.js';
import productsRoutes from './routes/products.js';
import salesRoutes from './routes/sales.js';
import analyticsRoutes from './routes/analytics.js';
import forecastRoutes from './routes/forecast.js';
import demoRoutes from './routes/demo.js';
import historyRoutes from './routes/history.js';
export function createApp({pythonReady=false}={}) {
const app=express();
if(!process.env.JWT_SECRET || process.env.JWT_SECRET.length<32)throw new Error('Set JWT_SECRET minimal 32 karakter pada backend/.env');
app.disable('x-powered-by');
if(process.env.TRUST_PROXY_HOPS){const hops=Number(process.env.TRUST_PROXY_HOPS);if(!Number.isInteger(hops)||hops<1||hops>5)throw new Error('TRUST_PROXY_HOPS harus 1–5.');app.set('trust proxy',hops);}
app.use(helmet());
app.use(cors({origin:(process.env.FRONTEND_URL||'http://localhost:5173').split(',').map(x=>x.trim())}));
app.use(express.json({limit:'300kb'}));
app.use('/api/auth',rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:'draft-8',legacyHeaders:false}));
app.get('/api/health/live',(_req,res)=>res.json({ok:true}));
app.get('/api/health',async(_req,res)=>{
 let connected=false;
 try{if(mongoose.connection.readyState===1){await mongoose.connection.db.command({ping:1},{timeoutMS:2500});connected=true;}}catch{}
 const ok=connected&&pythonReady;
 res.status(ok?200:503).json({ok,database:connected?'connected':'disconnected',python:pythonReady?'ready':'unavailable',version:'1.1.1'});
});
app.use('/api/auth',authRoutes);
app.use('/api/products',productsRoutes);
app.use('/api/sales',salesRoutes);
app.use('/api/analytics',analyticsRoutes);
app.use('/api/forecast',forecastRoutes);
app.use('/api/demo',demoRoutes);
app.use('/api/history',historyRoutes);
app.use((req,res)=>res.status(404).json({message:'Endpoint tidak ditemukan.'}));
app.use((err,req,res,next)=>{
 console.error('[API]',err.message);
 if(err.type==='entity.parse.failed')return res.status(400).json({message:'Format JSON tidak valid.'});
 if(err.type==='entity.too.large')return res.status(413).json({message:'Ukuran permintaan terlalu besar.'});
 if([400,409,413,503].includes(err.statusCode))return res.status(err.statusCode).json({message:err.message});
 if(err.code===11000)return res.status(409).json({message:err.keyPattern?.nameKey?'Nama produk sudah digunakan.':'SKU atau email telah digunakan.'});
 if(err.name==='ValidationError'||err.name==='CastError')return res.status(400).json({message:'Validasi data gagal.'});
 res.status(500).json({message:'Terjadi kesalahan pada server.'});
});
return app;
}
