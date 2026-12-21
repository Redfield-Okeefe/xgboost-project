import React from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {int} from '../lib/api';
import {SelectField} from './FormControls';

const pageSizes=Array.from({length:10},(_,i)=>({value:String((i+1)*10),label:String((i+1)*10)}));

// Keep first/last and the current neighbourhood visible, even for thousands of pages.
function pageNumbers(page,pages){
 if(pages<=5)return Array.from({length:pages},(_,i)=>i+1);
 if(page<=3)return [1,2,3,4,'end',pages];
 if(page>=pages-2)return [1,'start',pages-3,pages-2,pages-1,pages];
 return [1,'start',page-1,page,page+1,'end',pages];
}

export function ReportPagination({data,page,size,loading,onPage,onSize}){
 const current=data.page??page,limit=data.size??size,pages=data.pages,count=data.summary.count;
 const first=data.items.length?(current-1)*limit+1:0;
 const last=data.items.length?(current-1)*limit+data.items.length:0;
 return <div className="table-footer report-pagination">
  <div className="report-pagination-info">
   <div role="status" aria-live="polite"><span>{loading?'Memuat halaman…':`Menampilkan ${int(first)}–${int(last)} dari ${int(count)} transaksi`}</span></div>
   <div className="report-page-size"><span>Baris per halaman</span><SelectField label="Baris per halaman" value={size} onChange={v=>onSize(Number(v))} options={pageSizes} disabled={loading}/></div>
  </div>
  <nav className="report-page-nav" aria-label="Navigasi halaman transaksi" aria-busy={loading}>
   <button type="button" className="report-page-arrow" aria-label="Sebelumnya" title="Halaman sebelumnya" disabled={loading||current<=1} onClick={()=>onPage(current-1)}><ChevronLeft size={19}/></button>
   <div className="report-page-numbers">{pageNumbers(current,pages).map(n=>typeof n==='number'?<button key={n} type="button" aria-label={'Halaman '+n} aria-current={n===current?'page':undefined} disabled={loading} onClick={()=>onPage(n)}>{int(n)}</button>:<span key={n} aria-hidden="true">…</span>)}</div>
   <button type="button" className="report-page-arrow" aria-label="Berikutnya" title="Halaman berikutnya" disabled={loading||current>=pages} onClick={()=>onPage(current+1)}><ChevronRight size={19}/></button>
  </nav>
 </div>;
}
