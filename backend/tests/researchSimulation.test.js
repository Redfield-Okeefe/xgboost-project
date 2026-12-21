import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulationCatalog,simulationInput} from '../src/services/researchSimulation.js';
test('research catalog and inputs are complete, isolated and consistent',()=>{
 const c=simulationCatalog();assert.equal(c.products.length,18);assert.equal(c.days,364);
 assert.equal(new Set(c.products.map(p=>p.sku)).size,18);
 for(const p of c.products){
  assert.equal(p.quantity,undefined);
  for(const horizon of [7,14,30]){
   const input=simulationInput(p.sku,horizon);
   assert.equal(input.rows.length,364);assert.equal(input.rows[0].date,c.from);assert.equal(input.rows.at(-1).date,c.to);
   assert.ok(input.rows.every((r,i)=>Number.isInteger(r.quantity)&&r.quantity>=0&&(!i||Date.parse(r.date)-Date.parse(input.rows[i-1].date)===86400000)));
   assert.equal(input.horizon,horizon);
  }
 }
 assert.equal(simulationInput('not-a-product',7),null);
 for(const h of [0,1,31,'7',null,NaN])assert.equal(simulationInput(c.products[0].sku,h),null);
 const rows=simulationInput(c.products[0].sku,7).rows;rows[0].quantity=999999;
 assert.notEqual(simulationInput(c.products[0].sku,7).rows[0].quantity,999999);
});
