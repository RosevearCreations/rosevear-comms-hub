import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const model=readFileSync(fileURLToPath(new URL('../../app/src/operator/ql519OldInstructionResolution.ts',import.meta.url)),'utf8');
const ui=readFileSync(fileURLToPath(new URL('../../app/src/operator/Ql503DurableDeliveryHistory.tsx',import.meta.url)),'utf8');
const section=readFileSync(fileURLToPath(new URL('../../app/src/operator/Ql519OldInstructionReviewSection.tsx',import.meta.url)),'utf8');
test('QL519 staff cases derive only from original QL503 READY tenant source data',()=>{
 assert.match(model,/import type \{Ql503DeliveryMessage,Ql503DeliveryEvent\}/);
 assert.match(model,/ql518BuildVersionTimeline/);
 assert.match(model,/state!=='READY'/);
 assert.match(model,/accessRole/);
 assert.match(model,/tenant_digest/);
 assert.match(ui,/ql503ReadOwnTenantHistory/);
 assert.match(ui,/lazy\(\(\)=>import\('\.\/Ql519OldInstructionReviewSection'\)\)/);
 assert.match(ui,/<Ql519OldInstructionReviewSection data=\{data\}/);
 assert.match(section,/ql519BuildOldInstructionReviewQueue\(data\)/);
 assert.match(section,/data-ql519-review/);
 assert.match(section,/UNRESOLVED_HUMAN_REVIEW_REQUIRED/);
});
test('QL519 neither writes nor sends or fabricates delivered/acknowledged evidence',()=>{
 for(const token of ['staffQueuePersisted:false',
  'actualGuestReplyIndependentlyVerified:false',
  'providerDeliveredVerified:false','correctionSent:false',
  'customerAcknowledged:false','writePerformed:false','canSend:false',
  'automaticResolution:false'])assert.ok(model.includes(token),token);
 for(const token of ['fetch(','.insert(','.update(','.delete(',
  'sendMessage(','messages.send','service_role','getSupabaseClient()'])
  assert.equal(model.includes(token),false,token);
 assert.equal(ui.includes('ql519Send'),false);
 for(const token of ['fetch(','.insert(','.update(','.delete(','sendMessage('])
  assert.equal(section.includes(token),false,token);
 assert.equal(ui.includes('ql519Create'),false);
});

import {QL529_APPS,QL529_COMMS_READBACK_SQL,QL529_AIDP_READBACK_SQL,ql529ReviewReadbacks} from './ql529-operational-readback.mjs';
const ql529Now=Date.parse('2026-12-02T12:40:00Z');
const ql529Counts={observed_at:new Date(ql529Now).toISOString(),active_owners:'0',workloads:'0',current_workloads:'0',verified_issuers:'0',grants:'0',handshake_receipts:'0',held_inbox:'0',held_effects:'0',activation_receipts:'0'};
const ql529Expected=Object.fromEntries(QL529_APPS.map(a=>[a,'a'.repeat(40)]));
const ql529Rows=()=>QL529_APPS.map((app_id,i)=>({app_id,source_commit:'a'.repeat(40),
 receipt_id:'12345678-1234-1234-1234-123456789ab'+i,
 issued_at:new Date(ql529Now-1000).toISOString(),expires_at:new Date(ql529Now+59000).toISOString(),
 recorded_at:new Date(ql529Now-500).toISOString(),source_signature_verified:true,source_commit_verified:true,
 privacy_boundary_verified:true,anti_replay_verified:true,independent_signer_pin_verified:true,challenge_verified:true,transport_verified:false}));
