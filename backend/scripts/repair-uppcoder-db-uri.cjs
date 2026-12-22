#!/usr/bin/env node
// Rebuild a rejected URI using verified Atlas targets; save only after a live connection.
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const crypto = require('node:crypto');
const backend = '/home/uppcoder/app/backend';
const uriPath = path.join(backend,'.env');
const ATLAS_SRV='salestra-cluster.swnmyyc.mongodb.net';
const ATLAS_STANDARD='ac-eyntqve-shard-00-00.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-01.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-02.swnmyyc.mongodb.net:27017';
const ATLAS_REPLICA='atlas-aoyanu-shard-0';
const knownOptions=new Set('ssl tls authsource authmechanism replicaset retrywrites retryreads w wtimeoutms journal appname maxpoolsize minpoolsize serverselectiontimeoutms connecttimeoutms sockettimeoutms directconnection loadbalanced readpreference readpreferencetags compressors dbname'.split(' '));
function safeKey(key){return knownOptions.has(key)?key:'other_option';}
function canonicalCandidates(original, dbName) {
  verifyTarget(original,dbName);
  const auth=original.match(/^mongodb(?:\+srv)?:\/\/(salestra_app:[^@]+)@/)[1];
  // Use the TLS-enabled Atlas connection strings verified against cluster metadata.
  // Preserve the exact encoded credentials; never expose them in output.
  return [
    {label:'Atlas SRV',uri:'mongodb+srv://'+auth+'@'+ATLAS_SRV+'/salestra_dev?retryWrites=true&w=majority&authSource=admin'},
    {label:'Atlas standard replica set',uri:'mongodb://'+auth+'@'+ATLAS_STANDARD+'/salestra_dev?ssl=true&authSource=admin&replicaSet='+ATLAS_REPLICA+'&retryWrites=true&w=majority'},
  ];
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
  const duplicate=String(e?.message||'').match(/URI option "([^"]+)" cannot appear more than once/i);
  return {...(duplicate?{duplicateParameter:safeKey(duplicate[1].toLowerCase())}:{}),name,code};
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
  let candidates;
  try{
    const client=new mongoose.mongo.MongoClient(original,options);
    await client.close();
    console.log('Original URI parses correctly; testing actual connection.');
    candidates=[{label:'Existing URI',uri:original}];
  }catch(e){
    if(e?.name!=='MongoInvalidArgumentError'||!String(e?.message||'').includes('cannot appear more than once in the connection string')){
      console.log('Original URI rejected for a different reason:',JSON.stringify(safeErr(e)));
      console.log('No configuration changed.');process.exitCode=1;return;
    }
    console.log('CONFIRMED: MongoDB rejects repeated URI parameters.',JSON.stringify(safeErr(e)));
    candidates=canonicalCandidates(original,dbName);
  }
  let candidate=null;
  for (const variant of candidates) {
    console.log('Testing',variant.label);
    verifyTarget(variant.uri,dbName);
    let stage='URI parsing';
    try{
      const client=new mongoose.mongo.MongoClient(variant.uri,options);
      await client.close();
      console.log('PASS URI parsing');
      stage='MongoDB connection/authentication';
      await mongoose.connect(variant.uri,options);
      console.log('PASS MongoDB connection/authentication');
      stage='replica set and salestra_dev ping';
      const h=await mongoose.connection.db.admin().command({hello:1});
      if(h.setName!==ATLAS_REPLICA||mongoose.connection.db.databaseName!==dbName)throw new Error('Unexpected cluster or database.');
      await mongoose.connection.db.command({ping:1});
      console.log('PASS replica set and salestra_dev ping');
      candidate=variant.uri;
      console.log('VERIFIED',variant.label);
    }catch(e){
      console.log('FAIL',stage,JSON.stringify(safeErr(e)));
    }finally{await mongoose.disconnect().catch(()=>{});}
    if(candidate)break;
  }
  if(!candidate){console.log('Neither candidate was verified. No configuration changed.');process.exitCode=1;return;}
  if(candidate===original){console.log('URI already valid; no configuration change needed.');return;}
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
  const auth='salestra_app:dummy%40pass';
  const original='mongodb://'+auth+'@'+ATLAS_STANDARD+'/salestra_dev?ssl=true&ssl=true';
  const variants=canonicalCandidates(original,'salestra_dev');
  assert.equal(variants.length,2);
  for(const v of variants){
    assert.equal(v.uri.match(/^mongodb(?:\+srv)?:\/\/([^@]+)@/)[1],auth);
    assert.match(v.uri,/\/salestra_dev\?/);
    const qp=new URLSearchParams(v.uri.split('?')[1]);
    assert.equal(new Set(qp.keys()).size,[...qp.keys()].length);
    assert.equal(qp.get('w'),'majority');
    assert.equal(qp.get('retryWrites'),'true');
    assert.equal(qp.get('authSource'),'admin');
    verifyTarget(v.uri,'salestra_dev');
  }
  assert.equal(new URLSearchParams(variants[1].uri.split('?')[1]).get('replicaSet'),ATLAS_REPLICA);
  assert.throws(()=>canonicalCandidates(original,'other_db'));
  assert.throws(()=>canonicalCandidates('mongodb://'+auth+'@other.example/salestra_dev','salestra_dev'));
  assert.equal(safeErr({name:'MongoInvalidArgumentError',message:'URI option "retryWrites" cannot appear more than once'}).duplicateParameter,'retrywrites');
  console.log('PASS canonical URI, credentials, cluster, database, unique query options, and safe diagnostic checks');
}else if(require.main===module){
 main().catch(e=>{console.log('Repair stopped:',JSON.stringify(safeErr(e)));process.exitCode=1;});
}
