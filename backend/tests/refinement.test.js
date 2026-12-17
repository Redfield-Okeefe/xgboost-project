import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productNameKey,duplicateProductName} from '../src/services/productIdentity.js';
import {demoCatalog90,makeDemo90History} from '../src/services/demo90.js';
test('canonical names handle case, Unicode and whitespace and omit self on edit',()=>{
 assert.equal(productNameKey('  ＫＯＰＩ   Susu '),'kopi susu');
 assert.equal(duplicateProductName([{_id:'a',name:'Kopi Susu'}],' KOPI  SUSU '),true);
 assert.equal(duplicateProductName([{_id:'a',name:'Kopi Susu'}],'Kopi Susu','a'),false);
});
test('90 history days reconcile with 900 tagged simulated invoices',()=>{
 const products=demoCatalog90.map((p,i)=>({...p,_id:String(i)}));
 const {daily,sales,from,to}=makeDemo90History(products,'2026-12-17','owner');
 assert.equal(daily.length,900);assert.equal(sales.length,900);
 assert.equal(to,'2026-12-16');assert.equal(from,'2026-09-18');
 const invoices=new Set(sales.map(s=>s.invoice));assert.equal(invoices.size,900);
 assert.equal(new Set(daily.map(d=>d.date)).size,90);
 daily.forEach((d,i)=>{assert.equal(d.quantity,sales[i].quantity);assert.equal(d.revenue,sales[i].total);assert.ok(d.isDemo&&sales[i].isDemo);assert.equal(d.owner,'owner');});
});

test('invoice aliases retain legacy references and match the full immutable ID',async()=>{
 const {invoiceNumber,newInvoice,publicSale,invoiceSearchClause}=await import('../src/services/invoice.js');
 const a=newInvoice(),b=newInvoice();
 assert.match(a.invoice,/^INV-[A-F0-9]{24}$/);
 assert.notEqual(a.invoice,b.invoice);
 const old={_id:a._id,invoice:'SIM90-20261216-010',isDemo:true,total:10000};
 const view=publicSale(old);
 assert.equal(view.invoice,invoiceNumber(a._id));
 assert.equal(view.legacyInvoice,old.invoice);
 assert.equal(old.invoice,'SIM90-20261216-010');
 assert.equal(view.isDemo,true);
 assert.equal(String(invoiceSearchClause(view.invoice,view.invoice)._id),String(a._id));
 assert.ok(invoiceSearchClause('INV-','INV-').$expr);
 assert.equal(invoiceSearchClause('Nasi Goreng','Nasi Goreng'),null);
});

test('extended simulation is contiguous and explicit zero days have no invoices',()=>{
 const products=demoCatalog90.map((p,i)=>({...p,_id:String(i)}));
 const {daily,sales,from,to}=makeDemo90History(products,'2026-12-17','owner',365);
 assert.equal(daily.length,3650);
 assert.equal(from,'2025-12-17');assert.equal(to,'2026-12-16');
 assert.ok(daily.some(d=>d.quantity===0));
 const totals=new Map(sales.map(s=>[s.product+':'+s.soldAt.toISOString().slice(0,10),s.quantity]));
 for(const d of daily)assert.equal(totals.get(d.product+':'+d.date)||0,d.quantity);
});