test('QL529 zero private evidence is a precise HOLD, not authorization from seven signed readbacks',()=>{
 const r=ql529ReviewReadbacks({comms:ql529Counts,telemetry:ql529Rows(),expectedSourceRevisions:ql529Expected,now:ql529Now});
 assert.equal(r.state,'HOLD');assert.equal(r.sourceRows.length,7);
 assert.ok(r.blockers.includes('NO_CURRENT_VERIFIED_BROKER_WORKLOAD'));
 assert.ok(r.blockers.includes('NO_HANDSHAKE_RECEIPTS'));
 assert.ok(r.blockers.includes('SOURCE_TRANSPORT_EVIDENCE_MISSING'));
 assert.equal(r.canEnroll,false);assert.equal(r.canSend,false);
});
test('QL529 rejects stale Comms, duplicate app, invalid receipt, expired envelope and exact revision drift',()=>{
 const args={comms:ql529Counts,telemetry:ql529Rows(),expectedSourceRevisions:ql529Expected,now:ql529Now};
 assert.equal(ql529ReviewReadbacks({...args,comms:{...ql529Counts,observed_at:new Date(ql529Now-121000).toISOString()}}).reason,'CURRENT_PRIVATE_COMMS_READBACK_REQUIRED');
 assert.equal(ql529ReviewReadbacks({...args,telemetry:[...ql529Rows().slice(0,6),ql529Rows()[0]]}).reason,'EXACT_SEVEN_SOURCE_READBACK_REQUIRED');
 const rows=ql529Rows();rows[0].source_commit='b'.repeat(40);rows[1].issued_at=new Date(ql529Now-61000).toISOString();rows[1].expires_at=new Date(ql529Now-1000).toISOString();rows[1].recorded_at=new Date(ql529Now-60000).toISOString();rows[2].challenge_verified=false;
 const r=ql529ReviewReadbacks({...args,telemetry:rows});
 assert.equal(r.sourceRows[0].status,'REVISION_DRIFT');
 assert.equal(r.sourceRows[1].status,'SIGNED_HISTORICAL_EXPIRED');
 assert.equal(r.sourceRows[2].status,'INVALID_ADMITTED_RECEIPT');
});
test('QL529 even positive count and transport fixtures cannot certify a real tenant-scoped ACK',()=>{
 const r=ql529ReviewReadbacks({comms:{...ql529Counts,active_owners:2,workloads:1,current_workloads:1,verified_issuers:6,grants:6,handshake_receipts:6,held_inbox:1,held_effects:1,activation_receipts:1},
 telemetry:ql529Rows().map(x=>({...x,transport_verified:true})),expectedSourceRevisions:ql529Expected,now:ql529Now});
 assert.equal(r.operationalCertified,false);assert.equal(r.state,'HOLD');
 assert.deepEqual(r.blockers,['INDEPENDENT_TENANT_SCOPED_OPERATIONAL_ACK_AND_NEGATIVE_TEST_REQUIRED']);
 for(const q of [QL529_COMMS_READBACK_SQL,QL529_AIDP_READBACK_SQL]){
  assert.match(q,/^select /i);assert.doesNotMatch(q,/\b(?:insert|update|delete|grant|alter|create|drop)\b/i);
 }
});

import {ql531AuditDomain} from './ql531-domain-onboarding.mjs';
const scope531={sourceApp:'icamp',tenantDigest:'a'.repeat(64),domain:'camp.example.com',mode:'TWO_WAY',dkimSelector:'mail'};
const resolver531=(overrides={})=>({
 async resolveMx(){return [{priority:10,exchange:'mx.example.com'}]},
 async resolveTxt(name){return name.startsWith('_dmarc.')?[['v=DMARC1; p=reject']]:name.includes('._domainkey.')?[['v=DKIM1; p=','A'.repeat(32)]]:[['v=spf1 include:example.com -all']]},...overrides});
