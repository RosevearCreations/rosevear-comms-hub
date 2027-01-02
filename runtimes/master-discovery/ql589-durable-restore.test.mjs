import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,realpathSync,mkdirSync,copyFileSync,rmSync,readFileSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {canonicalize} from './manifest.mjs';
import {openQl561PrivateOutbox} from './ql561-private-durable-outbox.mjs';

const digest=x=>createHash('sha256').update(x).digest('hex');
const hash=x=>digest(canonicalize(x));
const timestamp=Date.parse('2026-12-28T00:00:00Z');
const pins=k=>({publicKeyPem:k.publicKey.export({type:'spki',format:'pem'}),pin:digest(k.publicKey.export({type:'spki',format:'der'}))});
const packet=(payload,key)=>({payload,signature:sign(null,Buffer.from(canonicalize(payload)),key.privateKey).toString('base64url')});
const apps=['icamp','yw','devilndove','rosiedazzlers'];
const file='ql561-outbox.sqlite';
const moduleUrl=new URL('./ql561-private-durable-outbox.mjs',import.meta.url).href;
function fixture(sourceApp){
 const scope={sourceApp,tenantDigest:digest(sourceApp+' tenant'),brandDigest:digest(sourceApp+' brand'),queueDigest:digest(sourceApp+' queue')};
 const access=generateKeyPairSync('ed25519'),source=generateKeyPairSync('ed25519');
 const a=pins(access),s=pins(source);
 const policy={...scope,accessPin:a.pin,accessPublicKeyPem:a.publicKeyPem,sourcePin:s.pin,sourcePublicKeyPem:s.publicKeyPem,capacity:10};
 const common={...scope,issuedAtMs:timestamp,expiresAtMs:timestamp+10000,customerDataIncluded:false,authorityTransfer:false};
 const grant=packet({schema:'rosevear.comms.ql561.queue-grant.v1',...common,grantRef:digest('grant '+sourceApp),permission:'ENQUEUE_CONTROLLED_TEST_METADATA_ONLY'},access);
 const intent=(n,v=1)=>packet({schema:'rosevear.comms.ql561.source-intent.v1',...common,grantDigest:hash(grant),eventRef:digest('event '+n),version:v,idempotencyDigest:digest('idem '+n+' '+v),contentDigest:digest('content '+n+' '+v),channel:'email',purpose:'CONTROLLED_TEST'},source);
 return {scope,policy,grant,intent};
}
function config(root,f){return {root,scope:f.scope,policy:f.policy,supervised:true,now:()=>timestamp}}
function noSend(r){for(const key of ['canSend','dispatchEnabled','providerAuthorized','fieldCertified','customerWrites'])assert.equal(r[key],false,key)}
function restart(root,f,at=timestamp){
 const script=`import {openQl561PrivateOutbox} from ${JSON.stringify(moduleUrl)};
 let data='';for await(const chunk of process.stdin)data+=chunk;
 const i=JSON.parse(data);let q;
 try{q=openQl561PrivateOutbox({...i.config,now:()=>i.at});console.log(JSON.stringify(q.recover({grant:i.grant})))}
 catch{console.log(JSON.stringify({state:'OPEN_DENIED'}))}finally{q?.close()}`;
 const p=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',input:JSON.stringify({config:config(root,f),grant:f.grant,at}),timeout:10000});
 assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);
}
function roots(t){
 const base=realpathSync(mkdtempSync(join(tmpdir(),'ql589-synthetic-')));
 t.after(()=>rmSync(base,{recursive:true,force:true}));
 const live=join(base,'synthetic-source'),restored=join(base,'synthetic-restore');
 for(const p of [live,restored])mkdirSync(p,{mode:0o700});
 return {live,restored};
}
for(const app of apps)test('QL589 '+app+' isolated file snapshot and independent process restart preserve held queue',t=>{
 const f=fixture(app),{live,restored}=roots(t);
 const q=openQl561PrivateOutbox(config(live,f));
 let before;
 try{
  for(const [n,v] of [[1,1],[1,2],[2,1]]){const r=q.enqueue({grant:f.grant,intent:f.intent(n,v)});assert.equal(r.state,'DURABLE_HELD_OUTBOX_COMMITTED');noSend(r)}
  before=q.recover({grant:f.grant});assert.equal(before.queuedCount,3);noSend(before);
 }finally{q.close()}
 // Copy a closed synthetic DB only; never a live production directory.
 const originalHash=digest(readFileSync(join(live,file)));
 copyFileSync(join(live,file),join(restored,file));chmodSync(join(restored,file),0o600);
 assert.equal(digest(readFileSync(join(restored,file))),originalHash);
 const after=restart(restored,f);assert.equal(after.state,'DURABLE_HELD_OUTBOX_RECOVERED');assert.deepEqual(after.records,before.records);assert.equal(after.queuedCount,3);noSend(after);
 const restoredQueue=openQl561PrivateOutbox(config(restored,f));
 try{
  const replay=restoredQueue.enqueue({grant:f.grant,intent:f.intent(1,2)});assert.equal(replay.state,'DURABLE_HELD_OUTBOX_DUPLICATE');noSend(replay);
  assert.deepEqual(restoredQueue.recover({grant:f.grant}).records,before.records);
  assert.equal(typeof restoredQueue.dispatch,'undefined');
 }finally{restoredQueue.close()}
 assert.equal(digest(readFileSync(join(live,file))),originalHash);
 const expired=restart(restored,f,timestamp+10000);assert.equal(expired.state,'HOLD');noSend(expired);
 const foreign=fixture(app==='icamp'?'yw':'icamp');assert.equal(restart(restored,foreign).state,'OPEN_DENIED');
});
test('QL589 altered restored metadata fails closed, source snapshot remains unchanged',t=>{
 const f=fixture('icamp'),{live,restored}=roots(t),q=openQl561PrivateOutbox(config(live,f));
 try{assert.equal(q.enqueue({grant:f.grant,intent:f.intent(1)}).state,'DURABLE_HELD_OUTBOX_COMMITTED')}finally{q.close()}
 const orig=digest(readFileSync(join(live,file)));copyFileSync(join(live,file),join(restored,file));chmodSync(join(restored,file),0o600);
 const db=new DatabaseSync(join(restored,file));try{db.exec("UPDATE outbox SET content_digest = '"+'e'.repeat(64)+"'")}finally{db.close()}
 const r=restart(restored,f);assert.equal(r.state,'HOLD');noSend(r);assert.equal(digest(readFileSync(join(live,file))),orig);
});

test('QL589 denies recovery if authorization expires or the clock reverses during committed readback',t=>{
 const f=fixture('icamp'),{live}=roots(t),q=openQl561PrivateOutbox(config(live,f));
 try{assert.equal(q.enqueue({grant:f.grant,intent:f.intent(1)}).state,'DURABLE_HELD_OUTBOX_COMMITTED')}finally{q.close()}
 for(const finished of [timestamp+10000,timestamp-1]){
  let calls=0;
  const q2=openQl561PrivateOutbox({...config(live,f),now:()=>calls++===0?timestamp:finished});
  try{
   const r=q2.recover({grant:f.grant});
   assert.equal(r.state,'HOLD');
   assert.equal(r.reason,'RECOVERY_AUTHORIZATION_EXPIRED_OR_CLOCK_CHANGED');
   assert.equal(r.records,undefined);
   noSend(r);
  }finally{q2.close()}
 }
});
