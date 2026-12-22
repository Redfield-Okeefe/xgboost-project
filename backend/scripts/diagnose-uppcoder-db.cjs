#!/usr/bin/env node
// Read-only diagnosis. Credentials and raw error messages are never printed.
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const backend = '/home/uppcoder/app/backend';
const req = createRequire(path.join(backend, 'package.json'));
const dotenv = req('dotenv');
const mongoose = req('mongoose');
const file = dotenv.parse(fs.readFileSync(path.join(backend, '.env')));
const inherited = Object.hasOwn(process.env, 'MONGO_URI');
const effective = inherited ? process.env.MONGO_URI : file.MONGO_URI;
const db = (process.env.MONGO_DB_NAME ?? file.MONGO_DB_NAME ?? '').trim();
const options = {serverSelectionTimeoutMS:10000,maxPoolSize:10,...(db?{dbName:db}:{})};
console.log('=== Salestra MongoDB read-only diagnostic ===');
console.log('Node:',process.version,'Mongoose:',mongoose.version);
console.log('File MONGO_URI:',file.MONGO_URI?'set':'missing');
console.log('Inherited MONGO_URI:',inherited?(effective===file.MONGO_URI?'same as file':'DIFFERENT from file'):'not set');
console.log('Effective DB:',db==='salestra_dev'?'salestra_dev':'NOT salestra_dev');
function report(stage,e) {
  // Only fixed labels and package source locations; never print arbitrary error text.
  const patterns=[
    [/invalid (scheme|connection string|uri)|connection string must/i,'URI scheme/format'],
    [/invalid percent|uri malformed|unescaped|escape.*character|percent.?encod/i,'URI character encoding'],
    [/password|authentication failed|bad auth|auth mechanism/i,'authentication/credential format'],
    [/invalid.*(database|db.?name)|(database|db.?name).*invalid/i,'invalid database name'],
    [/unsupported option|option .*not supported|unrecognized option/i,'unsupported connection option'],
    [/cannot.*specif|must not.*specif|only one.*specif|mutually exclusive|multiple.*option/i,'conflicting connection options'],
    [/invalid argument|invalid value|must be (a |an |greater|less|positive|non-negative)/i,'invalid option/argument'],
    [/option .*required/i,'missing required option'],
    [/not authorized|unauthorized/i,'database permissions'],
    [/getaddrinfo|querySrv|ENOTFOUND|EAI_AGAIN/i,'DNS resolution'],
    [/server selection|timed out|timeout/i,'server selection/network timeout'],
    [/certificate|TLS|SSL/i,'TLS/certificate'],
    [/replica.?set/i,'replica set'],
  ];
  const errorName = /^[A-Za-z0-9_]{1,64}$/.test(e?.name||'')?e.name:'unknown';
  const safeCode = /^[A-Za-z0-9_-]{1,32}$/.test(String(e?.code??''))?String(e.code):'unknown';
  const hints = patterns.filter(([rx])=>rx.test(String(e?.message||''))).map(([,label])=>label);
  const frames = String(e?.stack||'').split('\n').slice(1).flatMap(line => {
    const m=line.match(/node_modules\/((?:mongodb|mongoose|mongodb-connection-string-url)\/[A-Za-z0-9._/\-]+:\d+:\d+)/);
    return m?[m[1]]:[];
  }).slice(0,7);
  console.log('FAIL', stage, JSON.stringify({name:errorName,code:safeCode,hints,frames}));
}
async function probe(label,uri){
  if(!uri){console.log(label,'SKIPPED: URI empty');return false;}
  console.log('\n---',label,'---');
  console.log('URI scheme:',uri.startsWith('mongodb+srv://')?'mongodb+srv':uri.startsWith('mongodb://')?'mongodb':'invalid');
  const at=uri.lastIndexOf('@');
  const hosts=at<0?'':uri.slice(at+1).split(/[/?]/)[0];
  const validHosts=[
    'salestra-cluster.swnmyyc.mongodb.net',
    'ac-eyntqve-shard-00-00.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-01.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-02.swnmyyc.mongodb.net:27017'
  ];
  if(!validHosts.includes(hosts)||!/^mongodb(?:\+srv)?:\/\/salestra_app:[^@]+@/.test(uri)||db!=='salestra_dev'){
    console.log('FAIL configuration: expected Salestra cluster, salestra_app and salestra_dev; no connection attempted.');return false;
  }
  let stage='parse URI/options';
  try {
    const client=new mongoose.mongo.MongoClient(uri,options);
    await client.close();
    console.log('PASS',stage);
    stage='mongoose.connect';
    await mongoose.connect(uri,options);
    console.log('PASS',stage);
    stage='hello / replica set';
    const hello=await mongoose.connection.db.admin().command({hello:1});
    if(!hello.setName&&hello.msg!=='isdbgrid'){console.log('FAIL replica set check');return false;}
    console.log('PASS',stage);
    stage='database ping';
    await mongoose.connection.db.command({ping:1});
    console.log('PASS',stage);
    console.log(label,'CONNECTED; no transaction or document changed.');
    return true;
  } catch(e){report(stage,e);return false;}
  finally{await mongoose.disconnect().catch(()=>{});}
}
(async()=>{
  const result=await probe('EFFECTIVE',effective);
  if(inherited&&effective!==file.MONGO_URI) await probe('FILE',file.MONGO_URI);
  console.log('\nDiagnostic complete. No configuration changes made.');
  process.exitCode=result?0:1;
})().catch(e=>{report('diagnostic',e);process.exitCode=1;});
