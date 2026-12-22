#!/usr/bin/env node
// Allow the verified Salestra frontend origin; retain all existing origins and settings.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const backend='/home/uppcoder/app/backend';
const origin='https://xgboost-project.bnr-futsal.workers.dev';
function addOrigin(current){
  const existing=current.split(',').map(x=>x.trim()).filter(Boolean);
  return [...new Set([...existing,origin])].join(',');
}
if(process.argv.includes('--self-test')){
  const assert=require('node:assert/strict');
  assert.equal(addOrigin('http://localhost:5173'),'http://localhost:5173,'+origin);
  assert.equal(addOrigin(addOrigin('http://localhost:5173')),addOrigin('http://localhost:5173'));
  assert.equal(addOrigin('http://localhost:5173, http://127.0.0.1:5173'),'http://localhost:5173,http://127.0.0.1:5173,'+origin);
  console.log('PASS origin append, idempotency, local origin preservation');
  process.exit(0);
}
try{
 const dotenv=createRequire(path.join(backend,'package.json'))('dotenv');
 const envPath=path.join(backend,'.env');
 const before=fs.readFileSync(envPath,'utf8');
 const parsed=dotenv.parse(before);
 if(parsed.NODE_ENV!=='production'||parsed.MONGO_DB_NAME!=='salestra_dev'||!parsed.FRONTEND_URL)throw Error('Unexpected cloud configuration; aborting.');
 const lines=before.match(/^FRONTEND_URL=.*$/gm)||[];
 if(lines.length!==1||dotenv.parse(lines[0]).FRONTEND_URL!==parsed.FRONTEND_URL)throw Error('Unexpected FRONTEND_URL assignment; aborting.');
 const wanted=addOrigin(parsed.FRONTEND_URL);
 if(wanted===parsed.FRONTEND_URL){console.log('Cloudflare origin already configured.');process.exit(0);}
 const after=before.replace(/^FRONTEND_URL=.*$/m,()=> 'FRONTEND_URL='+wanted);
 const next=dotenv.parse(after);
 if(next.FRONTEND_URL!==wanted||Object.keys(parsed).some(k=>k!=='FRONTEND_URL'&&next[k]!==parsed[k]))throw Error('Unexpected configuration change; aborting.');
 if(fs.readFileSync(envPath,'utf8')!==before)throw Error('Configuration changed concurrently; aborting.');
 const tag=Date.now()+'-'+crypto.randomBytes(5).toString('hex');
 const backupDir='/home/uppcoder/.salestra-config-backups';
 fs.mkdirSync(backupDir,{recursive:true,mode:0o700});fs.chmodSync(backupDir,0o700);
 fs.writeFileSync(path.join(backupDir,'backend-env-pre-cors-'+tag),before,{mode:0o600,flag:'wx'});
 const tmp=path.join(backend,'.env.cors-'+tag);
 try{fs.writeFileSync(tmp,after,{mode:0o600,flag:'wx'});fs.renameSync(tmp,envPath);}finally{try{fs.unlinkSync(tmp);}catch{}}
 console.log('Cloudflare origin added. Existing origins, database URI, and other settings preserved.');
 console.log('Private backup created outside the repository.');
}catch(e){console.error('CORS setup stopped; check cloud configuration without printing credentials.');process.exitCode=1;}