test('QL531 verifies public DNS record presence only, never ownership or mail receipt',async()=>{
 const r=await ql531AuditDomain({scope:scope531,expectedScope:scope531,resolver:resolver531()});
 assert.equal(r.state,'HOLD');assert.equal(r.checks.mx.status,'PRESENT');assert.equal(r.checks.spf.status,'PRESENT');assert.equal(r.checks.dmarc.status,'PRESENT');assert.equal(r.checks.dkim.status,'PRESENT');
 assert.equal(r.fieldCertified,false);assert.equal(r.canSend,false);assert.equal(r.ownershipVerified,false);assert.equal(r.recipientObservedReply,false);
});
test('QL531 refuses wrong tenant, unapproved domain and invalid selector before DNS',async()=>{
 let calls=0;const resolver=resolver531({async resolveMx(){calls++;return []},async resolveTxt(){calls++;return []}});
 for(const scope of [{...scope531,tenantDigest:'b'.repeat(64)},{...scope531,domain:'other.example.com'},{...scope531,dkimSelector:'../x'},{...scope531,domain:'127.0.0.1'}]){
  const r=await ql531AuditDomain({scope,expectedScope:scope531,resolver});assert.equal(r.reason,'EXACT_SOURCE_APPROVED_DOMAIN_SCOPE_REQUIRED');
 }assert.equal(calls,0);
});
test('QL531 missing DNS, multiple SPF, unsafe SPF and inbound-only remain explicit HOLD',async()=>{
 const r=await ql531AuditDomain({scope:scope531,expectedScope:scope531,resolver:resolver531({async resolveMx(){throw Object.assign(Error('timeout'),{code:'ETIMEOUT'})},async resolveTxt(n){return n===scope531.domain?[['v=spf1 -all'],['v=spf1 ~all']]:[]}})});
 assert.equal(r.checks.mx.status,'UNAVAILABLE');assert.equal(r.checks.spf.status,'CONFLICT');assert.equal(r.checks.dkim.status,'MISSING');
 const s=await ql531AuditDomain({scope:scope531,expectedScope:scope531,resolver:resolver531({async resolveTxt(){return [['v=spf1 +all']]}})});
 assert.equal(s.checks.spf.status,'REVIEW');
 const i={...scope531,mode:'INBOUND_ONLY',dkimSelector:null};
 const f=await ql531AuditDomain({scope:i,expectedScope:i,resolver:resolver531()});
 assert.equal(f.checks.dkim.status,'NOT_APPLICABLE');assert.equal(f.canSend,false);assert.equal(f.fieldCertified,false);
});

