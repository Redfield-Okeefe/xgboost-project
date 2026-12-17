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
