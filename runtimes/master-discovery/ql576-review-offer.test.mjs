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

import {ql576ReviewOffer as review} from './ql576-review-offer.mjs';
function fixture540(app='icamp'){
 const access=key538(),source=key538(),scope={sourceApp:app,tenantDigest:'a'.repeat(64),contactRef:'b'.repeat(64),operatorDigest:'c'.repeat(64)};
 const policy={sourceApp:app,tenantDigest:scope.tenantDigest,sourceRevision:'a'.repeat(40),accessPin:pin538(access),accessPublicKeyPem:pem538(access),sourcePin:pin538(source),sourcePublicKeyPem:pem538(source)};
 const g={schema:'rosevear.comms.ql540.context-grant.v1',...scope,role:'operator',grantId:'d'.repeat(64),permission:'READ_CONTEXT_ONLY',issuedAtMs:now538-100,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false};
 const workKind={icamp:'BOOKING',yw:'WORK_ORDER',devilndove:'ORDER',rosiedazzlers:'DETAIL_JOB'}[app];
 const grant=packet538(g,access);
 const response=(challenge,patch={})=>packet538({schema:'rosevear.comms.ql540.source-context.v1',...scope,grantId:g.grantId,challenge,sourceRevision:policy.sourceRevision,contextVersion:1,
 conversations:[{threadRef:'e'.repeat(64),channel:'sms',events:[{eventRef:'f'.repeat(64),kind:'PROVIDER_DELIVERED_CLAIM',occurredAtMs:now538-200,version:1}]}],
 work:[{workRef:'1'.repeat(64),kind:workKind,status:'CONFIRMED',version:2,updatedAtMs:now538-200}],
 issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},source);
 return {args:{scope,policy,grant,now:()=>now538,readCurrent:async ({challenge})=>response(challenge)},response,g,access,source};
}
function fixture543(app='icamp'){
 const f=fixture540(app),reviewer=key538();
 const request={threadRef:'e'.repeat(64),workRef:'1'.repeat(64),workVersion:2};
 const authorize=(input,patch={},key=f.source)=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql543.disclosure.v1',...data,sourceRevision:f.args.policy.sourceRevision,disclosure:'STATUS_ONLY_REPLY_DRAFT',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key)};
 const reviewPolicy={sourceApp:app,tenantDigest:f.args.scope.tenantDigest,operatorDigest:f.args.scope.operatorDigest,pin:pin538(reviewer),publicKeyPem:pem538(reviewer)};
 const review=(input,patch={},key=reviewer)=>packet538({schema:'rosevear.comms.ql543.human-review.v1',...f.args.scope,draftDigest:input.draftDigest,challenge:input.challenge,decision:'APPROVE_DRAFT',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{...f.args,request,authorizeDisclosure:async input=>authorize(input),selectTone:async()=>({tone:'WARM'})},f,authorize,review,reviewPolicy};
}
function fixture544(app,shared){
 const f=shared,key=key538();
 const request={threadRef:'e'.repeat(64),workRef:'1'.repeat(64),workVersion:2,offerRef:'2'.repeat(64),offerVersion:3};
 const offerDigest='3'.repeat(64);
 const decision=(patch={},signer=key)=>packet538({schema:'rosevear.comms.ql544.customer-action.v1',sourceApp:app,tenantDigest:f.args.scope.tenantDigest,contactRef:f.args.scope.contactRef,...request,offerDigest,decisionRef:'4'.repeat(64),decision:'APPROVE',authentication:'AUTHENTICATED_CUSTOMER_ACTION',decidedAtMs:now538-100,customerDataIncluded:false,authorityTransfer:false,...patch},signer);
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql544.source-decision.v1',...data,offerDigest,offerKind:app==='icamp'?'ADD_ON':'QUOTE',offerState:'OPEN',offerIssuedAtMs:now538-500,offerExpiresAtMs:now538+20000,sourceRevision:f.args.policy.sourceRevision,decisionPacket:decision(),sourceDisposition:'PENDING_REVIEW',committedDecisionDigest:null,committedReceiptRef:null,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 const decisionPolicy={sourceApp:app,tenantDigest:f.args.scope.tenantDigest,pin:pin538(key),publicKeyPem:pem538(key)};
 return {args:{...f.args,request,decisionPolicy,readDecision:async input=>snapshot(input)},f,decision,snapshot};
}
function example(app,decision='APPROVE'){
 const draft=fixture543(app),offer=fixture544(app,draft.f);
 const decisionPacket=offer.decision({decision});
 const readDecision=x=>offer.snapshot(x,{decisionPacket,offerState:decision==='APPROVE'?'ACCEPTED':'DECLINED',
  sourceDisposition:decision==='APPROVE'?'COMMITTED_APPROVAL':'COMMITTED_DECLINE',
  committedDecisionDigest:dig538(decisionPacket),committedReceiptRef:dig538('source receipt')});
 return {draft,offer,args:{...draft.args,...offer.args,readDecision,reviewPolicy:draft.reviewPolicy,
  reviewDraft:x=>draft.review(x)}};
}
for(const app of ['yw','icamp','rosiedazzlers','devilndove'])
 test('QL576 synthetic '+app+' keeps signed approval and decline distinct',async()=>{
  for(const action of ['APPROVE','DECLINE']){
   const {args}=example(app,action);
   const r=await review(args);
   assert.equal(r.decision,action,JSON.stringify(r));
   assert.equal(r.offerVersion,3);
   assert.equal(r.canSend||r.financialWrites||r.orderWrites,false);
  }
 });
test('QL576 denies pending decision, rejected wording, wrong offer and forged review',async()=>{
 const {args,draft,offer}=example('yw');
 for(const patch of [{readDecision:offer.args.readDecision},
   {reviewDraft:x=>draft.review(x,{decision:'REJECT_DRAFT'})},
   {reviewDraft:x=>draft.review(x,{},key538())},
   {request:{...args.request,offerVersion:4}}]){
  assert.equal((await review({...args,...patch})).state,'HOLD');
 }
});
