import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHistoryCsv,previewFingerprint} from '../src/services/historyCsv.js';
const today='2026-12-16',header='date,sku,quantity,revenue\n';
test('CSV supports BOM, CRLF, semicolon, quotes, zero sales and normalized SKU',()=>{
 const r=parseHistoryCsv('\uFEFFdate;sku;quantity;revenue\r\n2026-12-01;" kopi;""a"" ";0;0\r\n',today);
 assert.equal(r.errors.length,0);assert.equal(r.rows[0].sku,'KOPI;"A"');assert.equal(r.rows[0].quantity,0);
});
test('CSV rejects duplicate days, future, invalid dates, fractional and invalid revenue',()=>{
 const r=parseHistoryCsv(header+['2026-12-01,A,1,2','2026-12-01,a,2,3','2026-02-30,B,1,0','2026-12-16,A,1,0','2026-12-03,A,1.5,3','2026-12-04,A,0,2','2026-12-05,A,-1,2','2026-12-06,A,1,1e3'].join('\n'),today);
 assert.equal(r.rows.length,1);assert.equal(r.errors.length,7);
});
test('CSV rejects wrong headers, malformed quotes, empty and oversized input',()=>{
 for(const x of ['wrong,sku,quantity,revenue\n2026-12-01,A,1,2',header,header+'2026-12-01,"A,1,2',header+'x'.repeat(102400)])assert.throws(()=>parseHistoryCsv(x,today),{statusCode:400});
});
test('fingerprint detects changes in import classification',()=>{
 const r={line:2,productId:'a',status:'new'};
 assert.notEqual(previewFingerprint('csv',[r],[]),previewFingerprint('csv',[{...r,status:'duplicate'}],[]));
});
