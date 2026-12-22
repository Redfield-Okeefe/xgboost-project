#!/usr/bin/env node
// Verify local CORS; if needed, make the protected cloud .env authoritative for FRONTEND_URL only.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const app='/home/uppcoder/app',backend=path.join(app,'backend');
const origin='https://xgboost-project.bnr-futsal.workers.dev';
const originalStartup='#!/usr/bin/env bash\nset -e\ncd /home/uppcoder/app/backend\nexec npm start\n';
const repairedStartup=originalStartup.replace('exec npm start','unset FRONTEND_URL\nexec npm start');
function chooseStartup(text,allowed){
 if(allowed)return {changed:false,text};
 if(text===repairedStartup)return {changed:false,text,blocked:true};
 if(text!==originalStartup)throw new Error('Unexpected startup script. No changes made.');
 return {changed:true,text:repairedStartup};
}
async function main(){
 const req=createRequire(path.join(backend,'package.json'));
 const env=req('dotenv').parse(fs.readFileSync(path.join(backend,'.env')));
 const allow=(env.FRONTEND_URL||'').split(',').map(x=>x.trim());
 if(env.NODE_ENV!=='production'||env.MONGO_DB_NAME!=='salestra_dev'||!allow.includes(origin))throw Error('Cloud .env does not contain the expected frontend origin.');
 // Only inspect headers, never read database records.
 const res=await fetch('http://127.0.0.1:8000/api/health',{headers:{Origin:origin},signal:AbortSignal.timeout(15000)});
 const healthy=await res.json();
 if(!res.ok||healthy.ok!==true||healthy.database!=='connected'||healthy.python!=='ready')throw Error('Local backend health is not verified.');
 const correct=res.headers.get('access-control-allow-origin')===origin;
 console.log('Cloud .env contains the exact frontend origin.');
 console.log('Local API CORS:',correct?'ALLOWED':'NOT ALLOWED');
 if(correct){console.log('No startup change necessary.');return;}
 const start=path.join(app,'startup-app.sh');
 const before=fs.readFileSync(start,'utf8');
 const plan=chooseStartup(before,correct);
 if(plan.blocked){console.log('Startup is already configured to load the origin from .env; do not keep restarting.');process.exitCode=1;return;}
 const backupDir='/home/uppcoder/.salestra-config-backups';
 fs.mkdirSync(backupDir,{recursive:true,mode:0o700});fs.chmodSync(backupDir,0o700);
 const tag=Date.now()+'-'+crypto.randomBytes(5).toString('hex');
 fs.writeFileSync(path.join(backupDir,'startup-pre-cors-'+tag),before,{mode:0o600,flag:'wx'});
 if(fs.readFileSync(start,'utf8')!==before)throw Error('Startup changed concurrently.');
 const tmp=path.join(app,'.salestra-startup-cors-'+tag);
 try{fs.writeFileSync(tmp,plan.text,{mode:0o700,flag:'wx'});fs.renameSync(tmp,start);}finally{try{fs.unlinkSync(tmp);}catch{}}
 console.log('Startup updated: inherited FRONTEND_URL cleared, dotenv will load the existing cloud value.');
 console.log('Other environment settings and database remain unchanged.');
 console.log('Restart framework from the interactive terminal and verify CORS.');
}
if(process.argv.includes('--self-test')){
 const assert=require('node:assert/strict');
 assert.equal(chooseStartup(originalStartup,true).changed,false);
 assert.equal(chooseStartup(originalStartup,false).text,repairedStartup);
 assert.equal(chooseStartup(repairedStartup,false).blocked,true);
 assert.throws(()=>chooseStartup('custom startup',false));
 console.log('PASS exact startup preservation, conditional correction, idempotency, unknown script protection');
}else main().catch(e=>{console.error('CORS runtime check stopped:',e.message==='Unexpected startup script. No changes made.'?e.message:'Check exact origin, backend health, and startup file. No secrets printed.');process.exitCode=1;});
