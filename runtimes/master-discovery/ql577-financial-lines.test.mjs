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

import {ql577ReviewLines as review} from './ql549-financial-notice-review.mjs';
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
function fixtureNotice546(app,schema,detail){
 const f=fixture540(app),request={threadRef:'e'.repeat(64),workRef:'1'.repeat(64),workVersion:2,noticeRef:'2'.repeat(64),noticeVersion:1,contentDigest:'3'.repeat(64)};
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema,...data,sourceRevision:f.args.policy.sourceRevision,currentNoticeVersion:1,currentContentDigest:request.contentDigest,noticeState:'ACTIVE',consent:'SERVICE_ALLOWED',transport:'AVAILABLE',detail,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{...f.args,request,readNotice:async input=>snapshot(input)},snapshot,detail};
}
function sample(app,kind,patch={}){
 const detail={kind,financialRef:dig538('invoice'),noticeFinancialVersion:1,currentFinancialVersion:1,
  approvedVersion:1,approvedContentDigest:'3'.repeat(64),approvalDigest:dig538('approved'),
  financialState:'DUE',disputeState:'DISPUTED',lineScope:'APPROVED_UNDISPUTED_ONLY',
  sourceApproved:true,eventRef:null,eventState:'NONE',noticeCustody:'NOT_RECORDED',
  lines:[{lineRef:dig538('a'),version:1,dispute:'CLEAR',included:kind!=='DISPUTE_UPDATE'},
   {lineRef:dig538('b'),version:1,dispute:'DISPUTED',included:false}],...patch};
 return fixtureNotice546(app,'rosevear.comms.ql577.financial-lines.v1',detail);
}
for(const app of ['icamp','yw','rosiedazzlers','devilndove'])
 test('QL577 synthetic '+app+' suppresses disputed lines without touching the ledger',async()=>{
  for(const kind of ['INVOICE_REMINDER','DEPOSIT_REMINDER','DISPUTE_UPDATE']){
   const f=sample(app,kind);
   const r=await review(f.args);
   assert.equal(r.disputedExcluded,1,JSON.stringify(r));
   assert.equal(r.included,kind==='DISPUTE_UPDATE'?0:1);
   assert.equal(r.financialWrites||r.canSend,false);
   f.detail.lines[1].included=true;
   assert.equal((await review(f.args)).state,'DISPUTED_FINANCIAL_NOTICE_HOLD');
  }
 });
test('QL577 outdated, duplicate, void, unapproved and changed notices are denied',async()=>{
 for(const patch of [{currentFinancialVersion:2},{noticeCustody:'ALREADY_NOTIFIED'},{financialState:'VOID'},
    {approvedContentDigest:dig538('other')},{sourceApproved:false},{lines:[]}]){
  const r=await review(sample('yw','INVOICE_REMINDER',patch).args);
  assert.equal(r.approvalDigest,undefined);
 }
});
