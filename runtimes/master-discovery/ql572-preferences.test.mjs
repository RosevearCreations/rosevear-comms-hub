import test from 'node:test';
import assert from 'node:assert/strict';
import {realpathSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync as keygen538,sign as sign538,createHash as hash538} from 'node:crypto';
import {canonicalize as canonical538} from './manifest.mjs';
const key538=()=>keygen538('ed25519'),src538=key538(),a538=key538(),b538=key538();
const pem538=k=>k.publicKey.export({type:'spki',format:'pem'});
const pin538=k=>hash538('sha256').update(k.publicKey.export({type:'spki',format:'der'})).digest('hex');
const dig538=x=>hash538('sha256').update(canonical538(x)).digest('hex');
const packet538=(payload,k)=>({payload,signature:sign538(null,Buffer.from(canonical538(payload)),k.privateKey).toString('base64url')});
const now538=Date.parse('2026-12-04T20:00:00Z');
import {ql572CommitPreference as commit,ql554ReviewSendPreference as review} from './ql554-self-service-preferences.mjs';
import {DatabaseSync} from 'node:sqlite';
function fixture554(app='icamp'){
 const f={source:key538(),args:{policy:{sourceRevision:'a'.repeat(40)}}},customer=key538();
 const scope={sourceApp:app,tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64),subjectDigest:'c'.repeat(64)};
 const policy={...f.args.policy,...scope,sourcePin:pin538(f.source),sourcePublicKeyPem:pem538(f.source),minimumPreferenceVersion:2,customerIntentPin:pin538(customer),customerIntentPublicKeyPem:pem538(customer)};
 const intent=(patch={},key=customer)=>packet538({schema:'rosevear.comms.ql554.customer-intent.v1',...scope,intentRef:'4'.repeat(64),expectedVersion:2,channel:'email',choice:'OPT_OUT',quiet:null,issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const snapshot=(input,patch={})=>packet538({schema:'rosevear.comms.ql554.preference-snapshot.v1',...input,sourceRevision:policy.sourceRevision,preferenceVersion:2,channels:[{channel:'email',choice:'OPT_IN'},{channel:'sms',choice:'UNKNOWN'},{channel:'voice',choice:'OPT_OUT'}],quiet:null,globalUnsubscribe:false,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source);
 const request={sourceApp:app,tenantDigest:scope.tenantDigest,subjectDigest:scope.subjectDigest,channel:'email',purpose:'SERVICE',messageId:'message_ql554',messageVersion:1,contentDigest:'d'.repeat(64)};
 const consentPolicy={sourceApp:app,tenantDigest:scope.tenantDigest,sourceRevision:policy.sourceRevision,sourcePin:policy.sourcePin,policyVersion:'policy_ql554',minimumConsentVersion:2};
 const consent=(input,patch={})=>packet538({schema:'rosevear.comms.ql536.source-consent-readback.v1',...input,sourceRevision:policy.sourceRevision,policyVersion:consentPolicy.policyVersion,consentVersion:2,decision:'SERVICE_ALLOWED',preferredChannel:'email',suppressed:false,basis:'SOURCE_REVIEWED_EXPRESS_CONSENT',evidenceDigest:'e'.repeat(64),issuedAtMs:now538,expiresAtMs:now538+10000,consentExpiresAtMs:now538+60000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source);
 const base={scope,policy,readPreferences:async input=>snapshot(input),now:()=>now538};
 return {base,intent,snapshot,consent,send:{...base,request,consentPolicy,readCurrent:async input=>consent(input),phase:'BEFORE_SEND'},f};
}
function sourceFixture(t,app){
 const f=fixture554(app);
 const root=realpathSync(mkdtempSync(join(tmpdir(),'preferences-')));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const file=join(root,'source.sqlite');
 const init=new DatabaseSync(file);
 init.exec("CREATE TABLE prefs(version INTEGER,choice TEXT,quiet TEXT); INSERT INTO prefs VALUES(2,'OPT_IN','null')");
 init.close();
 const readPreferences=async input=>{
  const db=new DatabaseSync(file,{readOnly:true});
  const row=db.prepare('SELECT * FROM prefs').get();
  db.close();
  return f.snapshot(input,{preferenceVersion:row.version,quiet:JSON.parse(row.quiet),
   channels:[{channel:'email',choice:row.choice},{channel:'sms',choice:'UNKNOWN'},{channel:'voice',choice:'OPT_OUT'}]});
 };
 const compareAndSet=async ({intent,challenge,expectedVersion,sourceRevision})=>{
  const db=new DatabaseSync(file);
  const result=db.prepare('UPDATE prefs SET version=version+1,choice=?,quiet=? WHERE version=?')
   .run(intent.payload.choice,JSON.stringify(intent.payload.quiet),expectedVersion);
  db.close();
  if(!result.changes)throw Error('conflict');
  return packet538({schema:'rosevear.comms.ql572.preference-committed.v1',...f.base.scope,
   sourceRevision,intentDigest:dig538(intent),challenge,committedVersion:expectedVersion+1,
   receiptDigest:dig538(['receipt',challenge]),issuedAtMs:now538,expiresAtMs:now538+5000,
   customerDataIncluded:false,authorityTransfer:false},f.f.source);
 };
 return {f,args:{...f.base,intent:f.intent(),readPreferences,compareAndSet}};
}

for(const app of ['icamp','yw','rosiedazzlers','devilndove']){
 test('QL572 synthetic '+app+' concurrent unsubscribe commits once and vetoes retry',async t=>{
  const {f,args}=sourceFixture(t,app);
  const results=await Promise.all([commit(args),commit(args)]);
  assert.equal(results.filter(x=>x.preferenceApplied).length,1,JSON.stringify(results));
  assert.equal((await commit(args)).state,'HOLD');
  const retry=await review({...f.send,phase:'RETRY',readPreferences:args.readPreferences});
  assert.equal(retry.reason,'UNSUBSCRIBED_OR_PREFERENCE_UNKNOWN');
 });
}
test('QL572 quiet period persists across source reopen and prevents retry',async t=>{
 const {f,args}=sourceFixture(t,'yw');
 const intent=f.intent({choice:'OPT_IN',quiet:{timeZone:'America/Toronto',startMinute:840,endMinute:960}});
 assert.equal((await commit({...args,intent})).preferenceApplied,true);
 assert.equal((await review({...f.send,phase:'RETRY',readPreferences:args.readPreferences})).reason,'QUIET_PERIOD');
});
test('QL572 denies stale readback, forged receipt and altered customer intent',async t=>{
 const {f,args}=sourceFixture(t,'icamp');
 const altered=f.intent();
 altered.payload.choice='OPT_IN';
 let calls=0;
 assert.equal((await commit({...args,intent:altered,compareAndSet:()=>calls++})).state,'HOLD');
 assert.equal(calls,0);
 assert.equal((await commit({...args,readPreferences:f.base.readPreferences})).reconcileBeforeRetry,true);
 const second=sourceFixture(t,'yw').args;
 const forged=await commit({...second,compareAndSet:async x=>{
  const packet=await second.compareAndSet(x);
  packet.payload.challenge=dig538('wrong');
  return packet;
 }});
 assert.equal(forged.reconcileBeforeRetry,true);
 assert.equal(forged.preferenceApplied,false);
});

import {ql572PreferencePage as page} from './ql554-self-service-preferences.mjs';
test('QL572 authenticated form rejects foreign session, CSRF, stale version and changed signer response',async t=>{
 const {f,args}=sourceFixture(t,'devilndove');
 const session={...args.scope,verified:true,csrf:dig538('session'),expiresAtMs:now538+20000};
 const params={...args,authenticate:async()=>session,signIntent:async change=>f.intent(change)};
 assert.match((await page(params)).html,/Unsubscribe from email/);
 const form={csrf:session.csrf,version:'2',channel:'email',choice:'OPT_OUT'};
 const post={...params,method:'POST',form};
 assert.equal((await page({...post,authenticate:()=>({...session,tenantDigest:dig538('other')})})).status,403);
 assert.equal((await page({...post,form:{...form,csrf:'bad'}})).status,403);
 assert.equal((await page({...post,signIntent:()=>f.intent({channel:'sms'})})).status,403);
 assert.match((await page(post)).html,/Preference saved/);
 assert.equal((await page(post)).status,409);
 assert.match((await page(params)).html,/email: Unsubscribed/);
});
test('QL572 lost commit receipt never displays success or auto-retries',async t=>{
 const {f,args}=sourceFixture(t,'yw');
 const session={...args.scope,verified:true,csrf:dig538('session'),expiresAtMs:now538+20000};
 let calls=0;
 const r=await page({...args,method:'POST',authenticate:()=>session,signIntent:change=>f.intent(change),
  form:{csrf:session.csrf,version:'2',channel:'email',choice:'OPT_OUT'},
  compareAndSet:async x=>{calls++;await args.compareAndSet(x);throw Error('lost')}});
 assert.equal(calls,1);
 assert.match(r.html,/Save unconfirmed/);
});
