import {z} from 'zod';
const date=z.string().refine(v=>v===''||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v),'Tanggal tidak valid.');
export const reportSchema=z.object({q:z.string().trim().max(100,'Pencarian maksimal 100 karakter.'),from:date,to:date,source:z.enum(['all','actual','demo'])}).refine(v=>!v.from||!v.to||v.from<=v.to,{message:'Tanggal akhir tidak boleh sebelum tanggal awal.',path:['to']});
