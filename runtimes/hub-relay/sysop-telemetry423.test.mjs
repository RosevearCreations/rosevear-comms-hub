import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {generateKeyPairSync,verify} from 'node:crypto';import {startSysopTelemetryServer,SYSOP_TELEMETRY_PATH} from './sysop-telemetry423.mjs';
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const get=(port,token,challenge)=>new Promise((resolve,reject)=>{const r=http.get({host:'127.0.0.1',port,path:SYSOP_TELEMETRY_PATH,headers:{...(token?{'x-rosevear-telemetry-token':token}:{}),...(challenge?{'x-rosevear-telemetry-challenge':challenge}:{})}},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(s)}));});r.on('error',reject);});
test('Build423 Comms loopback telemetry signs aggregate only',async()=>{const {privateKey,publicKey}=generateKeyPairSync('ed25519');const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'synthetic-token',ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),ROSEVEAR_SYSOP_TELEMETRY_SOURCE_COMMIT:'a'.repeat(40)};const server=await startSysopTelemetryServer({env,now:()=>1800000000000},{port:0}).catch(()=>null);assert.equal(server,null,'port=0 intentionally rejected');const actual=await new Promise((resolve,reject)=>{const s=http.createServer((req,res)=>createTestHandler(req,res));function createTestHandler(req,res){import('./sysop-telemetry423.mjs').then(({createSysopTelemetryHandler})=>createSysopTelemetryHandler({env,now:()=>1800000000000})(req,res));}s.listen(0,'127.0.0.1',()=>resolve(s));s.on('error',reject);});const port=actual.address().port;try{const denied=await get(port);assert.equal(denied.status,401);const challenge='b'.repeat(64);assert.equal((await get(port,'synthetic-token')).status,400);assert.equal((await get(port,'synthetic-token','invalid')).status,400);assert.equal((await get(port,'wrong-token',challenge)).status,401);const ok=await get(port,'synthetic-token',challenge);assert.equal(ok.status,200);assert.equal(ok.body.payload.protocolVersion,'1.2');assert.equal(ok.body.payload.challenge,challenge);const next=await get(port,'synthetic-token','c'.repeat(64));assert.equal(next.status,200);assert.equal(next.body.payload.challenge,'c'.repeat(64));assert.notEqual(next.body.payload.nonce,ok.body.payload.nonce);assert.equal(verify(null,Buffer.from(canonical({...ok.body.payload,challenge:'c'.repeat(64)})),publicKey,Buffer.from(ok.body.signature,'hex')),false);assert.equal(ok.body.payload.appId,'rosevear-comms-hub');assert.equal(ok.body.payload.tenantId,null);assert.equal(ok.body.payload.authorizesAction,false);assert.equal(ok.body.payload.sysop.bootTimeMs,null);assert.ok(verify(null,Buffer.from(canonical(ok.body.payload)),publicKey,Buffer.from(ok.body.signature,'hex')));}finally{await new Promise(r=>actual.close(r));}});

import {createSysopTelemetryHandler} from './sysop-telemetry423.mjs';
import {EventEmitter} from 'node:events';

function measured(procedures){
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'synthetic-secret',
  ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),
  ROSEVEAR_SYSOP_TELEMETRY_SOURCE_COMMIT:'a'.repeat(40)};
 let elapsed=0;
 const handle=createSysopTelemetryHandler({env,procedures,monotonic:()=>elapsed,now:()=>1800000000000+elapsed});
 function request(challenge,duration=1,token='synthetic-secret'){
  const res=new EventEmitter();
  res.writeHead=status=>{res.statusCode=status};
  res.end=data=>{res.body=JSON.parse(data);elapsed+=duration;res.emit('finish')};
  const pending=handle({method:'GET',url:SYSOP_TELEMETRY_PATH,socket:{remoteAddress:'127.0.0.1'},
   headers:{'x-rosevear-telemetry-token':token,'x-rosevear-telemetry-challenge':challenge}},res);
  const result=()=>({status:res.statusCode,...res.body});
  return procedures?pending.then(result):result();
 }
 return {env,request,publicKey,advance:ms=>{elapsed+=ms}};
}
test('967 signed loopback metrics use complete rolling windows and exclude the current response',()=>{
 const f=measured(),a='a'.repeat(64);
 assert.equal(f.request(a,0).payload.metrics.requests,null);
 f.advance(100);
 for(let i=0;i<18;i++)assert.equal(f.request(a,i+1,'wrong').status,401);
 const pem=f.env.ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM;
 f.env.ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM='invalid';
 assert.equal(f.request('c'.repeat(64),19).status,503);
 f.env.ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM=pem;
 assert.equal(f.request(a,1000).status,409);
 f.advance(58710);
 const r=f.request('d'.repeat(64));
 assert.deepEqual(r.payload.metrics,{requests:20,serverErrors:1,latencyP95Ms:19,
  jobsCompleted:null,jobsFailed:null,queueDepth:null,activeSessions:null});
 assert.ok(verify(null,Buffer.from(canonical(r.payload)),f.publicKey,Buffer.from(r.signature,'hex')));
 assert.ok(!JSON.stringify(r).includes('synthetic-secret'));
 f.advance(60000);
 const empty=f.request(a).payload.metrics;
 assert.equal(empty.requests,0);
 assert.equal(empty.serverErrors,0);
 assert.equal(empty.latencyP95Ms,null);
});
test('967 denied callers cannot consume challenges and overflow never becomes a partial count',()=>{
 const f=measured(),a='a'.repeat(64);
 f.advance(1000);
 for(let i=0;i<4097;i++)assert.equal(f.request(a,0,'wrong').status,401);
 f.advance(59000);
 const r=f.request(a);
 assert.equal(r.status,200);
 assert.equal(r.payload.metrics.requests,null);
 f.advance(1000);
 assert.equal(f.request('b'.repeat(64)).payload.metrics.requests,1);
});