// QL538 uses independent fixture keys; no actual provider calls.
import {generateKeyPairSync as keygen538,sign as sign538,createHash as hash538} from 'node:crypto';
import {canonicalize as canonical538} from './manifest.mjs';
import {ql538ReviewFailover} from './ql538-provider-failover.mjs';
const key538=()=>keygen538('ed25519'),src538=key538(),a538=key538(),b538=key538();
const pem538=k=>k.publicKey.export({type:'spki',format:'pem'});
const pin538=k=>hash538('sha256').update(k.publicKey.export({type:'spki',format:'der'})).digest('hex');
const dig538=x=>hash538('sha256').update(canonical538(x)).digest('hex');
const packet538=(payload,k)=>({payload,signature:sign538(null,Buffer.from(canonical538(payload)),k.privateKey).toString('base64url')});
const now538=Date.parse('2026-12-04T20:00:00Z');
function fixture538({outcome='DEFINITIVELY_NOT_ACCEPTED',sourcePatch={},outcomePatch={},age=3000,noReceipt=false}={}){
 const job={sourceApp:'icamp',tenantDigest:'a'.repeat(64),noticeDigest:'b'.repeat(64),recipientDigest:'c'.repeat(64),version:2,contentDigest:'d'.repeat(64)};
 const routes=[{id:'provider_primary',channel:'sms',pin:pin538(a538),publicKeyPem:pem538(a538)},{id:'provider_backup',channel:'email',pin:pin538(b538),publicKeyPem:pem538(b538)}];
 const policy={sourceApp:job.sourceApp,tenantDigest:job.tenantDigest,sourcePin:pin538(src538),sourcePublicKeyPem:pem538(src538),maxAttempts:2,routes};
 const attempt={intentDigest:dig538(job),providerId:routes[0].id,channel:'sms',attempt:1,attemptDigest:'e'.repeat(64),startedAtMs:now538-age-100};
 const p={schema:'rosevear.comms.ql538.provider-outcome.v1',intentDigest:attempt.intentDigest,providerId:attempt.providerId,channel:attempt.channel,attempt:1,attemptDigest:attempt.attemptDigest,outcome,receiptDigest:'f'.repeat(64),observedAtMs:now538-age,expiresAtMs:now538+30000,customerDataIncluded:false,authorityTransfer:false,...outcomePatch};
 return {job,policy,now:()=>now538,readAttempts:async()=>[{...attempt,outcomePacket:noReceipt?null:packet538(p,a538)}],
 readSource:async input=>packet538({schema:'rosevear.comms.ql538.source-route-review.v1',...input,currentVersion:2,consent:'SERVICE_ALLOWED',noticeState:'ACTIVE',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...sourcePatch},src538)};
}
test('QL538 definitive signed rejection plus fresh alternate-channel consent permits review only',async()=>{
 const r=await ql538ReviewFailover(fixture538());
 assert.equal(r.state,'APPROVED_ROUTE_REVIEW_ONLY',JSON.stringify(r));assert.equal(r.providerId,'provider_backup');assert.equal(r.channel,'email');assert.equal(r.canSend,false);
});
test('QL538 unknown or interrupted provider response never falls back; recovered receipt stops retry',async()=>{
 for(const a of [fixture538({outcome:'UNKNOWN'}),fixture538({noReceipt:true})]){
  a.readSource=async()=>{throw Error('must not read alternate channel')};
  assert.equal((await ql538ReviewFailover(a)).reason,'AMBIGUOUS_PRIOR_ATTEMPT_RECONCILE_FIRST');
 }
 const r=await ql538ReviewFailover(fixture538({outcome:'ACCEPTED'}));
 assert.equal(r.state,'ORIGINAL_RECEIPT_REVIEW_ONLY');assert.equal(r.canSend,false);
});
test('QL538 backoff, exhausted budget, stale version, opt-out and cross-scope proof fail closed',async()=>{
 assert.equal((await ql538ReviewFailover(fixture538({age:100}))).reason,'BOUNDED_BACKOFF');
 const a=fixture538();a.policy.maxAttempts=1;assert.equal((await ql538ReviewFailover(a)).reason,'RETRY_BUDGET_EXHAUSTED');
 for(const patch of [{consent:'OPTED_OUT'},{noticeState:'CANCELLED'},{currentVersion:3},{channel:'sms'},{intentDigest:'0'.repeat(64)},{expiresAtMs:now538-1}]){
  assert.equal((await ql538ReviewFailover(fixture538({sourcePatch:patch}))).state,'HOLD');
 }
 assert.equal((await ql538ReviewFailover(fixture538({outcomePatch:{attemptDigest:'0'.repeat(64)}}))).state,'HOLD');
});


