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

import {ql579ReadRecovery as check} from './ql552-incident-notification-review.mjs';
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
function fixture552(app='rosevear-ai-hub'){
 const f=fixture540(),delivery=key538(),ack=key538(),central=key538();
 const scope={sourceApp:app,operatorDigest:'c'.repeat(64),internalScopeRef:'d'.repeat(64)};
 const policy={...f.args.policy,sourceApp:app,internalScopeRef:scope.internalScopeRef,centralAuthority:'ai-data-platform',deliveryPin:pin538(delivery),deliveryPublicKeyPem:pem538(delivery),ackPin:pin538(ack),ackPublicKeyPem:pem538(ack),centralPin:pin538(central),centralPublicKeyPem:pem538(central)};
 const grantRef='4'.repeat(64),grant=packet538({schema:'rosevear.comms.ql552.incident-grant.v1',...scope,grantRef,permission:'REVIEW_INTERNAL_INCIDENTS_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.access);
 const episodeRef='1'.repeat(64),componentRef='2'.repeat(64),incidentRef=dig538(['QL552',app,scope.internalScopeRef,componentRef,episodeRef]);
 const row=(patch={})=>({incidentRef,episodeRef,componentRef,category:'DEVICE',severity:'HIGH',version:1,openedAtMs:now538-60000,observedAtMs:now538-100,observationDigest:'3'.repeat(64),condition:'OUTAGE_OBSERVED',ackDueAtMs:now538+1000,notificationDigest:'5'.repeat(64),notificationCustody:'NONE',deliveryReceipt:null,ackReceipt:null,recoveryReceipt:null,escalationCustody:'NONE',...patch});
 const makeReceipt=(kind,patch={},key=kind==='RECIPIENT_DELIVERED'?delivery:kind==='AUTHENTICATED_OPERATOR_ACK'?ack:central)=>packet538({schema:'rosevear.comms.ql552.incident-receipt.v1',...scope,incidentRef,episodeRef,version:1,...(kind==='CENTRAL_RECOVERY_CONFIRMED'?{observationDigest:row().observationDigest}:{notificationDigest:row().notificationDigest}),receiptRef:(kind==='RECIPIENT_DELIVERED'?'6':kind==='AUTHENTICATED_OPERATOR_ACK'?'7':'8').repeat(64),kind,occurredAtMs:now538-20,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql552.incident-snapshot.v1',...data,grantRef,sourceRevision:policy.sourceRevision,incidents:[row()],issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{scope,policy,grant,readIncidents:async input=>snapshot(input),now:()=>now538},row,makeReceipt,snapshot,f};
}
function incident(patch={},witnessPatch={}){
 const f=fixture552(),observer=key538(),policy={...f.args.policy,
  witnessPublicKeyPem:pem538(observer),witnessPin:pin538(observer)};
 const row=f.row({condition:'RECOVERY_OBSERVED',notificationCustody:'DELIVERED',
  deliveryReceipt:f.makeReceipt('RECIPIENT_DELIVERED',{occurredAtMs:now538-300}),
  ackReceipt:f.makeReceipt('AUTHENTICATED_OPERATOR_ACK',{occurredAtMs:now538-200}),
  recoveryReceipt:f.makeReceipt('CENTRAL_RECOVERY_CONFIRMED'),...patch});
 return {...f.args,policy,incidentRef:row.incidentRef,readIncidents:x=>f.snapshot(x,{incidents:[row]}),
  readWitness:x=>packet538({...x,schema:'rosevear.comms.ql579.recovery-witness.v1',
   recoveryReceiptRef:'8'.repeat(64),observationDigest:row.observationDigest,observedAtMs:now538,
   outcome:'RECOVERED',issuedAtMs:now538,expiresAtMs:now538+3000,customerDataIncluded:false,
   authorityTransfer:false,...witnessPatch},observer)};
}
test('QL579 synthetic independent recovery follows delivery, escalation and operator ACK',async()=>{
 const r=await check(incident({ackDueAtMs:now538-400,escalationCustody:'RECORDED'}));
 assert.equal(r.state,'RECOVERY_RECEIPTS_MATCHED',JSON.stringify(r));
 assert.equal(r.canCloseIncident||r.canSend||r.canRecover,false);
});
test('QL579 rejects missing ACK, unresolved escalation and mismatched recovery witness',async()=>{
 for(const args of [incident({ackReceipt:null}),incident({ackDueAtMs:now538-400}),
   incident({},{version:2}),incident({},{outcome:'DOWN'}),incident({},{observedAtMs:now538-1})])
  assert.equal((await check(args)).state,'HOLD');
});