import {DatabaseSync} from 'node:sqlite';
const id='11111111-1111-1111-1111-111111111111',end=1800000000000;
const iso=delta=>new Date(end+delta).toISOString();
function procedureFixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`ATTACH ':memory:' AS public;
 CREATE TABLE public.master_procedure_schedules(shell_id,verified_workload_id,enabled);
 CREATE TABLE public.master_workload_identities(workload_id,state,attestation_sha256,independently_verified_at,expires_at);
 CREATE TABLE public.master_procedure_breakers(shell_id PRIMARY KEY,state,opened_at);
 CREATE TABLE public.master_procedure_jobs(shell_id,state,updated_at);`);
 const workload={id,state:'VERIFIED',subjectAttested:true,attestationSha256:'a'.repeat(64),expiresAtMs:end+10000};
 db.prepare('INSERT INTO public.master_workload_identities VALUES(?,?,?,?,?)')
  .run(id,'VERIFIED',workload.attestationSha256,iso(-1000),iso(10000));
 for(const s of ['yw','icamp','devilndove'])
  db.prepare('INSERT INTO public.master_procedure_schedules VALUES(?,?,1)').run(s,id);
 let calls=0;
 const transaction=fn=>fn({query:(sql,params)=>{
  calls++;
  const stmt=db.prepare(sql);
  return {rows:stmt.all(Object.fromEntries(params.map((v,i)=>['$'+(i+1),v])))};
 }});
 return {db,options:{transaction,workload,shells:['yw','icamp']},calls:()=>calls};
}
test('967 signed procedure counts isolate workload, window edges, backlog and dead letters',async t=>{
 const {db,options,calls}=procedureFixture(t);
 const insert=db.prepare('INSERT INTO public.master_procedure_jobs VALUES(?,?,?)');
 for(const [shell,state,delta] of [['yw','QUEUED',-90000],['icamp','RETRY',-50],['yw','CLAIMED',-10],
  ['yw','HOLD',-1],['yw','COMPLETED',-60000],['icamp','COMPLETED',0],['yw','DEAD_LETTER',-59999],
  ['icamp','DEAD_LETTER',1],['devilndove','QUEUED',-1],['devilndove','COMPLETED',-1]])
   insert.run(shell,state,iso(delta));
 const f=measured(options),c='c'.repeat(64);
 assert.equal((await f.request(c,0,'bad')).status,401);
 assert.equal(calls(),0);
 const result=await f.request(c);
 assert.equal(result.status,200);
 assert.deepEqual(result.payload.metrics,{requests:null,serverErrors:null,latencyP95Ms:null,
  jobsCompleted:1,jobsFailed:1,queueDepth:2,activeSessions:null});
 assert.ok(verify(null,Buffer.from(canonical(result.payload)),f.publicKey,Buffer.from(result.signature,'hex')));
 for(const secret of [id,'icamp','devilndove','DEAD_LETTER'])assert.ok(!JSON.stringify(result).includes(secret));
 assert.equal((await f.request(c)).status,409);
 assert.equal(calls(),1);
});
test('967 missing scope, revoked workload, source error and expired reads never report false zeros',async t=>{
 const {db,options}=procedureFixture(t);
 const read=async config=>(await measured(config).request('a'.repeat(64))).payload.metrics;
 assert.equal((await read(options)).queueDepth,0);
 for(const patch of [{shells:['unknown']},{workload:{...options.workload,attestationSha256:'f'.repeat(64)}},
  {transaction:()=>{throw Error('private outage')}}])assert.equal((await read({...options,...patch})).jobsCompleted,null);
 const f=measured({...options,transaction:async fn=>{const value=await options.transaction(fn);f.advance(1600);return value}});
 assert.equal((await f.request('b'.repeat(64))).payload.metrics.jobsFailed,null);
 db.exec("UPDATE public.master_procedure_schedules SET enabled=0 WHERE shell_id='yw'");
 assert.equal((await read(options)).queueDepth,null);
 db.exec("UPDATE public.master_procedure_schedules SET enabled=1; UPDATE public.master_workload_identities SET state='REVOKED'");
 assert.equal((await read(options)).jobsCompleted,null);
});

