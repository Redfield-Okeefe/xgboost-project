#!/usr/bin/env node
// Repair only duplicate identical URI parameters, after proving a live connection.
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const crypto = require('node:crypto');
const backend = '/home/uppcoder/app/backend';
const uriPath = path.join(backend,'.env');
const knownOptions = new Set('ssl tls authsource authmechanism replicaset retrywrites retryreads w wtimeoutms journal appname maxpoolsize minpoolsize serverselectiontimeoutms connecttimeoutms sockettimeoutms directconnection loadbalanced readpreference readpreferencetags compressors'.split(' '));
function safeKey(key){return knownOptions.has(key)?key:'other_option';}
function deduplicate(uri) {
  const at=uri.lastIndexOf('@');
  const q=uri.indexOf('?',at+1);
  if(q<0)return {uri,removed:[],conflicts:[]};
  const prefix=uri.slice(0,q+1);
  const query=uri.slice(q+1);
  const seen=new Map(), kept=[], removed=[], conflicts=[];
  for(const part of query.split('&')){
    if(!part){kept.push(part);continue;}
    const pairs=[...new URLSearchParams(part)];
    if(pairs.length!==1)throw new Error('Unsupported URI query format.');
    const [key,value]=pairs[0];
    const k=key.toLowerCase();
    if(k==='readpreferencetags'){kept.push(part);continue;}
    if(!seen.has(k)){seen.set(k,value);kept.push(part);continue;}
    if(seen.get(k)===value)removed.push(safeKey(k));
    else {conflicts.push(safeKey(k));kept.push(part);}
  }
  return {uri:prefix+kept.join('&'),removed,conflicts};
}
function verifyTarget(uri,dbName){
  const hosts=uri.slice(uri.lastIndexOf('@')+1).split(/[/?]/)[0];
  const clusterHosts=[
    'salestra-cluster.swnmyyc.mongodb.net',
    'ac-eyntqve-shard-00-00.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-01.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-02.swnmyyc.mongodb.net:27017'
  ];
  if(dbName!=='salestra_dev'||!clusterHosts.includes(hosts)||!/^mongodb(?:\+srv)?:\/\/salestra_app:[^@]+@/.test(uri)||/[\s#<>]/.test(uri))throw new Error('Not the verified Salestra target.');
}
function safeErr(e){
  const name=/^[A-Za-z0-9_]{1,64}$/.test(e?.name||'')?e.name:'unknown';
  const code=/^[A-Za-z0-9_-]{1,32}$/.test(String(e?.code??''))?String(e.code):'unknown';
  return {name,code};
}
async function main(){
  const req=createRequire(path.join(backend,'package.json'));
  const dotenv=req('dotenv');
  const mongoose=req('mongoose');
  const before=fs.readFileSync(uriPath,'utf8');
  const file=dotenv.parse(before);
  const original=file.MONGO_URI;
  const dbName=file.MONGO_DB_NAME;
  if(!original)throw new Error('MONGO_URI missing.');
  if(process.env.MONGO_URI!==undefined&&process.env.MONGO_URI!==original)throw new Error('Inherited MONGO_URI differs; retained unchanged.');
  if(process.env.MONGO_DB_NAME!==undefined&&process.env.MONGO_DB_NAME!==dbName)throw new Error('Inherited MONGO_DB_NAME differs; retained unchanged.');
  verifyTarget(original,dbName);
  const options={dbName,serverSelectionTimeoutMS:10000,maxPoolSize:10};
  const result=deduplicate(original);
  let candidate=original;
  let parsedOriginal=false;
  try{
    const client=new mongoose.mongo.MongoClient(original,options);
    await client.close();
    parsedOriginal=true;
    console.log('Original URI now parses correctly.');
  }catch(e){
    if(e?.name!=='MongoInvalidArgumentError'||!String(e?.message||'').includes('cannot appear more than once in the connection string')){
      console.log('Original URI rejected for a different reason:',JSON.stringify(safeErr(e)));
      console.log('No configuration changed.');process.exitCode=1;return;
    }
    console.log('CONFIRMED: MongoDB rejects repeated URI parameters.');
    if(result.conflicts.length){console.log('Conflicting parameter values:',[...new Set(result.conflicts)].join(', '));console.log('No configuration changed.');process.exitCode=1;return;}
    if(!result.removed.length){console.log('No safe identical duplicate found. No configuration changed.');process.exitCode=1;return;}
    console.log('Identical duplicate parameters:',[...new Set(result.removed)].join(', '));
    candidate=result.uri;
  }
  verifyTarget(candidate,dbName);
  try{
    const client=new mongoose.mongo.MongoClient(candidate,options);
    await client.close();
    await mongoose.connect(candidate,options);
    console.log('PASS MongoDB connection/authentication');
    const h=await mongoose.connection.db.admin().command({hello:1});
    if(!h.setName&&h.msg!=='isdbgrid')throw new Error('Replica set required.');
    await mongoose.connection.db.command({ping:1});
    console.log('PASS replica set and salestra_dev ping');
  }catch(e){
    console.log('Candidate connection failed:',JSON.stringify(safeErr(e)));
    console.log('No configuration changed.');process.exitCode=1;return;
  }finally{await mongoose.disconnect().catch(()=>{});}
  if(parsedOriginal){console.log('URI already valid; no configuration change needed.');return;}
  // File was created by setup-uppcoder.sh as a simple, single-line assignment.
  const matches=before.match(/^MONGO_URI=.*$/gm)||[];
  if(matches.length!==1||dotenv.parse(matches[0]).MONGO_URI!==original)throw new Error('Unexpected .env structure; no changes made.');
  const after=before.replace(/^MONGO_URI=.*$/m,()=> 'MONGO_URI='+candidate);
  const parsed=dotenv.parse(after);
  if(parsed.MONGO_URI!==candidate||Object.keys(file).some(k=>k!=='MONGO_URI'&&parsed[k]!==file[k]))throw new Error('Configuration preservation check failed.');
  if(fs.readFileSync(uriPath,'utf8')!==before)throw new Error('Configuration changed during test; aborting.');
  const backupDir='/home/uppcoder/.salestra-config-backups';
  fs.mkdirSync(backupDir,{recursive:true,mode:0o700});fs.chmodSync(backupDir,0o700);
  const tag=Date.now()+'-'+crypto.randomBytes(5).toString('hex');
  const backup=path.join(backupDir,'backend-env-'+tag);
  fs.writeFileSync(backup,before,{flag:'wx',mode:0o600});
  const tmp=path.join(backend,'.env.repair-'+tag);
  try{fs.writeFileSync(tmp,after,{flag:'wx',mode:0o600});fs.renameSync(tmp,uriPath);}finally{try{fs.unlinkSync(tmp);}catch{}}
  console.log('SUCCESS: repaired cloud MONGO_URI; all other settings preserved.');
  console.log('Private backup created outside repository.');
  console.log('No database records changed.');
}
if(process.argv.includes('--self-test')){
  const assert=require('node:assert/strict');
  const base='mongodb://salestra_app:dummy%40pass@dummy.example/salestra_dev?';
  assert.deepEqual(deduplicate(base+'ssl=true&w=majority&ssl=true'),{uri:base+'ssl=true&w=majority',removed:['ssl'],conflicts:[]});
  assert.equal(deduplicate(base+'w=majority&w=1').conflicts[0],'w');
  assert.equal(deduplicate(base+'retryWrites=true&retryWrites=true').uri,base+'retryWrites=true');
  assert.equal(deduplicate(base+'readPreferenceTags=a:x&readPreferenceTags=b:y').removed.length,0);
  assert.equal(deduplicate(base+'%77=majority&w=majority').removed[0],'w');
  assert.equal(deduplicate(base+'appName=Test%20app').uri,base+'appName=Test%20app');
  console.log('PASS six duplicate-option tests');
}else if(require.main===module){
 main().catch(e=>{console.log('Repair stopped:',JSON.stringify(safeErr(e)));process.exitCode=1;});
}
