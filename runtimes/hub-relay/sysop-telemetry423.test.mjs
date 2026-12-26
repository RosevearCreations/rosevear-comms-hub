import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {generateKeyPairSync,verify} from 'node:crypto';import {startSysopTelemetryServer,SYSOP_TELEMETRY_PATH} from './sysop-telemetry423.mjs';
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const get=(port,token,challenge)=>new Promise((resolve,reject)=>{const r=http.get({host:'127.0.0.1',port,path:SYSOP_TELEMETRY_PATH,headers:{...(token?{'x-rosevear-telemetry-token':token}:{}),...(challenge?{'x-rosevear-telemetry-challenge':challenge}:{})}},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(s)}));});r.on('error',reject);});
test('Build423 Comms loopback telemetry signs aggregate only',async()=>{const {privateKey,publicKey}=generateKeyPairSync('ed25519');const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'synthetic-token',ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),ROSEVEAR_SYSOP_TELEMETRY_SOURCE_COMMIT:'a'.repeat(40)};const server=await startSysopTelemetryServer({env,now:()=>1800000000000},{port:0}).catch(()=>null);assert.equal(server,null,'port=0 intentionally rejected');const actual=await new Promise((resolve,reject)=>{const s=http.createServer((req,res)=>createTestHandler(req,res));function createTestHandler(req,res){import('./sysop-telemetry423.mjs').then(({createSysopTelemetryHandler})=>createSysopTelemetryHandler({env,now:()=>1800000000000})(req,res));}s.listen(0,'127.0.0.1',()=>resolve(s));s.on('error',reject);});const port=actual.address().port;try{const denied=await get(port);assert.equal(denied.status,401);const challenge='b'.repeat(64);assert.equal((await get(port,'synthetic-token')).status,400);assert.equal((await get(port,'synthetic-token','invalid')).status,400);assert.equal((await get(port,'wrong-token',challenge)).status,401);const ok=await get(port,'synthetic-token',challenge);assert.equal(ok.status,200);assert.equal(ok.body.payload.protocolVersion,'1.2');assert.equal(ok.body.payload.challenge,challenge);const next=await get(port,'synthetic-token','c'.repeat(64));assert.equal(next.status,200);assert.equal(next.body.payload.challenge,'c'.repeat(64));assert.notEqual(next.body.payload.nonce,ok.body.payload.nonce);assert.equal(verify(null,Buffer.from(canonical({...ok.body.payload,challenge:'c'.repeat(64)})),publicKey,Buffer.from(ok.body.signature,'hex')),false);assert.equal(ok.body.payload.appId,'rosevear-comms-hub');assert.equal(ok.body.payload.tenantId,null);assert.equal(ok.body.payload.authorizesAction,false);assert.equal(ok.body.payload.sysop.bootTimeMs,null);assert.ok(verify(null,Buffer.from(canonical(ok.body.payload)),publicKey,Buffer.from(ok.body.signature,'hex')));}finally{await new Promise(r=>actual.close(r));}});

import {createSysopTelemetryHandler} from './sysop-telemetry423.mjs';
import {EventEmitter} from 'node:events';

function measured(){
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'synthetic-secret',
  ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),
  ROSEVEAR_SYSOP_TELEMETRY_SOURCE_COMMIT:'a'.repeat(40)};
 let elapsed=0;
 const handle=createSysopTelemetryHandler({env,monotonic:()=>elapsed,now:()=>1800000000000+elapsed});
 function request(challenge,duration=1,token='synthetic-secret'){
  const res=new EventEmitter();
  res.writeHead=status=>{res.statusCode=status};
  res.end=data=>{res.body=JSON.parse(data);elapsed+=duration;res.emit('finish')};
  handle({method:'GET',url:SYSOP_TELEMETRY_PATH,socket:{remoteAddress:'127.0.0.1'},
   headers:{'x-rosevear-telemetry-token':token,'x-rosevear-telemetry-challenge':challenge}},res);
  return {status:res.statusCode,...res.body};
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