import {execFileSync} from 'node:child_process';
import {procedureReader} from './procedure-telemetry967.mjs';
if(process.env.QL967_TEST_CONTAINER)test('967 PostgreSQL 17 validates the production query with typed workload and timestamps',async t=>{
 const {options}=procedureFixture(t);
 let sql;
 const capture=procedureReader({...options,transaction:fn=>fn({query:q=>{sql=q;return {rows:[]}}})});
 await capture(()=>end);
 assert.match(sql,/^SELECT/);
 const input=`BEGIN;
 CREATE TABLE public.master_workload_identities(workload_id uuid,state text,attestation_sha256 char(64),
   independently_verified_at timestamptz,expires_at timestamptz);
 CREATE TABLE public.master_procedure_schedules(shell_id text,verified_workload_id uuid,enabled boolean);
 CREATE TABLE public.master_procedure_breakers(shell_id text PRIMARY KEY,state text,opened_at timestamptz);
 CREATE TABLE public.master_procedure_jobs(shell_id text,state text,updated_at timestamptz);
 INSERT INTO public.master_workload_identities VALUES ('${id}','VERIFIED',repeat('a',64),'${iso(-5000)}','${iso(2000)}');
 INSERT INTO public.master_procedure_schedules VALUES ('yw','${id}',true),('icamp','${id}',true);
 INSERT INTO public.master_procedure_jobs VALUES ('yw','COMPLETED','${iso(-1)}'),('icamp','RETRY',now()),
   ('icamp','DEAD_LETTER','${iso(-60000)}'),('devilndove','QUEUED',now());
 INSERT INTO public.master_procedure_breakers VALUES ('yw','OPEN','${iso(-1)}'),('icamp','OPEN','${iso(-60000)}');
 PREPARE aggregate_jobs AS ${sql};
 EXECUTE aggregate_jobs('${iso(-60000)}','${iso(0)}','${id}',repeat('a',64),'${iso(1500)}','yw','icamp');
 UPDATE public.master_workload_identities SET state='REVOKED';
 EXECUTE aggregate_jobs('${iso(-60000)}','${iso(0)}','${id}',repeat('a',64),'${iso(1500)}','yw','icamp');
 ROLLBACK;`;
 const actual=execFileSync('docker',['exec','-i',process.env.QL967_TEST_CONTAINER,'psql','-XqAt','-U','postgres',
   '-d','ql564_ci','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',timeout:15000});
 assert.deepEqual(actual.trim().split(/\r?\n/),['2|1|0|1|1','0|0|0|0|0']);
});

test('967 only a recent open breaker in a verified scope signs an incident',async t=>{
 const {db,options}=procedureFixture(t);
 const put=db.prepare('INSERT OR REPLACE INTO public.master_procedure_breakers VALUES(?,?,?)');
 const f=measured(options);
 let i=0;
 async function expectKind(kind){
  const result=await f.request((++i).toString(16).padStart(64,'0'),0);
  const {payload,signature}=result;
  assert.equal(payload.sysop.eventKind,kind);
  assert.equal(payload.sysop.rebootIsIndependentlyWitnessed,false);
  assert.equal(payload.authorizesAction,false);
  assert.ok(verify(null,Buffer.from(canonical(payload)),f.publicKey,Buffer.from(signature,'hex')));
  assert.doesNotMatch(JSON.stringify(result),/icamp|devilndove|incidentObserved|opened_at/);
  return payload.metrics;
 }
 put.run('devilndove','OPEN',iso(-1));
 put.run('yw','OPEN',iso(-60000));
 put.run('icamp','OPEN',iso(1));
 await expectKind('HEARTBEAT');
 put.run('icamp','OPEN',iso(0));
 const job=db.prepare('INSERT INTO public.master_procedure_jobs VALUES(?,?,?)');
 for(let j=0;j<3;j++)job.run('icamp','RETRY',iso(-1));
 assert.equal((await expectKind('INCIDENT_OBSERVED')).queueDepth,3);
 put.run('icamp','HALF_OPEN',iso(-100));
 await expectKind('HEARTBEAT');
 put.run('icamp','OPEN',iso(-59999));
 await expectKind('INCIDENT_OBSERVED');
 db.exec("UPDATE public.master_workload_identities SET state='REVOKED'");
 assert.equal((await expectKind('HEARTBEAT')).queueDepth,null);
});