import {openQl539Workbench} from './ql539-dead-letter-workbench.mjs';
import {mkdtempSync as temp539,rmSync as rm539,appendFileSync as append539} from 'node:fs';
import {tmpdir as tmp539} from 'node:os';
import {join as join539} from 'node:path';
const roles539=['incident','operator','provider','consumer','reply','reviewer'];
const acts539={OPEN:['incident','INCIDENT'],ASSIGN:['operator','ASSIGNMENT'],RETRY_REVIEW:['operator','RETRY_REVIEW'],PROVIDER_ACCEPTED:['provider','PROVIDER_ACCEPTED'],PROVIDER_DELIVERED:['provider','PROVIDER_DELIVERED'],CONSUMER_ACK:['consumer','CONSUMER_ACK'],HUMAN_REPLY:['reply','HUMAN_REPLY'],RESOLVE:['reviewer','INDEPENDENT_RESOLUTION']};
function fixture539(){
 const dir=temp539(join539(tmp539(),'ql539-')),keys=Object.fromEntries(roles539.map(r=>[r,key538()]));
 const trust=Object.fromEntries(roles539.map(r=>[r,{actorId:'actor_'+r,pin:pin538(keys[r]),publicKeyPem:pem538(keys[r])}]));
 const args={directory:dir,tenantDigest:'a'.repeat(64),trust,now:()=>now538};
 const make=(action,prior=null,patch={},signRole)=>{const [role,kind]=acts539[action];return packet538({schema:'rosevear.comms.ql539.exception.v1',tenantDigest:args.tenantDigest,incidentDigest:'b'.repeat(64),caseId:'case_539_001',intentDigest:'c'.repeat(64),sequence:prior?prior.sequence+1:1,previousDigest:prior?.lastDigest??null,action,actorId:trust[role].actorId,assigneeId:action==='OPEN'?null:'operator_001',retryBudget:1,evidenceKind:kind,evidenceDigest:dig538(action),issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},keys[signRole??role]);};
 return {dir,args,make};
}
test('QL539 durable assignment, bounded review and independently signed ACK resolution survive reopen',()=>{
 const f=fixture539();try{
 if(process.platform==='win32'){assert.throws(()=>openQl539Workbench(f.args),/WINDOWS_ACL/);return}
 let w=openQl539Workbench(f.args);const open=f.make('OPEN');let r=w.record(open);assert.equal(r.state,'RECORDED_REVIEW_ONLY');
 assert.equal(w.record(open).state,'HOLD');r=w.record(f.make('ASSIGN',r.case));assert.equal(r.case.assigneeId,'operator_001');
 r=w.record(f.make('RETRY_REVIEW',r.case));assert.equal(r.case.retryReviews,1);assert.equal(w.record(f.make('RETRY_REVIEW',r.case)).state,'HOLD');
 r=w.record(f.make('PROVIDER_ACCEPTED',r.case));r=w.record(f.make('PROVIDER_DELIVERED',r.case));
 assert.equal(r.case.consumerAck,false);assert.equal(w.record(f.make('RESOLVE',r.case)).state,'HOLD');
 r=w.record(f.make('HUMAN_REPLY',r.case));assert.equal(r.case.humanReply,true);assert.equal(r.case.consumerAck,false);
 assert.equal(w.record(f.make('CONSUMER_ACK',r.case,{},'provider')).state,'HOLD');
 r=w.record(f.make('CONSUMER_ACK',r.case));r=w.record(f.make('RESOLVE',r.case));assert.equal(r.case.resolved,true);assert.equal(r.canSend,false);
 w=openQl539Workbench(f.args);assert.equal(w.list().cases[0].resolved,true);assert.equal(w.record(f.make('ASSIGN',r.case)).state,'HOLD');
 }finally{rm539(f.dir,{recursive:true,force:true})}
});
test('QL539 rejects cross-tenant, stale, wrong signer, duplicate linkage and damaged custody',()=>{
 const f=fixture539();try{if(process.platform==='win32')return;
 const w=openQl539Workbench(f.args);
 for(const [patch,role] of [[{tenantDigest:'f'.repeat(64)},undefined],[{expiresAtMs:now538-1},undefined],[{},'operator']])assert.equal(w.record(f.make('OPEN',null,patch,role)).state,'HOLD');
 const r=w.record(f.make('OPEN'));assert.equal(r.state,'RECORDED_REVIEW_ONLY');
 assert.equal(w.record(f.make('OPEN',null,{caseId:'case_539_002'})).state,'HOLD');
 assert.equal(w.record(f.make('ASSIGN',r.case,{previousDigest:'f'.repeat(64)})).state,'HOLD');
 append539(join539(f.dir,f.args.tenantDigest+'.ndjson'),'truncated');assert.equal(w.list().state,'HOLD');assert.equal(w.record(f.make('ASSIGN',r.case)).state,'HOLD');
 }finally{rm539(f.dir,{recursive:true,force:true})}
});
