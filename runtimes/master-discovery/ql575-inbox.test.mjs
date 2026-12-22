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

import {ql575Assignment as assign,ql575Inbox as inbox} from './ql550-support-queue.mjs';
function fixture550(app='icamp',role='SUPERVISOR'){
 const f=keys(app),{contactRef,...scope}=f.args.scope;
 const queueIds=['BOOKING','SERVICE'],grantRef='7'.repeat(64);
 const grant=packet538({schema:'rosevear.comms.ql550.queue-grant.v1',...scope,role,queueIds,grantRef,permission:'READ_SUPPORT_QUEUE_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.access);
 const row=(patch={})=>({caseRef:'8'.repeat(64),sourceApp:app,tenantDigest:scope.tenantDigest,queueId:'BOOKING',version:1,state:'OPEN',priority:'NORMAL',openedAtMs:now538-120000,responseDueAtMs:now538-60000,firstResponseAtMs:null,responseEvidenceRef:null,assigneeDigest:scope.operatorDigest,assignedAtMs:now538-100000,assignmentEvidenceRef:'9'.repeat(64),escalationState:'NONE',escalatedAtMs:null,escalationEvidenceRef:null,closedAtMs:null,...patch});
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql550.queue-snapshot.v1',...data,role,queueIds,grantRef,sourceRevision:f.args.policy.sourceRevision,snapshotVersion:1,cases:[row()],issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{scope,policy:f.args.policy,grant,now:()=>now538,readQueue:async input=>snapshot(input)},row,snapshot,f};
}
function keys(app){
 const access=key538(),source=key538();
 return {access,source,args:{scope:{sourceApp:app,tenantDigest:'a'.repeat(64),operatorDigest:'c'.repeat(64)},policy:{sourceApp:app,tenantDigest:'a'.repeat(64),sourceRevision:'a'.repeat(40),accessPin:pin538(access),
  accessPublicKeyPem:pem538(access),sourcePin:pin538(source),sourcePublicKeyPem:pem538(source)}}};
}
function queue(role='SUPERVISOR',unassigned=false){
 const f=fixture550('yw',role);
 let row=f.row(unassigned?{assigneeDigest:null,assignmentEvidenceRef:null,assignedAtMs:null}:{});
 const action=(patch={})=>packet538({...f.args.scope,schema:'rosevear.comms.ql575.assignment.v1',
  grantRef:f.args.grant.payload.grantRef,queueId:row.queueId,caseRef:row.caseRef,expectedVersion:row.version,
  fromDigest:row.assigneeDigest,toDigest:dig538('next'),action:unassigned?'ASSIGN':'HANDOVER',
  issuedAtMs:now538,expiresAtMs:now538+3000,customerDataIncluded:false,authorityTransfer:false,...patch},f.f.access);
 const args={...f.args,action:action(),readQueue:x=>f.snapshot(x,{snapshotVersion:row.version,cases:[row]}),
   commitAssignment:({action})=>{
    if(action.payload.expectedVersion!==row.version)throw Error('conflict');
    const receipt=dig538(action);
    row={...row,assignedAtMs:now538,assignmentEvidenceRef:receipt,assigneeDigest:action.payload.toDigest,version:row.version+1};
    return receipt;
   }};
 return {args,action};
}
test('QL575 synthetic supervisor assigns or hands over with readback and original response timer',async()=>{
 for(const open of [true,false]){
  const {args}=queue('SUPERVISOR',open);
  const view=await inbox(args);
  assert.match(view.html,/60 s overdue/);
  const result=await assign(args);
  assert.equal(result.state,'SOURCE_ASSIGNMENT_VERIFIED',JSON.stringify(result));
  assert.equal(result.worklist.counts.overdue,1);
  assert.equal(result.canSend,false);
  assert.equal((await assign(args)).state,'HOLD');
 }
});
test('QL575 rejects unauthorized writers, altered scope, replay and uncommitted response',async()=>{
 let calls=0;
 const commitAssignment=()=>{calls++;return dig538('missing')};
 for(const role of ['AUDITOR','AGENT']){
  const {args}=queue(role);
  assert.equal((await assign({...args,commitAssignment})).state,'HOLD');
 }
 const {args,action}=queue();
 for(const patch of [{tenantDigest:dig538('wrong')},{expectedVersion:2},{action:'ASSIGN'},{expiresAtMs:now538}])
  assert.equal((await assign({...args,action:action(patch),commitAssignment})).state,'HOLD');
 assert.equal(calls,0);
 assert.equal((await assign({...args,commitAssignment})).reconcileBeforeRetry,true);
 assert.equal(calls,1);
});
