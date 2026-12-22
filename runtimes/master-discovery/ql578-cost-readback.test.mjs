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

import {ql553ReadAnalytics as local,ql578ReconcileCosts as reconcile} from './ql553-communications-analytics.mjs';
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
function fixture553(app='icamp'){
 const f=fixture540(app),cost=key538();
 const scope={sourceApp:app,tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64),operatorDigest:'c'.repeat(64)};
 const policy={...f.args.policy,...scope,costPin:pin538(cost),costPublicKeyPem:pem538(cost)};
 const grantRef='4'.repeat(64),fromMs=now538-60000,toMs=now538;
 const grant=packet538({schema:'rosevear.comms.ql553.analytics-grant.v1',...scope,grantRef,permission:'REVIEW_COMMUNICATIONS_ANALYTICS_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.access);
 const makeCost=(patch={},key=cost)=>packet538({schema:'rosevear.comms.ql553.approved-cost.v1',sourceApp:app,tenantDigest:scope.tenantDigest,brandDigest:scope.brandDigest,attemptRef:'1'.repeat(64),providerRef:'2'.repeat(64),chargeRef:'3'.repeat(64),currency:'CAD',minorUnits:5,approval:'APPROVED_ATTRIBUTION',occurredAtMs:now538-1,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const row=(patch={})=>({attemptRef:'1'.repeat(64),providerRef:'2'.repeat(64),channel:'SMS',occurredAtMs:now538-100,status:'DELIVERED',latencyMs:75,cost:makeCost(),...patch});
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql553.analytics-snapshot.v1',...data,grantRef,sourceRevision:policy.sourceRevision,coverage:'PARTIAL',samples:[row()],issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{scope,policy,grant,fromMs,toMs,readSamples:async input=>snapshot(input),now:()=>now538},row,makeCost,snapshot,f};
}
async function sample(){
 const f=fixture553('yw'),central=key538();
 const policy={...f.args.policy,centralPin:pin538(central),centralPublicKeyPem:pem538(central)};
 const attemptRef=dig538('usd');
 const samples=[f.row(),f.row({attemptRef,cost:f.makeCost({attemptRef,currency:'USD',chargeRef:dig538('charge')})}),
   f.row({attemptRef:dig538('missing'),cost:null})];
 const args={...f.args,policy,readSamples:x=>f.snapshot(x,{samples})};
 const {sourceRevision,fromMs,toMs,coverage,summary,providers}=await local(args);
 const aggregateDigest=dig538({scope:args.scope,sourceRevision,fromMs,toMs,coverage,summary,providers});
 const receipt=(input,patch={})=>packet538({...input,schema:'rosevear.aidp.ql578.committed-analytics.v1',
  aggregateDigest,receiptRef:dig538('central'),issuedAtMs:now538,expiresAtMs:now538+5000,
  customerDataIncluded:false,authorityTransfer:false,...patch},central);
 return {args,receipt};
}
test('QL578 synthetic independent signer matches returned currency totals and missing samples',async()=>{
 const {args,receipt}=await sample();
 const result=await reconcile({...args,readCentral:receipt});
 assert.equal(result.state,'MATCHED_PARTIAL_OR_EMPTY',JSON.stringify(result));
 assert.equal(result.summary.missingCost,1);
 assert.equal(result.summary.approvedCostMinorUnits.CAD,5);
 assert.equal(result.summary.approvedCostMinorUnits.USD,5);
 assert.equal(result.canBill||result.canWriteLedger,false);
});
test('QL578 rejects conflicting totals, reused challenge, foreign scope and missing central receipt',async()=>{
 const {args,receipt}=await sample();
 for(const patch of [{aggregateDigest:dig538('other')},{tenantDigest:dig538('foreign')},
   {challenge:dig538('old')},{receiptRef:null}])
   assert.equal((await reconcile({...args,readCentral:x=>receipt(x,patch)})).state,'HOLD');
});
