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
 const f={source:key538(),access:key538(),args:{policy:{sourceRevision:'a'.repeat(40)}}},customer=key538();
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
function fixture555(app='icamp',locale='en-CA'){
 const f=fixture554(app),reviewer=key538(),scope={...f.base.scope,operatorDigest:'e'.repeat(64)};
 const policy={...f.base.policy,...scope,brandName:({icamp:'Camp Rosevear',yw:'Rosevear Landscaping',devilndove:'Devil n Dove',rosiedazzlers:'Rosie Dazzlers'})[app],accessPin:pin538(f.f.access),accessPublicKeyPem:pem538(f.f.access),reviewPin:pin538(reviewer),reviewPublicKeyPem:pem538(reviewer)};
 const grantRef='4'.repeat(64),request={recordRef:'5'.repeat(64),recordVersion:2,channel:'email',locale};
 const grant=packet538({schema:'rosevear.comms.ql555.grant.v1',...scope,grantRef,permission:'REVIEW_LOCALIZED_DRAFT_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.f.access);
 const facts=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql555.source-facts.v1',...data,grantRef,sourceRevision:policy.sourceRevision,kind:'BOOKING',status:'CONFIRMED',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.f.source)};
 const review=(input,patch={},key=reviewer)=>packet538({schema:'rosevear.comms.ql555.human-review.v1',...scope,challenge:input.challenge,draftDigest:input.draftDigest,decision:'APPROVE_DRAFT',languageReviewed:true,plainLanguageReviewed:true,accessibilityReviewed:true,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{scope,policy,grant,request,readFacts:async input=>facts(input),reviewDraft:async input=>review(input),preference:f.send,now:()=>now538},facts,review,f};
}
import {ql573Preview} from './ql573-localized-preview.mjs';
function preview(app,language,audience){
 const {args}=fixture555(app,language);
 const session={...args.scope,verified:true,expiresAtMs:now538+5000,audience,
   principalDigest:audience==='operator'?args.scope.operatorDigest:args.scope.subjectDigest};
 return {audience,review:args,authenticate:()=>session};
}
for(const app of ['icamp','yw','rosiedazzlers','devilndove'])
 for(const lang of ['en-CA','fr-CA']) for(const role of ['operator','customer'])
  test('QL573 synthetic signed '+[app,lang,role].join(' '),async()=>{
   const input=preview(app,lang,role);
   const r=await ql573Preview(input);
   assert.equal(r.status,200);
   assert.ok(r.html.includes(input.review.policy.brandName));
   assert.ok(r.html.includes('lang="'+lang+'"'));
   assert.ok(!r.html.includes(input.review.scope.subjectDigest));
   assert.equal(r.canSend,false);
   assert.equal((await ql573Preview({...input,audience:role==='operator'?'customer':'operator'})).status,403);
  });
test('QL573 denies missing review and consent expiring during preference read',async()=>{
 const input=preview('yw','fr-CA','operator');
 assert.equal((await ql573Preview({...input,review:{...input.review,reviewDraft:()=>null}})).status,403);
 let clock=now538;
 const f=fixture555('yw','fr-CA');
 const v=preview('yw','fr-CA','customer');
 v.review=f.args;
 v.review.now=()=>clock;
 v.review.preference.readCurrent=async x=>f.f.consent(x,{consentExpiresAtMs:now538+500});
 v.review.preference.readPreferences=async x=>{clock+=1000;return f.f.snapshot(x)};
 assert.equal((await ql573Preview(v)).status,403);
});

import {createRequire} from 'node:module';
const appRequire=createRequire(new URL('../../app/package.json',import.meta.url));
test('QL573 DOM skip link reaches named message and exposes localized headings',async t=>{
 let JSDOM;
 try {({JSDOM}=appRequire('jsdom'))}catch(err){
  if(process.env.GITHUB_JOB==='app-build'||err.code!=='MODULE_NOT_FOUND')throw err;
  return t.skip('Install app dependencies to exercise DOM');
 }
 for(const lang of ['en-CA','fr-CA'])for(const audience of ['customer','operator']){
  const {html}=await ql573Preview(preview('yw',lang,audience));
  const dom=new JSDOM(html);
  try{
   const d=dom.window.document;
   assert.equal(d.documentElement.lang,lang);
   const link=d.querySelector('a');
   link.focus();
   assert.equal(d.activeElement,link);
   const target=d.querySelector(link.hash);
   target.focus();
   assert.equal(d.activeElement,target);
   assert.equal(d.getElementById(target.getAttribute('aria-labelledby')),d.querySelector('h2'));
   assert.ok(d.querySelector('main h1').textContent.length>0);
  }finally{dom.window.close()}
 }
});
