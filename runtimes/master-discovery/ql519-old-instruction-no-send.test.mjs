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


import {ql540ReadCustomerContext} from './ql540-customer-context.mjs';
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
test('QL540 reads four separate source-owned contexts with explicit delivery claims and work versions only',async()=>{
 for(const app of ['icamp','yw','devilndove','rosiedazzlers']){
  const f=fixture540(app);const r=await ql540ReadCustomerContext(f.args);
  assert.equal(r.state,'SOURCE_CONTEXT_READ_ONLY',JSON.stringify(r));assert.equal(r.sourceApp,app);assert.equal(r.conversations[0].events[0].kind,'PROVIDER_DELIVERED_CLAIM');assert.equal(r.work[0].version,2);assert.equal(r.identityLinked,false);assert.equal(r.canSend,false);assert.equal(r.customerWrites,false);
 }
});
test('QL540 wrong tenant, contact, role, signer or expired grant never reads source',async()=>{
 for(const patch of [{tenantDigest:'0'.repeat(64)},{contactRef:'0'.repeat(64)},{role:'guest'},{expiresAtMs:now538-1},{permission:'SEND'}]){
  const f=fixture540();let reads=0;const r=await ql540ReadCustomerContext({...f.args,grant:packet538({...f.g,...patch},f.access),readCurrent:async()=>{reads++;}});assert.equal(r.state,'HOLD');assert.equal(reads,0);
 }
 const f=fixture540();assert.equal((await ql540ReadCustomerContext({...f.args,grant:packet538(f.g,f.source)})).state,'HOLD');
});
test('QL540 rejects replay, cross-brand content, unapproved fields, duplicate threads and invalid work types',async()=>{
 const cases=[{challenge:'0'.repeat(64)},{sourceApp:'yw'},{tenantDigest:'0'.repeat(64)},{contactRef:'0'.repeat(64)},{sourceRevision:'b'.repeat(40)},{customerDataIncluded:true},{name:'unapproved'},{work:[{workRef:'1'.repeat(64),kind:'DETAIL_JOB',status:'CONFIRMED',version:1,updatedAtMs:now538}]},{conversations:[{threadRef:'e'.repeat(64),channel:'sms',events:[]},{threadRef:'e'.repeat(64),channel:'email',events:[]}]}];
 for(const patch of cases){const f=fixture540();const r=await ql540ReadCustomerContext({...f.args,readCurrent:async({challenge})=>f.response(challenge,patch)});assert.equal(r.state,'HOLD');assert.deepEqual(r.work,[]);assert.deepEqual(r.conversations,[]);}
 const f=fixture540();let saved;const adapter=async({challenge})=>saved??(saved=f.response(challenge));assert.equal((await ql540ReadCustomerContext({...f.args,readCurrent:adapter})).state,'SOURCE_CONTEXT_READ_ONLY');assert.equal((await ql540ReadCustomerContext({...f.args,readCurrent:adapter})).state,'HOLD');
});


import {ql542ReadContinuity} from './ql542-omnichannel-continuity.mjs';
function fixture542(app='icamp'){
 const f=fixture540(app),sms=key538(),email=key538(),voice=key538(),web=key538();
 const channels=['sms','email','voice','web'],keys=[sms,email,voice,web];
 const refs=channels.map((channel,i)=>({channel,threadRef:String(i+4).repeat(64),conversationRef:'9'.repeat(64),recipientRef:'8'.repeat(64),providerAccountRef:String(i+1).repeat(64)}));
 const providerPins=refs.map((r,i)=>({sourceApp:app,tenantDigest:f.args.scope.tenantDigest,channel:r.channel,providerAccountRef:r.providerAccountRef,pin:pin538(keys[i]),publicKeyPem:pem538(keys[i])}));
 const event=(i,patch={},key=keys[i])=>packet538({schema:'rosevear.comms.ql542.provider-event.v1',sourceApp:app,tenantDigest:f.args.scope.tenantDigest,providerAccountRef:refs[i].providerAccountRef,channel:refs[i].channel,providerEventRef:String(i+1).repeat(64),threadRef:refs[i].threadRef,recipientRef:refs[i].recipientRef,messageRef:'a'.repeat(64),version:i===0?1:2,kind:i===0?'INBOUND_REPLY':i===2?'CALL_COMPLETED_CLAIM':'INBOUND_INQUIRY',occurredAtMs:now538-200+i,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const readCurrent=async({challenge})=>f.response(challenge,{conversations:refs.map(r=>({threadRef:r.threadRef,channel:r.channel,events:[]}))});
 const snapshot=(input,patch={})=>{const {grant,...scope}=input;return packet538({schema:'rosevear.comms.ql542.continuity.v1',...scope,sourceRevision:f.args.policy.sourceRevision,bindings:refs,events:refs.map((_,i)=>event(i)),issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{...f.args,readCurrent,providerPins,readContinuity:async input=>snapshot(input)},refs,event,snapshot,keys};
}
test('QL542 independently signed four-channel claims only join source-approved same-recipient conversations',async()=>{
 for(const app of ['icamp','yw','devilndove','rosiedazzlers']){
  const f=fixture542(app),r=await ql542ReadContinuity(f.args);
  assert.equal(r.state,'CONTINUITY_REVIEW_ONLY',JSON.stringify(r));assert.equal(r.conversations.length,1);assert.equal(r.conversations[0].events.length,4);assert.deepEqual(r.conversations[0].channels,['email','sms','voice','web']);assert.equal(r.conversations[0].events[0].newerObservedVersionNeedsReview,true);assert.equal(r.canSend,false);assert.equal(r.humanReplyVerified,false);assert.equal(r.durableReplayVerified,false);
 }
});
test('QL542 collapses exact repeats and quarantines conflicting IDs or unknown recipients/signers',async()=>{
 const f=fixture542(),a=f.event(0),b=f.event(1),c=f.event(2),d=f.event(3);
 const r=await ql542ReadContinuity({...f.args,readContinuity:async input=>f.snapshot(input,{events:[a,a,b,f.event(1,{version:3}),f.event(2,{recipientRef:'0'.repeat(64)}),f.event(3,{},f.keys[0])]})});
 assert.equal(r.state,'CONTINUITY_REVIEW_ONLY');assert.equal(r.conversations[0].events.length,1);assert.equal(r.review.length,4);assert.ok(r.review.some(x=>x.reason==='EXACT_DUPLICATE_COLLAPSED'&&x.count===2));assert.ok(r.review.some(x=>x.reason==='CONFLICTING_PROVIDER_EVENT'));assert.equal(r.review.filter(x=>x.reason==='UNVERIFIED_PROVIDER_OR_RECIPIENT_MAPPING').length,2);
});
test('QL542 rejects foreign scope, replay, recipient conflicts, expired context and arbitrary fields',async()=>{
 const f=fixture542();
 for(const patch of [{tenantDigest:'f'.repeat(64)},{challenge:'0'.repeat(64)},{contextDigest:'0'.repeat(64)},{expiresAtMs:now538-1},{bindings:[...f.refs.slice(0,3),{...f.refs[3],recipientRef:'0'.repeat(64)}]},{events:[f.event(0,{tenantDigest:'f'.repeat(64)})]},{events:[f.event(0,{messageBody:'not allowed'})]}]){
  const r=await ql542ReadContinuity({...f.args,readContinuity:async input=>f.snapshot(input,patch)});assert.equal(r.state,'HOLD');assert.deepEqual(r.conversations,[]);
 }
 let prior;const readContinuity=async input=>prior??(prior=f.snapshot(input));
 assert.equal((await ql542ReadContinuity({...f.args,readContinuity})).state,'CONTINUITY_REVIEW_ONLY');assert.equal((await ql542ReadContinuity({...f.args,readContinuity})).state,'HOLD');
});


import {ql543DraftReply} from './ql543-source-grounded-drafting.mjs';
function fixture543(app='icamp'){
 const f=fixture540(app),reviewer=key538();
 const request={threadRef:'e'.repeat(64),workRef:'1'.repeat(64),workVersion:2};
 const authorize=(input,patch={},key=f.source)=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql543.disclosure.v1',...data,sourceRevision:f.args.policy.sourceRevision,disclosure:'STATUS_ONLY_REPLY_DRAFT',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key)};
 const reviewPolicy={sourceApp:app,tenantDigest:f.args.scope.tenantDigest,operatorDigest:f.args.scope.operatorDigest,pin:pin538(reviewer),publicKeyPem:pem538(reviewer)};
 const review=(input,patch={},key=reviewer)=>packet538({schema:'rosevear.comms.ql543.human-review.v1',...f.args.scope,draftDigest:input.draftDigest,challenge:input.challenge,decision:'APPROVE_DRAFT',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{...f.args,request,authorizeDisclosure:async input=>authorize(input),selectTone:async()=>({tone:'WARM'})},f,authorize,review,reviewPolicy};
}
test('QL543 drafts only the selected current work status for four isolated businesses and cites source version',async()=>{
 for(const app of ['icamp','yw','devilndove','rosiedazzlers']){
  const f=fixture543(app);let seen;
  const r=await ql543DraftReply({...f.args,selectTone:async input=>{seen=input;return {tone:'BRIEF'}}});
  assert.equal(r.state,'DRAFT_REVIEW_REQUIRED',JSON.stringify(r));assert.deepEqual(Object.keys(seen).sort(),['allowedTones','status','task','workKind']);assert.equal(r.draft.citations[0].sourceApp,app);assert.equal(r.draft.citations[0].recordVersion,2);assert.match(r.draft.text,/confirmed/);assert.equal(r.canSend,false);assert.equal(r.humanApprovalVerified,false);
 }
});
test('QL543 denies stale work, unknown status, foreign disclosure, replay and ungrounded model text',async()=>{
 const f=fixture543();
 for(const patch of [{workVersion:1},{threadRef:'0'.repeat(64)}]){
  const r=await ql543DraftReply({...f.args,request:{...f.args.request,...patch},selectTone:async()=>{throw Error('must not call model')}});assert.equal(r.state,'HOLD');
 }
 for(const patch of [{tenantDigest:'0'.repeat(64)},{workRef:'0'.repeat(64)},{challenge:'0'.repeat(64)},{disclosure:'SEND'},{expiresAtMs:now538-1}]){
  assert.equal((await ql543DraftReply({...f.args,authorizeDisclosure:async input=>f.authorize(input,patch)})).state,'HOLD');
 }
 for(const selection of [{tone:'WARM',text:'invented price'},{tone:'FREEFORM'},'free text']){
  assert.equal((await ql543DraftReply({...f.args,selectTone:async()=>selection})).state,'HOLD');
 }
 let prior;const authorizeDisclosure=async input=>prior??(prior=f.authorize(input));
 assert.equal((await ql543DraftReply({...f.args,authorizeDisclosure})).state,'DRAFT_REVIEW_REQUIRED');assert.equal((await ql543DraftReply({...f.args,authorizeDisclosure})).state,'HOLD');
});
test('QL543 exact independent signed human review never grants dispatch and rejects altered/replayed decisions',async()=>{
 const f=fixture543(),args={...f.args,reviewPolicy:f.reviewPolicy};
 const r=await ql543DraftReply({...args,reviewDraft:async input=>f.review(input)});assert.equal(r.state,'HUMAN_REVIEWED_DRAFT_ONLY',JSON.stringify(r));assert.equal(r.humanApprovalVerified,true);assert.equal(r.canSend,false);assert.equal(r.dispatchAuthorized,false);
 assert.equal((await ql543DraftReply({...args,reviewDraft:async input=>f.review(input,{decision:'REJECT_DRAFT'})})).state,'DRAFT_REJECTED');
 for(const patch of [{draftDigest:'0'.repeat(64)},{challenge:'0'.repeat(64)},{operatorDigest:'0'.repeat(64)},{expiresAtMs:now538-1}]){
  assert.equal((await ql543DraftReply({...args,reviewDraft:async input=>f.review(input,patch)})).state,'HOLD');
 }
 assert.equal((await ql543DraftReply({...args,reviewDraft:async input=>f.review(input,{},f.f.source)})).state,'HOLD');
 let saved;const reviewDraft=async input=>saved??(saved=f.review(input));
 assert.equal((await ql543DraftReply({...args,reviewDraft})).state,'HUMAN_REVIEWED_DRAFT_ONLY');assert.equal((await ql543DraftReply({...args,reviewDraft})).state,'HOLD');
});


import {ql544ReviewDecision} from './ql544-customer-decision-tracking.mjs';
function fixture544(app='icamp'){
 const f=fixture540(app),key=key538();
 const request={threadRef:'e'.repeat(64),workRef:'1'.repeat(64),workVersion:2,offerRef:'2'.repeat(64),offerVersion:3};
 const offerDigest='3'.repeat(64);
 const decision=(patch={},signer=key)=>packet538({schema:'rosevear.comms.ql544.customer-action.v1',sourceApp:app,tenantDigest:f.args.scope.tenantDigest,contactRef:f.args.scope.contactRef,...request,offerDigest,decisionRef:'4'.repeat(64),decision:'APPROVE',authentication:'AUTHENTICATED_CUSTOMER_ACTION',decidedAtMs:now538-100,customerDataIncluded:false,authorityTransfer:false,...patch},signer);
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql544.source-decision.v1',...data,offerDigest,offerKind:app==='icamp'?'ADD_ON':'QUOTE',offerState:'OPEN',offerIssuedAtMs:now538-500,offerExpiresAtMs:now538+20000,sourceRevision:f.args.policy.sourceRevision,decisionPacket:decision(),sourceDisposition:'PENDING_REVIEW',committedDecisionDigest:null,committedReceiptRef:null,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 const decisionPolicy={sourceApp:app,tenantDigest:f.args.scope.tenantDigest,pin:pin538(key),publicKeyPem:pem538(key)};
 return {args:{...f.args,request,decisionPolicy,readDecision:async input=>snapshot(input)},f,decision,snapshot};
}
test('QL544 explicit decision stays pending until owning source claims matching committed receipt',async()=>{
 for(const app of ['icamp','yw','rosiedazzlers','devilndove']){
  const f=fixture544(app),pending=await ql544ReviewDecision(f.args);
  assert.equal(pending.state,'CUSTOMER_DECISION_PENDING_SOURCE_REVIEW',JSON.stringify(pending));assert.equal(pending.sourceDecisionClaim,'APPROVE');assert.equal(pending.customerWrites,false);assert.equal(pending.canSend,false);
  const d=f.decision(),r=await ql544ReviewDecision({...f.args,readDecision:async input=>f.snapshot(input,{decisionPacket:d,offerState:'ACCEPTED',sourceDisposition:'COMMITTED_APPROVAL',committedDecisionDigest:dig538(d),committedReceiptRef:'5'.repeat(64)})});assert.equal(r.state,'SOURCE_COMMITTED_DECISION_CLAIM',JSON.stringify(r));assert.equal(r.fieldCertified,false);assert.equal(r.financialWrites,false);
  const no=await ql544ReviewDecision({...f.args,readDecision:async input=>f.snapshot(input,{decisionPacket:null,sourceDisposition:'NONE'})});assert.equal(no.state,'NO_EXPLICIT_DECISION');assert.equal(no.sourceDecisionClaim,null);
 }
});
test('QL544 decline, requested changes, stale offers and missing committed proof remain distinct',async()=>{
 const f=fixture544();
 for(const decision of ['DECLINE','REQUEST_CHANGE']){
  const r=await ql544ReviewDecision({...f.args,readDecision:async input=>f.snapshot(input,{decisionPacket:f.decision({decision})})});assert.equal(r.state,'CUSTOMER_DECISION_PENDING_SOURCE_REVIEW');assert.equal(r.sourceDecisionClaim,decision);
 }
 for(const offerState of ['SUPERSEDED','CANCELLED','EXPIRED']){
  const r=await ql544ReviewDecision({...f.args,readDecision:async input=>f.snapshot(input,{offerState})});assert.equal(r.state,'OBSOLETE_DECISION_REVIEW');assert.equal(r.sourceDecisionClaim,null);
 }
 for(const patch of [{offerState:'ACCEPTED'},{sourceDisposition:'COMMITTED_APPROVAL',decisionPacket:null},{sourceDisposition:'COMMITTED_APPROVAL',offerState:'ACCEPTED',committedDecisionDigest:'0'.repeat(64),committedReceiptRef:'5'.repeat(64)}]){
  assert.equal((await ql544ReviewDecision({...f.args,readDecision:async input=>f.snapshot(input,patch)})).state,'HOLD');
 }
});
test('QL544 rejects delivery as consent, wrong signer, foreign offer, replay and arbitrary fields',async()=>{
 const f=fixture544();
 for(const patch of [{authentication:'PROVIDER_DELIVERED'},{offerVersion:2},{tenantDigest:'0'.repeat(64)},{decidedAtMs:now538-1000},{decision:'DELIVERED'},{text:'not permitted'}]){
  assert.equal((await ql544ReviewDecision({...f.args,readDecision:async input=>f.snapshot(input,{decisionPacket:f.decision(patch)})})).state,'HOLD');
 }
 for(const patch of [{challenge:'0'.repeat(64)},{contextDigest:'0'.repeat(64)},{offerVersion:4},{expiresAtMs:now538-1},{decisionPacket:f.decision({},f.f.source)}]){
  assert.equal((await ql544ReviewDecision({...f.args,readDecision:async input=>f.snapshot(input,patch)})).state,'HOLD');
 }
 let saved;const readDecision=async input=>saved??(saved=f.snapshot(input));assert.equal((await ql544ReviewDecision({...f.args,readDecision})).state,'CUSTOMER_DECISION_PENDING_SOURCE_REVIEW');assert.equal((await ql544ReviewDecision({...f.args,readDecision})).state,'HOLD');
});


import {ql545ReviewStayNotice} from './ql545-icamp-stay-notices.mjs';
function fixture545(){
 const f=fixture540('icamp'),guest=key538();
 const request={threadRef:'e'.repeat(64),stayRef:'1'.repeat(64),stayVersion:2,noticeRef:'2'.repeat(64),noticeVersion:1,contentDigest:'3'.repeat(64)};
 const reply=(patch={},key=guest)=>packet538({schema:'rosevear.comms.ql545.guest-action.v1',sourceApp:'icamp',tenantDigest:f.args.scope.tenantDigest,contactRef:f.args.scope.contactRef,threadRef:request.threadRef,stayRef:request.stayRef,noticeRef:request.noticeRef,noticeVersion:request.noticeVersion,contentDigest:request.contentDigest,replyRef:'4'.repeat(64),action:'REQUEST_CHANGE',authentication:'AUTHENTICATED_GUEST_ACTION',occurredAtMs:now538-10,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql545.stay-notice.v1',...data,sourceRevision:f.args.policy.sourceRevision,kind:'ARRIVAL_CHANGE',currentNoticeVersion:1,currentContentDigest:request.contentDigest,stayState:'CONFIRMED',itemState:'OPEN',staffState:'REVIEWED',consent:'SERVICE_ALLOWED',transport:'AVAILABLE',replyPacket:null,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{...f.args,request,replyPolicy:{sourceApp:'icamp',tenantDigest:f.args.scope.tenantDigest,pin:pin538(guest),publicKeyPem:pem538(guest)},readNotice:async input=>snapshot(input)},snapshot,reply,f};
}
test('QL545 distinguishes arrival, maintenance, paid delivery, staff updates and departure without folio or access writes',async()=>{
 const f=fixture545();
 for(const patch of [{},{kind:'SITE_FAULT',itemState:'IN_PROGRESS',stayState:'CHECKED_IN'},{kind:'PAID_DELIVERY',itemState:'CONFIRMED',stayState:'CHECKED_IN'},{kind:'STAFF_UPDATE'},{kind:'DEPARTURE_REMINDER',stayState:'CHECKED_IN'}]){
  const r=await ql545ReviewStayNotice({...f.args,readNotice:async input=>f.snapshot(input,patch)});assert.equal(r.state,'CURRENT_STAY_NOTICE_REVIEW_ONLY',JSON.stringify(r));assert.equal(r.folioWrites,false);assert.equal(r.gateAccessAuthorized,false);assert.equal(r.canSend,false);
 }
 const r=await ql545ReviewStayNotice({...f.args,readNotice:async input=>f.snapshot(input,{kind:'PAID_DELIVERY',itemState:'CANCELLED'})});assert.equal(r.state,'OBSOLETE_NOTICE_REVIEW');
});
test('QL545 requires fresh source on outage recovery, suppresses obsolete arrival instructions and marks older guest replies',async()=>{
 const f=fixture545();
 const read=patch=>ql545ReviewStayNotice({...f.args,readNotice:async input=>f.snapshot(input,patch)});
 assert.equal((await read({transport:'OUTAGE'})).state,'TRANSPORT_HOLD_RECHECK_CURRENT_SOURCE');
 const r=await read({currentNoticeVersion:2,currentContentDigest:'5'.repeat(64),replyPacket:f.reply()});
 assert.equal(r.state,'OBSOLETE_NOTICE_REVIEW');assert.equal(r.replyState,'OLDER_VERSION_STAFF_REVIEW');
 assert.equal((await read({consent:'OPTED_OUT'})).state,'CONSENT_HOLD');
 assert.equal((await read({stayState:'CHECKED_OUT'})).state,'STAY_PHASE_REVIEW');
 assert.equal((await read({replyPacket:f.reply()})).replyState,'GUEST_ACTION_CLAIM_REVIEW');
});
test('QL545 rejects wrong source, stale scope, conflicting content, provider-only reply and replay',async()=>{
 const f=fixture545();
 for(const patch of [{kind:'SITE_FAULT',itemState:'FULFILLED'},{currentContentDigest:'0'.repeat(64)},{tenantDigest:'0'.repeat(64)},{challenge:'0'.repeat(64)},{replyPacket:f.reply({authentication:'PROVIDER_DELIVERED'})},{replyPacket:f.reply({noticeVersion:2})},{replyPacket:f.reply({},f.f.source)}]){
  assert.equal((await ql545ReviewStayNotice({...f.args,readNotice:async input=>f.snapshot(input,patch)})).state,'HOLD');
 }
 let prior;const readNotice=async input=>prior??(prior=f.snapshot(input));
 assert.equal((await ql545ReviewStayNotice({...f.args,readNotice})).state,'CURRENT_STAY_NOTICE_REVIEW_ONLY');assert.equal((await ql545ReviewStayNotice({...f.args,readNotice})).state,'HOLD');
 assert.equal((await ql545ReviewStayNotice({...f.args,scope:{...f.args.scope,sourceApp:'yw'}})).state,'HOLD');
});


import {ql546ReviewSeasonalNotice} from './ql546-yw-seasonal-notices.mjs';

function fixtureNotice546(app,schema,detail){
 const f=fixture540(app),request={threadRef:'e'.repeat(64),workRef:'1'.repeat(64),workVersion:2,noticeRef:'2'.repeat(64),noticeVersion:1,contentDigest:'3'.repeat(64)};
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema,...data,sourceRevision:f.args.policy.sourceRevision,currentNoticeVersion:1,currentContentDigest:request.contentDigest,noticeState:'ACTIVE',consent:'SERVICE_ALLOWED',transport:'AVAILABLE',detail,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{...f.args,request,readNotice:async input=>snapshot(input)},snapshot,detail};
}

test('QL546 current weather, snow route, no-work revisions and offline recovery stay source-owned',async()=>{
 const f=fixtureNotice546('yw','rosevear.comms.ql546.seasonal-notice.v1',{kind:'SNOW_ROUTE_STATUS',dispatchState:'PLANNED',weatherState:'CURRENT_OBSERVATION',weatherObservedAtMs:now538-1000,zoneState:'CLEAR',noticeZoneVersion:1,currentZoneVersion:1,offlineState:'ONLINE'});
 const read=(detail={},patch={})=>ql546ReviewSeasonalNotice({...f.args,readNotice:async input=>f.snapshot(input,{detail:{...f.detail,...detail},...patch})});
 const current=await read();assert.equal(current.state,'CURRENT_SEASONAL_NOTICE_REVIEW_ONLY',JSON.stringify(current));assert.equal(current.dispatchAuthorized,false);assert.equal(current.financialWrites,false);assert.equal(current.canSend,false);
 for(const [detail,state] of [[{weatherState:'DELAY_REQUIRED'},'DELAY_NOTICE_REVIEW_ONLY'],[{zoneState:'RESTRICTED'},'NO_WORK_ZONE_NOTICE_REVIEW_ONLY'],[{currentZoneVersion:2},'OBSOLETE_DISPATCH_REVIEW'],[{offlineState:'PENDING_RECONCILIATION'},'OFFLINE_RECONCILIATION_REQUIRED'],[{weatherObservedAtMs:now538-7*3600000},'WEATHER_EVIDENCE_REVIEW_REQUIRED']])assert.equal((await read(detail)).state,state);
 assert.equal((await read({},{transport:'OUTAGE'})).state,'TRANSPORT_HOLD_RECHECK_CURRENT_SOURCE');assert.equal((await read({},{currentNoticeVersion:2})).state,'OBSOLETE_NOTICE_REVIEW');
 assert.equal((await read({},{tenantDigest:'0'.repeat(64)})).state,'HOLD');assert.equal((await read({price:100})).state,'HOLD');
 let saved;const readNotice=async input=>saved??(saved=f.snapshot(input));assert.equal((await ql546ReviewSeasonalNotice({...f.args,readNotice})).state,'CURRENT_SEASONAL_NOTICE_REVIEW_ONLY');assert.equal((await ql546ReviewSeasonalNotice({...f.args,readNotice})).state,'HOLD');
});


import {ql547ReviewDetailingNotice} from './ql547-rosie-detailing-notices.mjs';
test('QL547 booking readiness, current window and priority, private handover and deferred follow-up remain distinct',async()=>{
 const f=fixtureNotice546('rosiedazzlers','rosevear.comms.ql547.detailing-notice.v1',{kind:'BOOKING_READINESS',bookingState:'CONFIRMED',water:'AVAILABLE',power:'AVAILABLE',driveway:'AVAILABLE',noticeWindowVersion:1,currentWindowVersion:1,noticePriorityVersion:1,currentPriorityVersion:1,handoverState:'NOT_PREPARED',noticeReportRef:null,currentReportRef:null,followUpState:'NONE'});
 const read=(detail={},patch={})=>ql547ReviewDetailingNotice({...f.args,readNotice:async input=>f.snapshot(input,{detail:{...f.detail,...detail},...patch})});
 const a=await read();assert.equal(a.state,'CURRENT_BOOKING_NOTICE_REVIEW_ONLY',JSON.stringify(a));assert.equal(a.canSend,false);assert.equal(a.financialWrites,false);assert.equal(a.customerWrites,false);
 for(const [detail,state] of [[{water:'UNKNOWN'},'SITE_READINESS_REVIEW_REQUIRED'],[{power:'UNAVAILABLE'},'SITE_READINESS_REVIEW_REQUIRED'],[{currentWindowVersion:2},'OBSOLETE_BOOKING_NOTICE_REVIEW'],[{currentPriorityVersion:2},'OBSOLETE_BOOKING_NOTICE_REVIEW'],[{kind:'DEFERRED_FOLLOW_UP',followUpState:'REQUESTED'},'DEFERRED_FOLLOW_UP_REVIEW_ONLY'],[{kind:'PRIVATE_HANDOVER'},'PRIVATE_HANDOVER_NOT_READY'],[{kind:'PRIVATE_HANDOVER',bookingState:'COMPLETE',handoverState:'CURRENT',noticeReportRef:'5'.repeat(64),currentReportRef:'5'.repeat(64)},'PRIVATE_HANDOVER_SOURCE_LINK_REVIEW_ONLY'],[{kind:'PRIVATE_HANDOVER',handoverState:'WITHDRAWN'},'OBSOLETE_HANDOVER_REVIEW'],[{kind:'PRIVATE_HANDOVER',noticeReportRef:'5'.repeat(64),currentReportRef:'6'.repeat(64)},'OBSOLETE_HANDOVER_REVIEW']])assert.equal((await read(detail)).state,state);
 assert.equal((await read({privateUrl:'unapproved'})).state,'HOLD');assert.equal((await read({},{consent:'OPTED_OUT'})).state,'CONSENT_HOLD');assert.equal((await read({},{sourceApp:'yw'})).state,'HOLD');
 let saved;const readNotice=async input=>saved??(saved=f.snapshot(input));assert.equal((await ql547ReviewDetailingNotice({...f.args,readNotice})).state,'CURRENT_BOOKING_NOTICE_REVIEW_ONLY');assert.equal((await ql547ReviewDetailingNotice({...f.args,readNotice})).state,'HOLD');
});


import {ql548ReviewWorkshopNotice} from './ql548-devilndove-workshop-notices.mjs';
test('QL548 proof changes, workshop progress, shipment, pickup and repair review are source-owned',async()=>{
 const f=fixtureNotice546('devilndove','rosevear.comms.ql548.workshop-notice.v1',{kind:'CUSTOMER_PROGRESS',orderState:'IN_PROGRESS',noticeProofVersion:1,currentProofVersion:1,proofState:'APPROVED',internalApproval:'APPROVED',progressStage:'PRODUCTION_IN_PROGRESS',progressEvidence:'SOURCE_APPROVED_WORKSHOP_RECORD',customerVisibleApproved:true,noticeProgressVersion:1,currentProgressVersion:1,fulfillmentEvidence:'NONE',repairState:'NONE'});
 const read=(detail={},patch={})=>ql548ReviewWorkshopNotice({...f.args,readNotice:async input=>f.snapshot(input,{detail:{...f.detail,...detail},...patch})});
 const current=await read();assert.equal(current.state,'CURRENT_WORKSHOP_PROGRESS_REVIEW_ONLY',JSON.stringify(current));assert.equal(current.canSend,false);assert.equal(current.financialWrites,false);assert.equal(current.fieldCertified,false);
 const cases=[
 [{kind:'DESIGN_PROOF',proofState:'CHANGES_REQUESTED'},'DESIGN_PROOF_RESPONSE_REVIEW_ONLY'],
 [{kind:'DESIGN_PROOF',internalApproval:'PENDING'},'PROOF_STATUS_REVIEW_REQUIRED'],
 [{kind:'DESIGN_PROOF'},'PROOF_APPROVAL_REVIEW_ONLY'],
 [{currentProofVersion:2},'OBSOLETE_WORKSHOP_NOTICE_REVIEW'],
 [{currentProgressVersion:2},'OBSOLETE_WORKSHOP_NOTICE_REVIEW'],
 [{customerVisibleApproved:false},'SOURCE_CUSTOMER_DISCLOSURE_REVIEW_REQUIRED'],
 [{progressEvidence:'EQUIPMENT_OBSERVATION_ONLY'},'WORKSHOP_SOURCE_EVIDENCE_REQUIRED'],
 [{progressStage:'COMPLETION_REVIEW',orderState:'COMPLETE',progressEvidence:'EQUIPMENT_OBSERVATION_ONLY'},'WORKSHOP_SOURCE_EVIDENCE_REQUIRED'],
 [{progressStage:'COMPLETION_REVIEW'},'SOURCE_COMPLETION_RECHECK'],
 [{kind:'SHIPPING_UPDATE',fulfillmentEvidence:'PACKING_REVIEW'},'FULFILLMENT_EVIDENCE_REQUIRED'],
 [{kind:'SHIPPING_UPDATE',fulfillmentEvidence:'SOURCE_RECORDED_SHIPPING_RECEIPT'},'SOURCE_FULFILLMENT_RECEIPT_REVIEW_ONLY'],
 [{kind:'PICKUP_UPDATE',fulfillmentEvidence:'SOURCE_RECORDED_PICKUP_RECEIPT'},'SOURCE_FULFILLMENT_RECEIPT_REVIEW_ONLY'],
 [{kind:'SHIPPING_UPDATE',fulfillmentEvidence:'DAMAGE_HOLD'},'FULFILLMENT_EXCEPTION_REVIEW'],
 [{kind:'REPAIR_FOLLOW_UP',repairState:'REQUESTED'},'REPAIR_FOLLOW_UP_REVIEW_ONLY'],
 [{kind:'REPAIR_FOLLOW_UP',repairState:'SOURCE_CONFIRMED_COMPLETE',progressEvidence:'EQUIPMENT_OBSERVATION_ONLY'},'WORKSHOP_SOURCE_EVIDENCE_REQUIRED']
 ];for(const [detail,state] of cases)assert.equal((await read(detail)).state,state);
 assert.equal((await read({privateProofUrl:'unapproved'})).state,'HOLD');
 assert.equal((await read({},{consent:'OPTED_OUT'})).state,'CONSENT_HOLD');
 assert.equal((await read({},{transport:'OUTAGE'})).state,'TRANSPORT_HOLD_RECHECK_CURRENT_SOURCE');
 assert.equal((await read({},{tenantDigest:'0'.repeat(64)})).state,'HOLD');
 let saved;const readNotice=async input=>saved??(saved=f.snapshot(input));
 assert.equal((await ql548ReviewWorkshopNotice({...f.args,readNotice})).state,'CURRENT_WORKSHOP_PROGRESS_REVIEW_ONLY');
 assert.equal((await ql548ReviewWorkshopNotice({...f.args,readNotice})).state,'HOLD');
});


import {ql549ReviewFinancialNotice} from './ql549-financial-notice-review.mjs';
test('QL549 four isolated sources review only approved undisputed reminders and committed financial events',async()=>{
 for(const app of ['icamp','yw','rosiedazzlers','devilndove']){
 const f=fixtureNotice546(app,'rosevear.comms.ql549.financial-notice.v1',{kind:'INVOICE_REMINDER',financialRef:'5'.repeat(64),noticeFinancialVersion:1,currentFinancialVersion:1,financialState:'DUE',disputeState:'UNDISPUTED',lineScope:'ALL_LINES_UNDISPUTED',sourceApproved:true,eventRef:null,eventState:'NONE',noticeCustody:'NOT_RECORDED'});
 const read=(detail={},patch={})=>ql549ReviewFinancialNotice({...f.args,readNotice:async input=>f.snapshot(input,{detail:{...f.detail,...detail},...patch})});
 const a=await read();assert.equal(a.state,'UNDISPUTED_REMINDER_REVIEW_ONLY',JSON.stringify(a));assert.equal(a.canSend,false);assert.equal(a.financialWrites,false);assert.equal(a.durableDedupVerified,false);
 const cases=[
 [{kind:'DEPOSIT_REMINDER'},'UNDISPUTED_REMINDER_REVIEW_ONLY'],
 [{disputeState:'DISPUTED'},'DISPUTED_FINANCIAL_NOTICE_HOLD'],
 [{disputeState:'DISPUTED',lineScope:'APPROVED_UNDISPUTED_ONLY'},'DISPUTED_FINANCIAL_NOTICE_HOLD'],
 [{lineScope:'INCLUDES_DISPUTED'},'DISPUTED_FINANCIAL_NOTICE_HOLD'],
 [{disputeState:'UNKNOWN'},'FINANCIAL_SOURCE_REVIEW_REQUIRED'],
 [{sourceApproved:false},'FINANCIAL_SOURCE_REVIEW_REQUIRED'],
 [{financialState:'PAID'},'NO_CURRENT_BALANCE_REMINDER_REVIEW'],
 [{currentFinancialVersion:2},'OBSOLETE_FINANCIAL_NOTICE_REVIEW'],
 [{noticeCustody:'ALREADY_NOTIFIED'},'DUPLICATE_NOTICE_SUPPRESSED_REVIEW'],
 [{noticeCustody:'IN_FLIGHT'},'NOTICE_CUSTODY_RECONCILIATION_REQUIRED'],
 [{noticeCustody:'CONFLICT'},'NOTICE_CUSTODY_RECONCILIATION_REQUIRED'],
 [{noticeCustody:'UNKNOWN'},'NOTICE_CUSTODY_RECONCILIATION_REQUIRED'],
 [{kind:'PAYMENT_NOTICE',financialState:'PAID'},'COMMITTED_FINANCIAL_EVENT_REQUIRED'],
 [{kind:'PAYMENT_NOTICE',financialState:'PAID',eventRef:'6'.repeat(64),eventState:'SOURCE_COMMITTED'},'SOURCE_FINANCIAL_EVENT_NOTICE_REVIEW_ONLY'],
 [{kind:'REFUND_NOTICE',financialState:'REFUND_PENDING',eventRef:'6'.repeat(64),eventState:'SOURCE_COMMITTED'},'FINANCIAL_EVENT_STATUS_CONFLICT'],
 [{kind:'REFUND_NOTICE',financialState:'REFUNDED',eventRef:'6'.repeat(64),eventState:'SOURCE_COMMITTED'},'SOURCE_FINANCIAL_EVENT_NOTICE_REVIEW_ONLY'],
 [{kind:'DISPUTE_UPDATE',disputeState:'DISPUTED'},'DISPUTE_STATUS_REVIEW_ONLY']
 ];for(const [detail,state] of cases)assert.equal((await read(detail)).state,state);
 assert.equal((await read({cardNumber:'unapproved'})).state,'HOLD');
 assert.equal((await read({amount:100})).state,'HOLD');
 assert.equal((await read({},{consent:'OPTED_OUT'})).state,'CONSENT_HOLD');
 assert.equal((await read({},{transport:'OUTAGE'})).state,'TRANSPORT_HOLD_RECHECK_CURRENT_SOURCE');
 assert.equal((await read({},{tenantDigest:'0'.repeat(64)})).state,'HOLD');
 let saved;const readNotice=async input=>saved??(saved=f.snapshot(input));assert.equal((await ql549ReviewFinancialNotice({...f.args,readNotice})).state,'UNDISPUTED_REMINDER_REVIEW_ONLY');assert.equal((await ql549ReviewFinancialNotice({...f.args,readNotice})).state,'HOLD');
 }
});


import {ql550ReadSupportQueue} from './ql550-support-queue.mjs';
function fixture550(app='icamp',role='SUPERVISOR'){
 const f=fixture540(app),{contactRef,...scope}=f.args.scope;
 const queueIds=['BOOKING','SERVICE'],grantRef='7'.repeat(64);
 const grant=packet538({schema:'rosevear.comms.ql550.queue-grant.v1',...scope,role,queueIds,grantRef,permission:'READ_SUPPORT_QUEUE_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.access);
 const row=(patch={})=>({caseRef:'8'.repeat(64),sourceApp:app,tenantDigest:scope.tenantDigest,queueId:'BOOKING',version:1,state:'OPEN',priority:'NORMAL',openedAtMs:now538-120000,responseDueAtMs:now538-60000,firstResponseAtMs:null,responseEvidenceRef:null,assigneeDigest:scope.operatorDigest,assignedAtMs:now538-100000,assignmentEvidenceRef:'9'.repeat(64),escalationState:'NONE',escalatedAtMs:null,escalationEvidenceRef:null,closedAtMs:null,...patch});
 const snapshot=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql550.queue-snapshot.v1',...data,role,queueIds,grantRef,sourceRevision:f.args.policy.sourceRevision,snapshotVersion:1,cases:[row()],issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 return {args:{scope,policy:f.args.policy,grant,now:()=>now538,readQueue:async input=>snapshot(input)},row,snapshot,f};
}
test('QL550 role-scoped source-owned deadlines, case age, assignments and escalation review for four businesses',async()=>{
 for(const app of ['icamp','yw','rosiedazzlers','devilndove']){
  const f=fixture550(app);
  const rows=[f.row(),f.row({caseRef:'a'.repeat(64),responseDueAtMs:now538+1000,assigneeDigest:null,assignedAtMs:null,assignmentEvidenceRef:null}),f.row({caseRef:'b'.repeat(64),firstResponseAtMs:now538-30000,responseEvidenceRef:'c'.repeat(64),escalationState:'ESCALATED',escalatedAtMs:now538-20000,escalationEvidenceRef:'d'.repeat(64)}),f.row({caseRef:'e'.repeat(64),state:'CLOSED',closedAtMs:now538-1000})];
  const r=await ql550ReadSupportQueue({...f.args,readQueue:async input=>f.snapshot(input,{cases:rows})});
  assert.equal(r.state,'ROLE_SCOPED_SUPPORT_QUEUE_REVIEW_ONLY',JSON.stringify(r));assert.deepEqual(r.counts,{visible:4,open:3,overdue:1,unassigned:1,escalationReview:2,respondedLate:1,closedWithoutResponse:1});assert.equal(r.cases[0].ageSeconds,120);assert.equal(r.canSend,false);assert.equal(r.canAssign,false);assert.equal(r.canEscalate,false);assert.equal(r.completeQueueVerified,false);
 }
});
test('QL550 exact agent assignment, auditor redaction and cross-tenant/queue rejection',async()=>{
 const agent=fixture550('yw','AGENT'),auditor=fixture550('yw','AUDITOR');
 const a=await ql550ReadSupportQueue(agent.args);assert.equal(a.state,'ROLE_SCOPED_SUPPORT_QUEUE_REVIEW_ONLY',JSON.stringify(a));
 const r=await ql550ReadSupportQueue(auditor.args);assert.equal(r.cases[0].assigneeDigest,null);
 for(const patch of [{assigneeDigest:'0'.repeat(64)},{queueId:'FINANCE'},{tenantDigest:'0'.repeat(64)},{sourceApp:'icamp'},{responseEvidenceRef:'0'.repeat(64)},{closedAtMs:now538-1},{customerName:'not allowed'}]){
  const x=await ql550ReadSupportQueue({...agent.args,readQueue:async input=>agent.snapshot(input,{cases:[agent.row(patch)]})});assert.equal(x.state,'HOLD');assert.deepEqual(x.cases,[]);
 }
 for(const patch of [{role:'SUPERVISOR'},{queueIds:['FINANCE']},{challenge:'0'.repeat(64)},{expiresAtMs:now538-1},{cases:[agent.row(),agent.row()]}]){
  assert.equal((await ql550ReadSupportQueue({...agent.args,readQueue:async input=>agent.snapshot(input,patch)})).state,'HOLD');
 }
 let saved;const readQueue=async input=>saved??(saved=agent.snapshot(input));assert.equal((await ql550ReadSupportQueue({...agent.args,readQueue})).state,'ROLE_SCOPED_SUPPORT_QUEUE_REVIEW_ONLY');assert.equal((await ql550ReadSupportQueue({...agent.args,readQueue})).state,'HOLD');
});


import {ql551ReviewEvidence} from './ql551-private-evidence-handoff.mjs';
function fixture551(app='icamp'){
 const f=fixture540('icamp'),scanner=key538(),internal=app==='rosevear-ai-hub';
 const scope={sourceApp:app,scopeClass:internal?'INTERNAL_HUB_EVIDENCE':'BUSINESS_TENANT_ATTACHMENT',tenantDigest:internal?null:'a'.repeat(64),operatorDigest:'c'.repeat(64),caseRef:'1'.repeat(64),fileRef:'2'.repeat(64),fileVersion:1,contentDigest:'3'.repeat(64)};
 const policy={...f.args.policy,sourceApp:app,scopeClass:scope.scopeClass,tenantDigest:scope.tenantDigest,scannerPin:pin538(scanner),scannerPublicKeyPem:pem538(scanner),scannerRevision:'b'.repeat(40)};
 const grantRef='4'.repeat(64);
 const grant=packet538({schema:'rosevear.comms.ql551.attachment-grant.v1',...scope,grantRef,purpose:'PRIVATE_EVIDENCE_REVIEW_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.access);
 const source=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql551.source-reference.v1',...data,grantRef,sourceRevision:policy.sourceRevision,currentFileVersion:1,currentContentDigest:scope.contentDigest,referenceState:'ACTIVE',disclosure:'PRIVATE_REVIEW_APPROVED',mime:'application/pdf',byteLength:1024,referenceExpiresAtMs:now538+8000,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 const scan=(input,patch={},key=scanner)=>packet538({schema:'rosevear.comms.ql551.scan-attestation.v1',...input,scannerRevision:policy.scannerRevision,detectedMime:'application/pdf',byteLength:1024,verdict:'CLEAN',scannedAtMs:now538-10,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{scope,policy,grant,readReference:async input=>source(input),readScan:async input=>scan(input),now:()=>now538},source,scan,f};
}
test('QL551 independently signed scan and fresh source reread for four businesses and separate internal AI Hub scope',async()=>{
 for(const app of ['icamp','yw','rosiedazzlers','devilndove','rosevear-ai-hub']){
  const f=fixture551(app);let reads=0;
  const r=await ql551ReviewEvidence({...f.args,readReference:async input=>{reads++;return f.source(input)}});
  assert.equal(r.state,'PRIVATE_EVIDENCE_REFERENCE_REVIEW_ONLY',JSON.stringify(r));assert.equal(reads,2);assert.equal(r.reference.sourceApp,app);assert.equal(r.reference.tenantDigest,app==='rosevear-ai-hub'?null:'a'.repeat(64));assert.equal(r.reference.expiresAtMs,now538+8000);assert.equal(r.canDownload,false);assert.equal(r.canSend,false);assert.equal(r.bytesTransferred,false);assert.equal(r.quarantinePersisted,false);assert.equal(r.fieldCertified,false);
 }
});
test('QL551 rejects revoked, expired, stale, unsupported, mismatched, foreign and bearer-link references',async()=>{
 const f=fixture551();
 for(const [patch,reason] of [[{referenceState:'REVOKED'},'REVOKED_EXPIRED_OR_SUPERSEDED_REFERENCE'],[{referenceExpiresAtMs:now538-1},'REVOKED_EXPIRED_OR_SUPERSEDED_REFERENCE'],[{currentFileVersion:2},'REVOKED_EXPIRED_OR_SUPERSEDED_REFERENCE'],[{currentContentDigest:'0'.repeat(64)},'IMMUTABLE_FILE_DIGEST_CONFLICT'],[{mime:'application/zip'},'UNSUPPORTED_FILE_QUARANTINE_REQUIRED'],[{byteLength:21*1024*1024},'UNSUPPORTED_FILE_QUARANTINE_REQUIRED'],[{referenceState:'QUARANTINED'},'SOURCE_QUARANTINE_REVIEW']]){
  const r=await ql551ReviewEvidence({...f.args,readReference:async input=>f.source(input,patch),readScan:async()=>{throw Error('must not scan')}});assert.equal(r.reason,reason);assert.equal(r.reference,null);
 }
 for(const patch of [{tenantDigest:'0'.repeat(64)},{fileRef:'0'.repeat(64)},{challenge:'0'.repeat(64)},{url:'https://example.invalid/private'},{disclosure:'UNKNOWN'}]){
  assert.equal((await ql551ReviewEvidence({...f.args,readReference:async input=>f.source(input,patch)})).state,'HOLD');
 }
 for(const patch of [{verdict:'MALICIOUS'},{verdict:'ERROR'},{detectedMime:'application/zip'},{contentDigest:'0'.repeat(64)},{scannedAtMs:now538-300001},{byteLength:2048},{challenge:'0'.repeat(64)}]){
  const r=await ql551ReviewEvidence({...f.args,readScan:async input=>f.scan(input,patch)});assert.equal(r.state,'HOLD');assert.equal(r.reference,null);
 }
 assert.equal((await ql551ReviewEvidence({...f.args,readScan:async input=>f.scan(input,{},f.f.source)})).state,'HOLD');
 let reads=0;const revoked=await ql551ReviewEvidence({...f.args,readReference:async input=>f.source(input,++reads===2?{referenceState:'REVOKED'}:{})});assert.equal(revoked.reason,'REVOKED_EXPIRED_OR_SUPERSEDED_REFERENCE');
 let saved;assert.equal((await ql551ReviewEvidence({...f.args,readReference:async input=>saved??(saved=f.source(input))})).state,'HOLD');
 const hub=fixture551('rosevear-ai-hub');assert.equal((await ql551ReviewEvidence({...hub.args,scope:{...hub.args.scope,tenantDigest:'a'.repeat(64)}})).state,'HOLD');
});


import {ql552ReviewIncidents} from './ql552-incident-notification-review.mjs';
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
test('QL552 separates outage, recipient delivery, operator acknowledgment, escalation and central recovery across three Masters',async()=>{
 for(const app of ['ai-data-platform','rosevear-ai-hub','rosevear-comms-hub']){
 const f=fixture552(app),del=f.makeReceipt('RECIPIENT_DELIVERED'),ack=f.makeReceipt('AUTHENTICATED_OPERATOR_ACK'),rec=f.makeReceipt('CENTRAL_RECOVERY_CONFIRMED');
 const read=patch=>ql552ReviewIncidents({...f.args,readIncidents:async input=>f.snapshot(input,{incidents:[f.row(patch)]})});
 const first=await read({});assert.equal(first.state,'INTERNAL_INCIDENT_REVIEW_ONLY',JSON.stringify(first));assert.equal(first.incidents[0].state,'NOTIFICATION_REVIEW_REQUIRED');assert.equal(first.canSend,false);
 for(const [patch,state] of [[{notificationCustody:'PENDING'},'PENDING_NOTIFICATION_REVIEW'],[{notificationCustody:'DELIVERED',deliveryReceipt:del},'DELIVERED_AWAITING_OPERATOR_ACK'],[{ackDueAtMs:now538-1},'ACK_OVERDUE_ESCALATION_REVIEW'],[{ackDueAtMs:now538-1,escalationCustody:'PENDING'},'ESCALATION_ALREADY_IN_CUSTODY_REVIEW'],[{notificationCustody:'DELIVERED',deliveryReceipt:del,ackReceipt:ack},'OPERATOR_ACKNOWLEDGED_INCIDENT_OPEN'],[{condition:'RECOVERY_OBSERVED'},'CENTRAL_RECOVERY_CONFIRMATION_REQUIRED'],[{condition:'RECOVERY_OBSERVED',recoveryReceipt:rec},'CENTRAL_RECOVERY_CLAIM_REVIEW_ONLY'],[{condition:'UNKNOWN'},'FRESH_OBSERVATION_REQUIRED']]){
 const r=await read(patch);assert.equal(r.incidents[0].state,state,JSON.stringify(r));assert.equal(r.canCloseIncident,false);assert.equal(r.fieldCertified,false);
 }
 const duplicate=await ql552ReviewIncidents({...f.args,readIncidents:async input=>f.snapshot(input,{incidents:[f.row(),f.row()]})});assert.equal(duplicate.counts.duplicatesCollapsed,1);assert.equal(duplicate.incidents.length,1);assert.equal(duplicate.incidents[0].notificationReviewKey,first.incidents[0].notificationReviewKey);
 }
});
test('QL552 rejects foreign scope, conflicting repeated episode, wrong receipt authority, replay and recovery mismatch',async()=>{
 const f=fixture552(),del=f.makeReceipt('RECIPIENT_DELIVERED');
 for(const patch of [{incidents:[f.row(),f.row({version:2})]},{incidents:[f.row({notificationCustody:'DELIVERED'})]},{incidents:[f.row({ackReceipt:f.makeReceipt('AUTHENTICATED_OPERATOR_ACK')})]},{incidents:[f.row({notificationCustody:'DELIVERED',deliveryReceipt:del,ackReceipt:f.makeReceipt('AUTHENTICATED_OPERATOR_ACK',{},f.f.source)})]},{incidents:[f.row({condition:'RECOVERY_OBSERVED',recoveryReceipt:f.makeReceipt('CENTRAL_RECOVERY_CONFIRMED',{observationDigest:'0'.repeat(64)})})]},{operatorDigest:'0'.repeat(64)},{challenge:'0'.repeat(64)},{expiresAtMs:now538-1}]){
 const r=await ql552ReviewIncidents({...f.args,readIncidents:async input=>f.snapshot(input,patch)});assert.equal(r.state,'HOLD',JSON.stringify(r));assert.deepEqual(r.incidents,[]);
 }
 let saved;const readIncidents=async input=>saved??(saved=f.snapshot(input));assert.equal((await ql552ReviewIncidents({...f.args,readIncidents})).state,'INTERNAL_INCIDENT_REVIEW_ONLY');assert.equal((await ql552ReviewIncidents({...f.args,readIncidents})).state,'HOLD');
});

import {ql553ReadAnalytics} from './ql553-communications-analytics.mjs';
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
test('QL553 aggregates four isolated brand/tenant scopes, deduplicates attempts, labels missing costs and separates currency',async()=>{
 for(const app of ['icamp','yw','rosiedazzlers','devilndove']){
 const f=fixture553(app),a=f.row(),b=f.row({attemptRef:'5'.repeat(64),status:'FAILED',latencyMs:null,cost:null}),c=f.row({attemptRef:'6'.repeat(64),cost:f.makeCost({attemptRef:'6'.repeat(64),chargeRef:'7'.repeat(64),currency:'USD',minorUnits:8})});
 const r=await ql553ReadAnalytics({...f.args,readSamples:async input=>f.snapshot(input,{samples:[a,a,b,c]})});
 assert.equal(r.state,'SCOPED_ANALYTICS_REVIEW_ONLY',JSON.stringify(r));assert.equal(r.sourceApp,app);assert.equal(r.coverage,'PARTIAL');assert.equal(r.duplicatesCollapsed,1);assert.equal(r.summary.attempts,3);assert.equal(r.summary.delivered,2);assert.equal(r.summary.failed,1);assert.equal(r.summary.meanDeliveryLatencyMs,75);assert.equal(r.summary.missingCost,1);assert.deepEqual(r.summary.approvedCostMinorUnits,{CAD:5,USD:8});assert.equal(r.canBill,false);assert.equal(r.fieldCertified,false);
 const e=await ql553ReadAnalytics({...f.args,readSamples:async input=>f.snapshot(input,{samples:[],coverage:'UNKNOWN'})});assert.equal(e.summary.deliveryRate,null);assert.equal(e.summary.meanDeliveryLatencyMs,null);assert.equal(e.summary.costCoverage,'NO_APPROVED_COST_SAMPLES');
 }
});
test('QL553 rejects foreign tenant/brand, injected content, forged cost, duplicate charge, conflicting attempts and replay',async()=>{
 const f=fixture553();
 for(const patch of [{tenantDigest:'0'.repeat(64)},{brandDigest:'0'.repeat(64)},{challenge:'0'.repeat(64)},{samples:[f.row({body:'private'})]},{samples:[f.row({cost:f.makeCost({},f.f.source)})]},{samples:[f.row({cost:f.makeCost({brandDigest:'0'.repeat(64)})})]},{samples:[f.row(),f.row({latencyMs:10})]},{samples:[f.row(),f.row({attemptRef:'6'.repeat(64),cost:f.makeCost({attemptRef:'6'.repeat(64)})})]}]){
 const r=await ql553ReadAnalytics({...f.args,readSamples:async input=>f.snapshot(input,patch)});assert.equal(r.state,'HOLD',JSON.stringify(r));assert.equal(r.summary,null);
 }
 let saved;const readSamples=async input=>saved??(saved=f.snapshot(input));assert.equal((await ql553ReadAnalytics({...f.args,readSamples})).state,'SCOPED_ANALYTICS_REVIEW_ONLY');assert.equal((await ql553ReadAnalytics({...f.args,readSamples})).state,'HOLD');
});

import {ql554ReviewPreferenceChange,ql554ReviewSendPreference} from './ql554-self-service-preferences.mjs';
function fixture554(app='icamp'){
 const f=fixture540(app),customer=key538();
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
test('QL554 authenticates exact customer change intent without claiming write, four isolated brands',async()=>{
 for(const app of ['icamp','yw','devilndove','rosiedazzlers']){
 const f=fixture554(app);
 const r=await ql554ReviewPreferenceChange({...f.base,intent:f.intent()});
 assert.equal(r.state,'SOURCE_CHANGE_REVIEW_ONLY',JSON.stringify(r));assert.equal(r.choice,'OPT_OUT');assert.equal(r.preferenceApplied,false);assert.equal(r.customerWrites,false);
 for(const patch of [{brandDigest:'0'.repeat(64)},{tenantDigest:'0'.repeat(64)},{subjectDigest:'0'.repeat(64)},{expectedVersion:1},{expiresAtMs:now538-1},{quiet:{timeZone:'Invalid/Zone',startMinute:0,endMinute:1}}]){
 assert.equal((await ql554ReviewPreferenceChange({...f.base,intent:f.intent(patch)})).state,'HOLD');
 }
 assert.equal((await ql554ReviewPreferenceChange({...f.base,intent:f.intent({},f.f.source)})).state,'HOLD');
 assert.equal((await ql554ReviewPreferenceChange({...f.base,intent:f.intent({choice:'OPT_IN'}),readPreferences:async input=>f.snapshot(input,{globalUnsubscribe:true})})).state,'HOLD');
 }
});
test('QL554 send and retry independently read source preference and consent; opt-out, quiet, stale and foreign evidence veto',async()=>{
 const f=fixture554();let calls=0;
 const readPreferences=async input=>f.snapshot(input,{globalUnsubscribe:++calls>1});
 const first=await ql554ReviewSendPreference({...f.send,readPreferences});assert.equal(first.state,'SOURCE_PREFERENCE_PRECHECK_ONLY',JSON.stringify(first));assert.equal(first.canSend,false);
 assert.equal((await ql554ReviewSendPreference({...f.send,phase:'RETRY',readPreferences})).reason,'UNSUBSCRIBED_OR_PREFERENCE_UNKNOWN');
 const hour=new Date(now538).getUTCHours(),minute=hour*60+new Date(now538).getUTCMinutes();
 assert.equal((await ql554ReviewSendPreference({...f.send,readPreferences:async input=>f.snapshot(input,{quiet:{timeZone:'UTC',startMinute:minute,endMinute:(minute+1)%1440}})})).reason,'QUIET_PERIOD');
 for(const patch of [{brandDigest:'0'.repeat(64)},{preferenceVersion:1},{challenge:'0'.repeat(64)},{channels:[{channel:'email',choice:'OPT_IN'}]}]){
 assert.equal((await ql554ReviewSendPreference({...f.send,readPreferences:async input=>f.snapshot(input,patch)})).state,'HOLD');
 }
 assert.equal((await ql554ReviewSendPreference({...f.send,readCurrent:async input=>f.consent(input,{suppressed:true})})).reason,'SOURCE_CONSENT_VETO');
 let saved;const replay=async input=>saved??(saved=f.snapshot(input));assert.equal((await ql554ReviewSendPreference({...f.send,readPreferences:replay})).state,'SOURCE_PREFERENCE_PRECHECK_ONLY');assert.equal((await ql554ReviewSendPreference({...f.send,phase:'RETRY',readPreferences:replay})).state,'HOLD');
});

import {ql555ReviewLocalizedDraft} from './ql555-localized-accessible-draft.mjs';
function fixture555(app='icamp',locale='en-CA'){
 const f=fixture554(app),reviewer=key538(),scope={...f.base.scope,operatorDigest:'e'.repeat(64)};
 const policy={...f.base.policy,...scope,brandName:({icamp:'Camp Rosevear',yw:'Rosevear Landscaping',devilndove:'Devil n Dove',rosiedazzlers:'Rosie Dazzlers'})[app],accessPin:pin538(f.f.access),accessPublicKeyPem:pem538(f.f.access),reviewPin:pin538(reviewer),reviewPublicKeyPem:pem538(reviewer)};
 const grantRef='4'.repeat(64),request={recordRef:'5'.repeat(64),recordVersion:2,channel:'email',locale};
 const grant=packet538({schema:'rosevear.comms.ql555.grant.v1',...scope,grantRef,permission:'REVIEW_LOCALIZED_DRAFT_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.f.access);
 const facts=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql555.source-facts.v1',...data,grantRef,sourceRevision:policy.sourceRevision,kind:'BOOKING',status:'CONFIRMED',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.f.source)};
 const review=(input,patch={},key=reviewer)=>packet538({schema:'rosevear.comms.ql555.human-review.v1',...scope,challenge:input.challenge,draftDigest:input.draftDigest,decision:'APPROVE_DRAFT',languageReviewed:true,plainLanguageReviewed:true,accessibilityReviewed:true,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{scope,policy,grant,request,readFacts:async input=>facts(input),reviewDraft:async input=>review(input),preference:f.send,now:()=>now538},facts,review,f};
}
test('QL555 localizes fixed source facts for four isolated brands in English and French; exact draft consent and human review required',async()=>{
 for(const app of ['icamp','yw','devilndove','rosiedazzlers'])for(const locale of ['en-CA','fr-CA']){
 const f=fixture555(app,locale);let bound;
 const r=await ql555ReviewLocalizedDraft({...f.args,preference:{...f.f.send,readCurrent:async input=>{bound=input.contentDigest;return f.f.consent(input)}}});
 assert.equal(r.state,'HUMAN_REVIEWED_LOCALIZED_DRAFT_ONLY',JSON.stringify(r));assert.equal(r.draft.language,locale);assert.equal(r.draft.format,'text/plain');assert.equal(r.draft.brandName,f.args.policy.brandName);assert.ok(r.draft.text.includes(locale==='en-CA'?'Confirmed':'Confirmation reçue'));assert.equal(bound,r.draftDigest);assert.equal(r.canSend,false);assert.equal(r.fieldCertified,false);
 }
});
test('QL555 denies unsupported locale, foreign source, altered facts, stale review, missing accessibility and suppression',async()=>{
 const f=fixture555();
 for(const patch of [{brandDigest:'0'.repeat(64)},{recordVersion:1},{locale:'fr-CA'},{status:'PAID'},{challenge:'0'.repeat(64)},{text:'injected'}]){
 assert.equal((await ql555ReviewLocalizedDraft({...f.args,readFacts:async input=>f.facts(input,patch)})).state,'HOLD');
 }
 for(const patch of [{draftDigest:'0'.repeat(64)},{accessibilityReviewed:false},{languageReviewed:false},{plainLanguageReviewed:false},{expiresAtMs:now538-1},{decision:'REJECT_DRAFT'}]){
 assert.equal((await ql555ReviewLocalizedDraft({...f.args,reviewDraft:async input=>f.review(input,patch)})).state,'HOLD');
 }
 assert.equal((await ql555ReviewLocalizedDraft({...f.args,request:{...f.args.request,locale:'es-MX'}})).state,'HOLD');
 assert.equal((await ql555ReviewLocalizedDraft({...f.args,reviewDraft:async input=>f.review(input,{},f.f.f.source)})).state,'HOLD');
 assert.equal((await ql555ReviewLocalizedDraft({...f.args,preference:{...f.f.send,readPreferences:async input=>f.f.snapshot(input,{globalUnsubscribe:true})}})).state,'HOLD');
 let saved;const readFacts=async input=>saved??(saved=f.facts(input));assert.equal((await ql555ReviewLocalizedDraft({...f.args,readFacts})).state,'HUMAN_REVIEWED_LOCALIZED_DRAFT_ONLY');assert.equal((await ql555ReviewLocalizedDraft({...f.args,readFacts})).state,'HOLD');
});

import {ql556ReviewContinuity} from './ql556-continuity-reconciliation.mjs';
function fixture556(app='icamp'){
 const scope={sourceApp:app,tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64),queueDigest:'c'.repeat(64)};
 const keys=Object.fromEntries(['access','backup','ledger','witness'].map(k=>[k,key538()]));
 const policy={...scope,sourceRevision:'a'.repeat(40),maximumBackupAgeMs:3600000,...Object.fromEntries(Object.entries(keys).flatMap(([k,v])=>[[k+'Pin',pin538(v)],[k+'PublicKeyPem',pem538(v)]]))};
 const row=(n,patch={})=>({eventRef:String(n).repeat(64),version:1,contentDigest:'d'.repeat(64),idempotencyDigest:String(n+4).repeat(64),state:'UNSENT',receiptDigest:null,sequence:n,...patch});
 const rows=[row(1,{state:'DELIVERED',receiptDigest:'e'.repeat(64)}),row(2),row(3,{state:'IN_FLIGHT'})];
 const backup=(patch={})=>packet538({schema:'rosevear.comms.ql556.backup.v1',...scope,backupRef:'f'.repeat(64),sourceRevision:policy.sourceRevision,capturedAtMs:now538-60000,checkpoint:3,rows,customerDataIncluded:false,authorityTransfer:false,...patch},keys.backup);
 const digest=p=>hash538('sha256').update(canonical538(p)).digest('hex');
 const grant=(b,patch={})=>packet538({schema:'rosevear.comms.ql556.drill-grant.v1',...scope,drillRef:'4'.repeat(64),mode:'ISOLATED_READ_ONLY_DRILL',backupDigest:digest(b),issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},keys.access);
 const ledger=(input,patch={})=>packet538({schema:'rosevear.comms.ql556.committed-ledger.v1',...input,sourceRevision:policy.sourceRevision,checkpoint:4,coverage:'COMPLETE_SCOPED_LEDGER',rows:[rows[0],rows[1],rows[2],row(4,{state:'CANCELLED'})],issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},keys.ledger);
 const review=(input,patch={},key=keys.witness)=>{const {plan,...data}=input;return packet538({schema:'rosevear.comms.ql556.plan-review.v1',...data,mode:'ISOLATED_READ_ONLY_DRILL',decision:'REVIEWED_PLAN_ONLY',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key)};
 const b=backup();return {args:{scope,policy,authorization:grant(b),backup:b,readCommitted:async input=>ledger(input),reviewPlan:async input=>review(input),now:()=>now538},row,rows,backup,grant,ledger,review,keys};
}
test('QL556 reconciles independently signed backup and receipt snapshots in four scoped brands without dispatch or false RTO/RPO',async()=>{
 for(const app of ['icamp','yw','devilndove','rosiedazzlers']){
 const f=fixture556(app),r=await ql556ReviewContinuity(f.args);
 assert.equal(r.state,'CONTINUITY_PLAN_REVIEW_ONLY',JSON.stringify(r));assert.deepEqual(r.plan.map(x=>x.action),['PRESERVE_RECEIPT_NO_RESEND','REVIEW_UNSENT_NO_DISPATCH','HOLD_UNCERTAIN_PROVIDER_STATE','SUPPRESS_CANCELLED']);
 assert.equal(r.checkpointGap,1);assert.equal(r.unresolved,1);assert.equal(r.canSend,false);assert.equal(r.canRestore,false);assert.equal(r.canReplay,false);assert.equal(r.actualRtoMs,null);assert.equal(r.actualRpoMs,null);
 const missing=await ql556ReviewContinuity({...f.args,readCommitted:async input=>f.ledger(input,{rows:[f.rows[0]]})});assert.equal(missing.plan[1].action,'HOLD_MISSING_COMMITTED_READBACK');
 const delivered=await ql556ReviewContinuity({...f.args,readCommitted:async input=>f.ledger(input,{rows:[f.rows[0],f.row(2,{state:'DELIVERED',receiptDigest:'9'.repeat(64)}),f.rows[2]]})});assert.equal(delivered.plan[1].action,'PRESERVE_RECEIPT_NO_RESEND');
 }
});
test('QL556 denies stale or unapproved backup, foreign scope, receipt conflict, incomplete ledger, replay and forged witness',async()=>{
 const f=fixture556();
 for(const patch of [{tenantDigest:'0'.repeat(64)},{capturedAtMs:now538-3600001},{rows:[f.rows[0],f.rows[0]]},{rows:[{...f.rows[0],body:'private'}]}]){
 const b=f.backup(patch);assert.equal((await ql556ReviewContinuity({...f.args,backup:b,authorization:f.grant(b)})).state,'HOLD');
 }
 for(const patch of [{brandDigest:'0'.repeat(64)},{coverage:'PARTIAL'},{checkpoint:2},{challenge:'0'.repeat(64)},{rows:[f.row(1,{state:'DELIVERED',receiptDigest:'9'.repeat(64)})]},{rows:[f.row(4,{idempotencyDigest:f.rows[1].idempotencyDigest})]},{rows:[f.row(4,{state:'DELIVERED',receiptDigest:f.rows[0].receiptDigest})]}]){
 assert.equal((await ql556ReviewContinuity({...f.args,readCommitted:async input=>f.ledger(input,patch)})).state,'HOLD',JSON.stringify(patch));
 }
 assert.equal((await ql556ReviewContinuity({...f.args,reviewPlan:async input=>f.review(input,{},f.keys.ledger)})).state,'HOLD');
 assert.equal((await ql556ReviewContinuity({...f.args,reviewPlan:async input=>f.review(input,{planDigest:'0'.repeat(64)})})).state,'HOLD');
 let saved;const readCommitted=async input=>saved??(saved=f.ledger(input));assert.equal((await ql556ReviewContinuity({...f.args,readCommitted})).state,'CONTINUITY_PLAN_REVIEW_ONLY');assert.equal((await ql556ReviewContinuity({...f.args,readCommitted})).state,'HOLD');
});

import {QL557_APPS,ql557RequiredChecks,ql557ReviewAcceptance} from './ql557-seven-app-acceptance.mjs';
function fixture557(){
 const scope={campaignRef:'a'.repeat(64),testScopeDigest:'b'.repeat(64)},access=key538(),witness=key538(),sources=Object.fromEntries(QL557_APPS.map(a=>[a,key538()]));
 const policy={...scope,maximumEvidenceAgeMs:3600000,accessPin:pin538(access),accessPublicKeyPem:pem538(access),witnessPin:pin538(witness),witnessPublicKeyPem:pem538(witness),apps:Object.fromEntries(QL557_APPS.map((a,i)=>[a,{revision:String(i+1).repeat(40),sourcePin:pin538(sources[a]),sourcePublicKeyPem:pem538(sources[a])}]))};
 const mode='CONTROLLED_OPERATIONAL_EVIDENCE_REVIEW';
 const grant=packet538({schema:'rosevear.comms.ql557.campaign-grant.v1',...scope,mode,issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},access);
 const checks=app=>ql557RequiredChecks(app).map(kind=>({kind,result:'PASS',artifactDigest:hash538('sha256').update(app+':'+kind).digest('hex'),observedAtMs:now538-100,measurement:kind==='RECOVERY_RTO_RPO'?{rtoMs:1200,rpoMs:0}:null}));
 const evidence=(input,patch={},key=sources[input.app])=>packet538({schema:'rosevear.comms.ql557.app-evidence.v1',...input,deployedRevision:policy.apps[input.app].revision,checks:checks(input.app),issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const review=(input,patch={},key=witness)=>{const {evidence,...data}=input;return packet538({schema:'rosevear.comms.ql557.independent-review.v1',...data,decision:'ORIGINAL_ARTIFACTS_REVIEWED',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key)};
 return {args:{scope,policy,authorization:grant,readEvidence:async input=>evidence(input),reviewEvidence:async input=>review(input),now:()=>now538},checks,evidence,review,sources};
}
test('QL557 seven distinct signed evidence and independent review assertions never certify live acceptance or authorize operations',async()=>{
 const f=fixture557(),r=await ql557ReviewAcceptance(f.args);
 assert.equal(r.state,'SEVEN_APP_SIGNED_ASSERTIONS_REVIEW_ONLY',JSON.stringify(r));assert.equal(r.completeApplications,7);assert.equal(r.reviewedApplications,7);assert.equal(r.missingOrFailedChecks,0);assert.equal(r.fieldCertified,false);assert.equal(r.canCloseMasterTracker,false);assert.equal(r.canSend,false);assert.equal(r.canRestore,false);assert.equal(r.canActivate,false);
 const incomplete=await ql557ReviewAcceptance({...f.args,readEvidence:async input=>input.app==='icamp'?f.evidence(input,{checks:f.checks(input.app).slice(1)}):f.evidence(input)});
 assert.equal(incomplete.state,'SEVEN_APP_EVIDENCE_INCOMPLETE');assert.equal(incomplete.completeApplications,6);assert.equal(incomplete.missingOrFailedChecks,1);
 const failed=await ql557ReviewAcceptance({...f.args,readEvidence:async input=>input.app==='yw'?f.evidence(input,{checks:f.checks(input.app).map((c,i)=>i===0?{...c,result:'FAIL'}:c)}):f.evidence(input)});
 assert.equal(failed.completeApplications,6);assert.equal(failed.applications.find(a=>a.app==='yw').checks[0].result,'FAIL');
});
test('QL557 rejects wrong revision, foreign campaign, reused evidence, invalid witness, stale data and cross-app artifact duplication',async()=>{
 const f=fixture557();
 for(const patch of [{deployedRevision:'0'.repeat(40)},{campaignRef:'0'.repeat(64)},{challenge:'0'.repeat(64)},{customerDataIncluded:true},{checks:[{...f.checks('icamp')[0],body:'private'}]},{checks:f.checks('icamp').map(c=>({...c,observedAtMs:now538-3600001}))}]){
 const r=await ql557ReviewAcceptance({...f.args,readEvidence:async input=>input.app==='icamp'?f.evidence(input,patch):f.evidence(input)});
 assert.equal(r.completeApplications,6);assert.equal(r.applications.find(a=>a.app==='icamp').state,'EVIDENCE_UNVERIFIED');
 }
 const forged=await ql557ReviewAcceptance({...f.args,reviewEvidence:async input=>input.app==='icamp'?f.review(input,{},f.sources.icamp):f.review(input)});assert.equal(forged.completeApplications,6);
 const reused=await ql557ReviewAcceptance({...f.args,readEvidence:async input=>input.app==='yw'?f.evidence(input,{checks:f.checks('yw').map((c,i)=>i===0?{...c,artifactDigest:f.checks('icamp')[0].artifactDigest}:c)}):f.evidence(input)});assert.equal(reused.reason,'CROSS_APP_ARTIFACT_REUSE_DENIED');
 const bad=await ql557ReviewAcceptance({...f.args,policy:{...f.args.policy,apps:{...f.args.policy.apps,yw:f.args.policy.apps.icamp}}});assert.equal(bad.state,'HOLD');
 const saved=new Map();const readEvidence=async input=>{if(!saved.has(input.app))saved.set(input.app,f.evidence(input));return saved.get(input.app)};
 assert.equal((await ql557ReviewAcceptance({...f.args,readEvidence})).completeApplications,7);assert.equal((await ql557ReviewAcceptance({...f.args,readEvidence})).completeApplications,0);
});

import {ql559SummarizeLocalInventory} from './ql559-runtime-inventory.mjs';
function fixture559(){
 const expectedMain='a'.repeat(40),baseline={originalHostNameMatched:true,inspectionSource:'ORIGINAL_WINDOWS_CANDIDATE_READ_ONLY',localSourceCommit:expectedMain,repositoryOriginRecognized:true,mainBranchObserved:true,localRepositoryClean:true,serviceProcessId:123,serviceQueryState:'RUNNING',localSourceBranch:'private-branch'};
 const windows={schema:'rosevear.comms.ql559.local-service.v1',serviceState:'Running',servicePid:123,serviceStartMode:'Manual',serviceAccountMatchesPlan:true,processExists:true,receiverListenerCount:0,legacyStartupTaskState:'Disabled',commandLine:'private-token'};
 return {expectedMain,baseline,windows,observedAtMs:now538};
}
test('QL559 distinguishes observed local service/PID/source from deployed identity and never emits private config',()=>{
 const f=fixture559(),r=ql559SummarizeLocalInventory(f);
 assert.equal(r.state,'LOCAL_OBSERVATION_ONLY');assert.equal(r.localSourceMatchesExpected,true);assert.equal(r.runningProcessCorroborated,true);assert.equal(r.receiverListenerCount,0);assert.equal(r.receiverOffIndependentlyVerified,false);assert.equal(r.privateDeploymentVerified,false);assert.equal(r.fieldCertified,false);assert.equal(r.sourceToRunningImageVerified,false);assert.equal(r.serviceChanged,false);assert.equal(r.networkRequests,0);
 assert.equal(JSON.stringify(r).includes('private-token'),false);assert.equal(JSON.stringify(r).includes('private-branch'),false);
});
test('QL559 preserves unknown/missing service and listener uncertainty; mismatched source and PID never pass',()=>{
 const f=fixture559();
 for(const patch of [{baseline:null},{expectedMain:'invalid'},{windows:null},{observedAtMs:0}])assert.equal(ql559SummarizeLocalInventory({...f,...patch}).state,'ORIGINAL_RUNTIME_NOT_OBSERVED');
 const r=ql559SummarizeLocalInventory({...f,baseline:{...f.baseline,localRepositoryClean:false},windows:{...f.windows,servicePid:456,receiverListenerCount:null}});
 assert.equal(r.runningProcessCorroborated,false);assert.equal(r.localSourceMatchesExpected,false);assert.equal(r.receiverListenerCount,null);assert.ok(r.blockers.includes('RECEIVER_LISTENER_UNKNOWN_OR_PRESENT'));
 for(const serviceState of ['Stopped','NOT_INSTALLED','UNKNOWN'])assert.ok(ql559SummarizeLocalInventory({...f,windows:{...f.windows,serviceState}}).blockers.includes('SERVICE_STATE_NOT_ESTABLISHED_RUNNING'));
});
test('QL559 CLI status and forbidden commands do not inspect or activate runtime',async()=>{
 const {spawnSync}=await import('node:child_process');const {fileURLToPath}=await import('node:url');
 const path=fileURLToPath(new URL('./ql559-runtime-inventory.mjs',import.meta.url));
 for(const args of [['--status'],['--start'],['--inspect','bad']]){
 const r=spawnSync(process.execPath,[path,...args],{encoding:'utf8',timeout:5000});
 const out=JSON.parse(r.stdout);assert.equal(out.state,'ORIGINAL_RUNTIME_NOT_OBSERVED');assert.equal(out.networkRequests,0);assert.equal(out.serviceChanged,false);assert.equal(out.fieldCertified,false);assert.equal(r.status,args[0]==='--status'?0:2);
 }
});

import {ql560EnrollmentEndpointDigest,ql560CheckEnrollmentGrant,ql560ReviewPeerReceipt,ql560ProbeScopedIdentity} from './ql560-scoped-identity-transport.mjs';
function fixture560(destinationApp='ai-data-platform'){
 const access=key538(),peer=key538();
 const scope={sourceApp:'rosevear-comms-hub',destinationApp,scopeDigest:'a'.repeat(64),purpose:'READ_ONLY_IDENTITY_PROBE'};
 const policy={...scope,url:'https://'+destinationApp+'.example.test:8443/internal/rosevear/comms/identity/v1',serverCertificateSha256:'b'.repeat(64),clientCertificateSha256:'c'.repeat(64),accessPin:pin538(access),accessPublicKeyPem:pem538(access),peerSigningPin:pin538(peer),peerSigningPublicKeyPem:pem538(peer)};
 const grant=(patch={},key=access)=>packet538({schema:'rosevear.comms.ql560.enrollment-grant.v1',...scope,endpointDigest:ql560EnrollmentEndpointDigest(policy),clientCertificateSha256:policy.clientCertificateSha256,peerSigningPin:policy.peerSigningPin,grantRef:'d'.repeat(64),issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const challenge='e'.repeat(64);
 const receipt=(patch={},key=peer)=>packet538({schema:'rosevear.comms.ql560.identity-receipt.v1',...scope,endpointDigest:ql560EnrollmentEndpointDigest(policy),clientCertificateSha256:policy.clientCertificateSha256,peerSigningPin:policy.peerSigningPin,grantRef:'d'.repeat(64),challenge,decision:'SCOPED_CLIENT_IDENTITY_OBSERVED',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{scope,policy,grant:grant(),now:now538},grant,receipt,challenge,access,peer};
}
test('QL560 signed scoped Master grants and receipts never claim actual TLS or field enrollment from fixtures',()=>{
 for(const app of ['ai-data-platform','rosevear-ai-hub']){
 const f=fixture560(app),g=ql560CheckEnrollmentGrant(f.args);assert.equal(g.state,'SCOPED_GRANT_VALID_TRANSPORT_UNOBSERVED');
 const r=ql560ReviewPeerReceipt({...f.args,challenge:f.challenge,startedAtMs:now538,receipt:f.receipt()});
 assert.equal(r.state,'SIGNED_PEER_IDENTITY_RECEIPT_REVIEW_ONLY',JSON.stringify(r));assert.equal(r.canSend,false);assert.equal(r.registryWritten,false);assert.equal(r.fieldCertified,false);assert.equal(r.transportObserved,undefined);
 }
});
test('QL560 rejects foreign scope, broad permission, stale/forged grants, unsafe endpoint and replayed receipts',()=>{
 const f=fixture560();
 for(const patch of [{destinationApp:'rosevear-ai-hub'},{scopeDigest:'0'.repeat(64)},{purpose:'SEND_CUSTOMER'},{expiresAtMs:now538-1},{clientCertificateSha256:'0'.repeat(64)},{peerSigningPin:'0'.repeat(64)},{endpointDigest:'0'.repeat(64)},{customerDataIncluded:true}]){
 assert.equal(ql560CheckEnrollmentGrant({...f.args,grant:f.grant(patch)}).state,'HOLD');
 }
 assert.equal(ql560CheckEnrollmentGrant({...f.args,grant:f.grant({},f.peer)}).state,'HOLD');
 for(const url of ['http://peer.example.test/internal/rosevear/comms/identity/v1','https://peer.example.test/other','https://user:pass@peer.example.test/internal/rosevear/comms/identity/v1','https://127.0.0.1/internal/rosevear/comms/identity/v1','https://peer.example.test:9999/internal/rosevear/comms/identity/v1','https://peer.example.test/internal/rosevear/comms/identity/v1?x=1']){
 assert.equal(ql560CheckEnrollmentGrant({...f.args,policy:{...f.args.policy,url}}).state,'HOLD');
 }
 for(const patch of [{challenge:'0'.repeat(64)},{destinationApp:'rosevear-ai-hub'},{clientCertificateSha256:'0'.repeat(64)},{decision:'ALLOW_SEND'},{expiresAtMs:now538-1},{issuedAtMs:now538-1}]){
 assert.equal(ql560ReviewPeerReceipt({...f.args,challenge:f.challenge,startedAtMs:now538,receipt:f.receipt(patch)}).state,'HOLD');
 }
 assert.equal(ql560ReviewPeerReceipt({...f.args,challenge:f.challenge,startedAtMs:now538,receipt:f.receipt({},f.access)}).state,'HOLD');
});
test('QL560 real client refuses automatic probing and invalid credential material before network',async()=>{
 const f=fixture560(),args={...f.args,now:()=>now538};
 const a=await ql560ProbeScopedIdentity(args);assert.equal(a.reason,'EXPLICIT_SCOPED_PROBE_REQUIRED');
 const b=await ql560ProbeScopedIdentity({...args,supervised:true,credentials:{caPem:'private-invalid',clientCertificatePem:'private-invalid',clientKeyPem:'private-invalid'}});
 assert.equal(b.state,'HOLD');assert.equal(b.registryWritten,false);assert.equal(JSON.stringify(b).includes('private-invalid'),false);
});

import {openQl561PrivateOutbox} from './ql561-private-durable-outbox.mjs';
function fixture561(root,app='icamp',capacity=3){
 const access=key538(),source=key538(),scope={sourceApp:app,tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64),queueDigest:'c'.repeat(64)};
 const policy={...scope,capacity,accessPin:pin538(access),accessPublicKeyPem:pem538(access),sourcePin:pin538(source),sourcePublicKeyPem:pem538(source)};
 const grant=(patch={},key=access)=>packet538({schema:'rosevear.comms.ql561.queue-grant.v1',...scope,grantRef:'d'.repeat(64),permission:'ENQUEUE_CONTROLLED_TEST_METADATA_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const g=grant(),intent=(patch={},key=source,approval=g)=>packet538({schema:'rosevear.comms.ql561.source-intent.v1',...scope,grantDigest:hash538('sha256').update(canonical538(approval)).digest('hex'),eventRef:'1'.repeat(64),version:1,idempotencyDigest:'2'.repeat(64),contentDigest:'3'.repeat(64),channel:'email',purpose:'CONTROLLED_TEST',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{root,scope,policy,supervised:true,now:()=>now538},g,grant,intent,access,source};
}
test('QL561 commits one held record, deduplicates across independent connections and recovers after process exit',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path'),{spawnSync}=await import('node:child_process');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql561-')));let a,b;
 try{
 const f=fixture561(root),url=new URL('./ql561-private-durable-outbox.mjs',import.meta.url).href;
 const script='import {openQl561PrivateOutbox} from '+JSON.stringify(url)+';import {readFileSync} from "node:fs";const x=JSON.parse(readFileSync(0,"utf8"));const q=openQl561PrivateOutbox({...x.args,now:()=>x.now});const r=q.enqueue(x.request);process.stdout.write(JSON.stringify(r));process.exit(r.state==="DURABLE_HELD_OUTBOX_COMMITTED"?0:2);';
 const {now,...args}=f.args;
 const child=spawnSync(process.execPath,['--input-type=module','-e',script],{input:JSON.stringify({args,now:now538,request:{grant:f.g,intent:f.intent()}}),encoding:'utf8',timeout:15000});
 assert.equal(child.status,0,child.stderr+' '+child.stdout);
 const committed=JSON.parse(child.stdout);assert.equal(committed.committedReadback,true);assert.equal(committed.dispatchEnabled,false);
 a=openQl561PrivateOutbox(f.args);b=openQl561PrivateOutbox(f.args);
 const recovered=a.recover({grant:f.g});assert.equal(recovered.state,'DURABLE_HELD_OUTBOX_RECOVERED',JSON.stringify(recovered));assert.equal(recovered.queuedCount,1);assert.equal(recovered.records[0].recordDigest,committed.recordDigest);assert.equal(recovered.records[0].state,'HELD_NO_DISPATCH');
 assert.equal(b.enqueue({grant:f.g,intent:f.intent()}).state,'DURABLE_HELD_OUTBOX_DUPLICATE');
 assert.equal(a.enqueue({grant:f.g,intent:f.intent({contentDigest:'4'.repeat(64)})}).state,'HOLD');
 assert.equal(b.enqueue({grant:f.g,intent:f.intent({eventRef:'5'.repeat(64)})}).state,'HOLD');
 assert.equal(a.recover({grant:f.g}).queuedCount,1);
 }finally{a?.close();b?.close();fs.rmSync(root,{recursive:true,force:true})}
});
test('QL561 rejects forged/foreign/expired metadata, enforces capacity and queue identity; no dispatch interface',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql561-')));let q;
 try{
 const f=fixture561(root,'yw',1);
 assert.throws(()=>openQl561PrivateOutbox({...f.args,supervised:false}));
 q=openQl561PrivateOutbox(f.args);
 for(const patch of [{tenantDigest:'0'.repeat(64)},{brandDigest:'0'.repeat(64)},{grantDigest:'0'.repeat(64)},{purpose:'LIVE_CUSTOMER'},{expiresAtMs:now538-1},{body:'private'},{channel:'voice'}])assert.equal(q.enqueue({grant:f.g,intent:f.intent(patch)}).state,'HOLD');
 assert.equal(q.enqueue({grant:f.g,intent:f.intent({},f.access)}).state,'HOLD');
 const bad=f.grant({permission:'SEND'});assert.equal(q.enqueue({grant:bad,intent:f.intent({},f.source,bad)}).state,'HOLD');
 assert.equal(q.recover({grant:f.g}).queuedCount,0);
 assert.equal(q.enqueue({grant:f.g,intent:f.intent()}).state,'DURABLE_HELD_OUTBOX_COMMITTED');
 assert.equal(q.enqueue({grant:f.g,intent:f.intent({eventRef:'5'.repeat(64),idempotencyDigest:'6'.repeat(64)})}).state,'HOLD');
 assert.equal(q.recover({grant:f.grant({expiresAtMs:now538-1})}).state,'HOLD');
 assert.equal(q.dispatch,undefined);assert.equal(q.send,undefined);assert.equal(q.recover({grant:f.g}).providerAuthorized,false);
 assert.throws(()=>openQl561PrivateOutbox(fixture561(root,'icamp').args));
 q.close();assert.equal(q.recover({grant:f.g}).state,'HOLD');
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
});
test('QL561 rolls back an interrupted uncommitted SQLite change and detects altered committed content',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path'),{spawnSync}=await import('node:child_process'),{DatabaseSync}=await import('node:sqlite');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql561-')));let q,db;
 try{
 const f=fixture561(root);q=openQl561PrivateOutbox(f.args);assert.equal(q.enqueue({grant:f.g,intent:f.intent()}).state,'DURABLE_HELD_OUTBOX_COMMITTED');q.close();
 const file=p.join(root,'ql561-outbox.sqlite');
 const script='import {DatabaseSync} from "node:sqlite";const d=new DatabaseSync(process.argv[1]);d.exec('+JSON.stringify("BEGIN IMMEDIATE; UPDATE outbox SET content_digest='bad'")+');process.exit(0);';
 const child=spawnSync(process.execPath,['--input-type=module','-e',script,file],{encoding:'utf8',timeout:15000});assert.equal(child.status,0,child.stderr);
 q=openQl561PrivateOutbox(f.args);assert.equal(q.recover({grant:f.g}).queuedCount,1);q.close();
 db=new DatabaseSync(file);db.prepare('UPDATE outbox SET content_digest=?').run('9'.repeat(64));db.close();db=null;
 q=openQl561PrivateOutbox(f.args);assert.equal(q.recover({grant:f.g}).state,'HOLD');
 }finally{q?.close();db?.close();fs.rmSync(root,{recursive:true,force:true})}
});

import {openQl562ReceiptIntake} from './ql562-controlled-receipt-intake.mjs';
function fixture562(root){
 const f=fixture561(root),outbox=openQl561PrivateOutbox(f.args),record=outbox.enqueue({grant:f.g,intent:f.intent()});outbox.close();
 assert.equal(record.state,'DURABLE_HELD_OUTBOX_COMMITTED');
 const provider=key538(),scope=f.args.scope,policy={...f.args.policy,providerPin:pin538(provider),providerPublicKeyPem:pem538(provider),providerAccountDigest:'a'.repeat(64)};
 const binding={recordDigest:record.recordDigest,eventRef:'1'.repeat(64),version:1,channel:'email',recipientDigest:'b'.repeat(64),providerAccountDigest:policy.providerAccountDigest};
 const common={...scope,...binding,issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false};
 const grant=(patch={},key=f.access)=>packet538({schema:'rosevear.comms.ql562.receipt-grant.v1',...common,permission:'RECORD_CONTROLLED_TEST_RECEIPT_ONLY',...patch},key);
 const consent=(patch={},key=f.source)=>packet538({schema:'rosevear.comms.ql562.test-recipient-consent.v1',...common,decision:'CONTROLLED_TEST_RECIPIENT_CONSENTED',...patch},key);
 const packet=(stage='ACCEPTED',patch={},key=provider)=>packet538({schema:'rosevear.comms.ql562.provider-receipt.v1',...common,issuedAtMs:now538,observedAtMs:now538,stage,eventDigest:(stage==='ACCEPTED'?'4':'5').repeat(64),receiptDigest:(stage==='ACCEPTED'?'6':'7').repeat(64),precedingAcceptanceDigest:stage==='ACCEPTED'?null:'6'.repeat(64),...patch},key);
 return {args:{...f.args,policy},grant,consent,packet,f,provider};
}
test('QL562 commits acceptance and distinct correlated delivery only in order, survives reopen, and never enables dispatch',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql562-')));let q;
 try{
 const f=fixture562(root),grant=f.grant(),consent=f.consent(),a=f.packet(),d=f.packet('DELIVERED');
 q=openQl562ReceiptIntake(f.args);
 assert.equal(q.intake({grant,consent,packet:d}).state,'HOLD');
 const result=q.intake({grant,consent,packet:a});assert.equal(result.state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED',JSON.stringify(result));assert.equal(result.committedReadback,true);
 q.close();q=openQl562ReceiptIntake(f.args);
 assert.equal(q.intake({grant,consent,packet:a}).state,'SIGNED_CONTROLLED_RECEIPT_DUPLICATE');
 const delivered=q.intake({grant,consent,packet:d});assert.equal(delivered.state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED');assert.equal(delivered.actualProviderDeliveryVerified,false);assert.equal(delivered.dispatchEnabled,false);
 assert.equal(q.intake({grant,consent,packet:d}).state,'SIGNED_CONTROLLED_RECEIPT_DUPLICATE');assert.equal(q.send,undefined);
 const out=openQl561PrivateOutbox(f.f.args);try{assert.equal(out.recover({grant:f.f.g}).records[0].state,'HELD_NO_DISPATCH')}finally{out.close()}
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
});
test('QL562 rejects forged, expired, foreign, unconsented and conflicting provider events',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql562-')));let q;
 try{
 const f=fixture562(root),grant=f.grant(),consent=f.consent();q=openQl562ReceiptIntake(f.args);
 for(const patch of [{tenantDigest:'0'.repeat(64)},{recipientDigest:'0'.repeat(64)},{providerAccountDigest:'0'.repeat(64)},{version:2},{expiresAtMs:now538-1},{body:'private'},{observedAtMs:now538-1}]){
 assert.equal(q.intake({grant,consent,packet:f.packet('ACCEPTED',patch)}).state,'HOLD');
 }
 assert.equal(q.intake({grant,consent,packet:f.packet('ACCEPTED',{},f.f.source)}).state,'HOLD');
 assert.equal(q.intake({grant,consent:f.consent({decision:'OPT_OUT'}),packet:f.packet()}).state,'HOLD');
 assert.equal(q.intake({grant,consent,packet:f.packet()}).state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED');
 for(const patch of [{precedingAcceptanceDigest:'0'.repeat(64)},{eventDigest:'4'.repeat(64)},{receiptDigest:'6'.repeat(64)}])assert.equal(q.intake({grant,consent,packet:f.packet('DELIVERED',patch)}).state,'HOLD');
 assert.equal(q.intake({grant,consent,packet:f.packet('ACCEPTED',{receiptDigest:'8'.repeat(64)})}).state,'HOLD');
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
});

import {openQl563ReplyIntake} from './ql563-private-reply-intake.mjs';
function fixture563(root){
 const f=fixture562(root),receipts=openQl562ReceiptIntake(f.args),p=f.packet();
 try{assert.equal(receipts.intake({grant:f.grant(),consent:f.consent(),packet:p}).state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED')}finally{receipts.close()}
 const staff=key538(),scope=f.args.scope,policy={...f.args.policy,staffPin:pin538(staff),staffPublicKeyPem:pem538(staff),staffDigest:'8'.repeat(64)};
 const bind={recordDigest:p.payload.recordDigest,recipientDigest:p.payload.recipientDigest,providerAccountDigest:p.payload.providerAccountDigest,threadDigest:'9'.repeat(64),replyEventDigest:'a'.repeat(64),replyDigest:'b'.repeat(64),replyToVersion:1};
 const common={...scope,...bind,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false};
 const grant=(permission='RECORD_CONTROLLED_REPLY_ONLY',patch={},key=f.f.access)=>packet538({schema:'rosevear.comms.ql563.reply-grant.v1',...common,permission,...patch},key);
 const inbound=(patch={},key=f.provider)=>packet538({schema:'rosevear.comms.ql563.inbound-reply.v1',...common,acceptedReceiptDigest:p.payload.receiptDigest,receivedAtMs:now538,...patch},key);
 const current=(patch={},key=f.f.source)=>packet538({schema:'rosevear.comms.ql563.source-correlation.v1',...common,currentVersion:2,decision:'THREAD_AND_VERSION_CONFIRMED',...patch},key);
 const ack=(replyPacket,patch={},key=staff)=>packet538({schema:'rosevear.comms.ql563.staff-ack.v1',...common,replyPacketDigest:hash538('sha256').update(canonical538(replyPacket)).digest('hex'),staffDigest:policy.staffDigest,ackEventDigest:'c'.repeat(64),decision:'RECEIVED_FOR_STAFF_REVIEW',...patch},key);
 return {args:{...f.args,policy},grant,inbound,current,ack,f};
}
test('QL563 commits scoped replies and staff acknowledgments, preserves superseded version history and rejects replay conflicts across reopen',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql563-')));let q;
 try{
 const f=fixture563(root),inbound=f.inbound(),current=f.current(),grant=f.grant(),ag=f.grant('ACKNOWLEDGE_CONTROLLED_REPLY_ONLY'),hg=f.grant('READ_CONTROLLED_REPLY_HISTORY_ONLY'),ack=f.ack(inbound);
 q=openQl563ReplyIntake(f.args);
 assert.equal(q.acknowledge({grant:ag,ack}).state,'HOLD');
 const r=q.reply({grant,inbound,current});assert.equal(r.state,'SIGNED_REPLY_COMMITTED',JSON.stringify(r));assert.equal(r.staleVersionNeedsReview,true);assert.equal(r.committedReadback,true);assert.equal(r.actualInboundVerified,false);
 assert.equal(q.history({grant:hg}).staffAcknowledgmentRecorded,false);
 q.close();q=openQl563ReplyIntake(f.args);
 assert.equal(q.reply({grant,inbound,current}).state,'SIGNED_REPLY_DUPLICATE');
 assert.equal(q.acknowledge({grant:ag,ack}).state,'SIGNED_STAFF_ACK_COMMITTED');
 assert.equal(q.acknowledge({grant:ag,ack}).state,'SIGNED_STAFF_ACK_DUPLICATE');
 q.close();q=openQl563ReplyIntake(f.args);
 const h=q.history({grant:hg});assert.equal(h.state,'SCOPED_COMMITTED_REPLY_HISTORY');assert.equal(h.staffAcknowledgmentRecorded,true);assert.equal(h.currentVersionAtIntake,2);assert.equal(h.liveStaffSessionVerified,false);assert.equal(h.dispatchEnabled,false);
 assert.equal(q.acknowledge({grant:ag,ack:f.ack(inbound,{ackEventDigest:'d'.repeat(64)})}).state,'HOLD');assert.equal(q.send,undefined);
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
});
test('QL563 rejects forged sender, wrong original acceptance, thread/version mismatch, foreign staff and unauthorized history',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql563-')));let q;
 try{
 const f=fixture563(root),grant=f.grant(),inbound=f.inbound(),current=f.current();q=openQl563ReplyIntake(f.args);
 for(const patch of [{tenantDigest:'0'.repeat(64)},{recipientDigest:'0'.repeat(64)},{acceptedReceiptDigest:'0'.repeat(64)},{threadDigest:'0'.repeat(64)},{replyToVersion:2},{receivedAtMs:now538-1},{body:'private'}])assert.equal(q.reply({grant,current,inbound:f.inbound(patch)}).state,'HOLD');
 assert.equal(q.reply({grant,current,inbound:f.inbound({},f.f.f.source)}).state,'HOLD');
 for(const patch of [{currentVersion:0},{expiresAtMs:now538-1},{decision:'WRONG_THREAD'}])assert.equal(q.reply({grant,inbound,current:f.current(patch)}).state,'HOLD');
 assert.equal(q.reply({grant,inbound,current}).state,'SIGNED_REPLY_COMMITTED');
 const ag=f.grant('ACKNOWLEDGE_CONTROLLED_REPLY_ONLY');
 for(const patch of [{staffDigest:'0'.repeat(64)},{replyPacketDigest:'0'.repeat(64)},{decision:'SEND_REPLY'},{expiresAtMs:now538-1}])assert.equal(q.acknowledge({grant:ag,ack:f.ack(inbound,patch)}).state,'HOLD');
 assert.equal(q.acknowledge({grant:ag,ack:f.ack(inbound,{},f.f.provider)}).state,'HOLD');
 assert.equal(q.history({grant}).state,'HOLD');
 assert.equal(q.history({grant:f.grant('READ_CONTROLLED_REPLY_HISTORY_ONLY',{threadDigest:'0'.repeat(64)})}).state,'HOLD');
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
});

import {ql564PrepareMembership} from './ql564-source-staff-membership.mjs';
function fixture564(app='icamp'){
 const source=key538(),linkKey=key538();
 const scope={sourceApp:app,tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64),sourceSubjectDigest:'c'.repeat(64),userId:'12345678-1234-4123-8123-123456789abc',sessionId:'87654321-4321-4321-8321-abcdefabcdef'};
 const policy={...scope,sourcePin:pin538(source),sourcePublicKeyPem:pem538(source),linkPin:pin538(linkKey),linkPublicKeyPem:pem538(linkKey)};
 const common={...scope,linkRef:'d'.repeat(64),issuedAtMs:now538,expiresAtMs:now538+10000,authorityTransfer:false};
 const link=packet538({schema:'rosevear.comms.ql564.account-link.v1',...common},linkKey);
 const membership=(input,patch={},key=source)=>packet538({schema:'rosevear.comms.ql564.source-membership.v1',...common,challenge:input.challenge,membershipVersion:1,role:'operator',active:true,...patch},key);
 const session={userId:scope.userId,sessionId:scope.sessionId,verified:true,anonymous:false,expiresAtMs:now538+5000};
 return {args:{scope,policy,link,verifyBrowserSession:async()=>session,readMembership:async input=>membership(input),now:()=>now538},membership,session,linkKey};
}
test('QL564 requires current exact browser session and independent source-owned membership for all four apps',async()=>{
 for(const app of ['icamp','yw','devilndove','rosiedazzlers']){
 const f=fixture564(app),r=await ql564PrepareMembership(f.args);
 assert.equal(r.state,'SOURCE_MEMBERSHIP_PROJECTION_READY',JSON.stringify(r));assert.equal(r.projection.source_app,app);assert.equal(r.projection.access_role,'operator');assert.equal(r.expiresAtMs,now538+5000);assert.equal(r.grantWritten,false);assert.equal(r.canSend,false);
 const revoked=await ql564PrepareMembership({...f.args,readMembership:async input=>f.membership(input,{active:false})});assert.equal(revoked.state,'SOURCE_MEMBERSHIP_REVOCATION_READY');assert.equal(revoked.projection.active,false);
 }
});
test('QL564 rejects forged, expired, anonymous, foreign session, tenant and privileged role claims',async()=>{
 const f=fixture564();
 for(const patch of [{anonymous:true},{verified:false},{expiresAtMs:now538},{sessionId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}])assert.equal((await ql564PrepareMembership({...f.args,verifyBrowserSession:async()=>({...f.session,...patch})})).state,'HOLD');
 for(const patch of [{tenantDigest:'0'.repeat(64)},{brandDigest:'0'.repeat(64)},{role:'owner'},{role:'admin'},{membershipVersion:0},{expiresAtMs:now538},{challenge:'0'.repeat(64)},{authorityTransfer:true}])assert.equal((await ql564PrepareMembership({...f.args,readMembership:async input=>f.membership(input,patch)})).state,'HOLD');
 assert.equal((await ql564PrepareMembership({...f.args,readMembership:async input=>f.membership(input,{},f.linkKey)})).state,'HOLD');
 let saved;const readMembership=async input=>saved??(saved=f.membership(input));assert.equal((await ql564PrepareMembership({...f.args,readMembership})).state,'SOURCE_MEMBERSHIP_PROJECTION_READY');assert.equal((await ql564PrepareMembership({...f.args,readMembership})).state,'HOLD');
});
test('QL564 SQL proposal requires restrictive existing grants plus session scope and no browser write grants',()=>{
 const sql=readFileSync(fileURLToPath(new URL('../../database/proposals/ql564_source_staff_session_rls.sql',import.meta.url)),'utf8');
 assert.equal((sql.match(/AS RESTRICTIVE FOR SELECT TO authenticated/g)||[]).length,2);
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/auth\.uid\(\)/);assert.match(sql,/auth\.jwt\(\)->>'session_id'/);assert.match(sql,/auth\.jwt\(\)->>'is_anonymous'/);assert.match(sql,/REVOKE ALL ON public\.ql564_source_staff_memberships FROM PUBLIC,anon,authenticated/);assert.doesNotMatch(sql,/SECURITY DEFINER/);assert.doesNotMatch(sql,/GRANT (?:INSERT|UPDATE|DELETE|ALL) .* TO authenticated/);
});

import {openQl565DispatchGate} from './ql565-atomic-dispatch-gate.mjs';
function fixture565(root,app='icamp'){
 const f=fixture554(app),access=f.f.access,source=f.f.source,provider=key538();
 const scope={sourceApp:app,tenantDigest:f.base.scope.tenantDigest,brandDigest:f.base.scope.brandDigest,queueDigest:'9'.repeat(64)};
 const policy={...f.base.policy,...scope,capacity:3,accessPin:pin538(access),accessPublicKeyPem:pem538(access),sourcePin:pin538(source),sourcePublicKeyPem:pem538(source),providerPin:pin538(provider),providerPublicKeyPem:pem538(provider),providerAccountDigest:'8'.repeat(64)};
 const args={root,scope,policy,supervised:true,now:()=>now538},out=openQl561PrivateOutbox(args);
 const grant0=packet538({schema:'rosevear.comms.ql561.queue-grant.v1',...scope,grantRef:'4'.repeat(64),permission:'ENQUEUE_CONTROLLED_TEST_METADATA_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},access);
 const eventRef='1'.repeat(64),contentDigest='d'.repeat(64);
 const intent=packet538({schema:'rosevear.comms.ql561.source-intent.v1',...scope,grantDigest:hash538('sha256').update(canonical538(grant0)).digest('hex'),eventRef,version:1,idempotencyDigest:'2'.repeat(64),contentDigest,channel:'email',purpose:'CONTROLLED_TEST',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},source);
 let record;try{record=out.enqueue({grant:grant0,intent});assert.equal(record.state,'DURABLE_HELD_OUTBOX_COMMITTED')}finally{out.close()}
 const receipts=openQl562ReceiptIntake(args);receipts.close();
 const grant=(patch={})=>packet538({schema:'rosevear.comms.ql565.review-grant.v1',...scope,recordDigest:record.recordDigest,subjectDigest:f.base.scope.subjectDigest,businessObjectDigest:'7'.repeat(64),phase:'BEFORE_SEND',permission:'RESERVE_CONTROLLED_REVIEW_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},access);
 const notice=(input,patch={})=>packet538({schema:'rosevear.comms.ql537.notice-state.v1',...input,sourceRevision:policy.sourceRevision,currentVersion:1,currentContentDigest:contentDigest,businessState:'ACTIVE',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},source);
 return {args:{...args,consentPolicy:f.send.consentPolicy},review:{grant:grant(),readNotice:async input=>notice(input),readCurrent:async input=>f.consent(input),readPreferences:async input=>f.snapshot(input)},grant,notice,f,provider};
}
test('QL565 composes actual signed QL536/537/554 reviews with one durable local no-dispatch reservation for all four sources',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 for(const app of ['icamp','yw','devilndove','rosiedazzlers']){
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql565-')));let a,b;
 try{
 const f=fixture565(root,app);a=openQl565DispatchGate(f.args);b=openQl565DispatchGate(f.args);
 const results=await Promise.all([a.review(f.review),b.review(f.review)]);
 assert.equal(results.filter(r=>r.state==='DURABLE_REVIEW_RESERVED_NO_DISPATCH').length,1,JSON.stringify(results));
 assert.ok(results.every(r=>r.canSend===false&&r.dispatchEnabled===false&&r.providerAttempted===false));
 a.close();b.close();a=openQl565DispatchGate(f.args);
 assert.equal((await a.review(f.review)).state,'HOLD');
 assert.equal((await a.review({...f.review,grant:f.grant({phase:'RETRY'})})).state,'HOLD');
 assert.equal(a.send,undefined);
 }finally{a?.close();b?.close();fs.rmSync(root,{recursive:true,force:true})}
 }
});
test('QL565 persists terminal cancellation and supersession; fresh consent, preferences, expiry and scope veto before reservation',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 for(const patch of [{businessState:'CANCELLED'},{currentVersion:2}]){
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql565-')));let q;
 try{
 const f=fixture565(root);q=openQl565DispatchGate(f.args);
 const first=await q.review({...f.review,readNotice:async input=>f.notice(input,patch)});
 assert.equal(first.state,'HOLD');assert.equal(first.reason,patch.businessState??'SUPERSEDED');
 q.close();q=openQl565DispatchGate(f.args);let calls=0;
 const next=await q.review({...f.review,readNotice:async input=>{calls++;return f.notice(input)}});
 assert.equal(next.state,'HOLD');assert.equal(next.reason,first.reason);assert.equal(calls,0);
 assert.equal((await q.review({...f.review,grant:f.grant({businessObjectDigest:'0'.repeat(64)})})).state,'HOLD');
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
 }
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql565-')));let q;
 try{
 const f=fixture565(root);q=openQl565DispatchGate(f.args);
 for(const x of [{readCurrent:async input=>f.f.consent(input,{suppressed:true})},{readPreferences:async input=>f.f.snapshot(input,{globalUnsubscribe:true})},{readNotice:async input=>f.notice(input,{currentContentDigest:'0'.repeat(64)})},{grant:f.grant({phase:'RETRY'})},{grant:f.grant({tenantDigest:'0'.repeat(64)})}]){
 assert.equal((await q.review({...f.review,...x})).state,'HOLD');
 }
 const valid=await q.review(f.review);assert.equal(valid.state,'DURABLE_REVIEW_RESERVED_NO_DISPATCH',JSON.stringify(valid));
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
});

import {openQl566RecoveryWorkbench} from './ql566-recovery-workbench.mjs';
async function fixture566(root){
 const f=fixture565(root),q=openQl565DispatchGate(f.args);
 try{const res=await q.review(f.review);assert.equal(res.state,'DURABLE_REVIEW_RESERVED_NO_DISPATCH',JSON.stringify(res))}finally{q.close()}
 const alt=key538(),access=f.f.f.access,source=f.f.f.source;
 const policy={...f.args.policy,maxAttempts:2,routes:[{id:'provider_primary',channel:'email',pin:pin538(f.provider),publicKeyPem:pem538(f.provider)},{id:'provider_alternate',channel:'email',pin:pin538(alt),publicKeyPem:pem538(alt)}]};
 const {scope}=f.args,recordDigest=f.review.grant.payload.recordDigest,recipientDigest=f.review.grant.payload.subjectDigest;
 const digest=v=>hash538('sha256').update(canonical538(v)).digest('hex');
 const job={sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,noticeDigest:recordDigest,recipientDigest,version:1,contentDigest:'d'.repeat(64)};
 const intentDigest=digest(job),attemptDigest=digest({recordDigest,reservationGrantDigest:digest(f.review.grant),providerId:policy.routes[0].id,attempt:1});
 let clock=now538;
 const grant=(permission,patch={})=>packet538({schema:'rosevear.comms.ql566.recovery-grant.v1',...scope,recordDigest,recipientDigest,permission,issuedAtMs:clock,expiresAtMs:clock+10000,customerDataIncluded:false,authorityTransfer:false,...patch},access);
 const packet=(outcome='DEFINITIVELY_NOT_ACCEPTED',patch={},key=f.provider)=>packet538({schema:'rosevear.comms.ql538.provider-outcome.v1',intentDigest,providerId:policy.routes[0].id,channel:'email',attempt:1,attemptDigest,outcome,receiptDigest:'8'.repeat(64),observedAtMs:now538,expiresAtMs:now538+60000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const sourceRead=(input,patch={})=>packet538({schema:'rosevear.comms.ql538.source-route-review.v1',...input,currentVersion:1,consent:'SERVICE_ALLOWED',noticeState:'ACTIVE',issuedAtMs:clock,expiresAtMs:clock+10000,customerDataIncluded:false,authorityTransfer:false,...patch},source);
 return {args:{...f.args,policy,now:()=>clock},grant,packet,sourceRead,advance:ms=>{clock+=ms},alt};
}
test('QL566 durable backoff and one alternate review survive reopen, without dispatch or duplicate reservation',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql566-')));let q,b;
 try{
 const f=await fixture566(root);q=openQl566RecoveryWorkbench(f.args);
 const g=f.grant('RECORD_PROVIDER_OUTCOME_ONLY'),packet=f.packet();
 const r=q.recordOutcome({grant:g,packet});assert.equal(r.state,'RETRY_REVIEW_DUE',JSON.stringify(r));assert.equal(r.retryAtMs,now538+1000);
 assert.equal(q.recordOutcome({grant:g,packet}).duplicate,true);
 assert.equal(q.recordOutcome({grant:g,packet:f.packet('ACCEPTED')}).state,'HOLD');
 assert.equal((await q.reviewRecovery({grant:f.grant('REVIEW_ALTERNATE_ROUTE_ONLY'),readSource:async input=>f.sourceRead(input)})).state,'HOLD');
 q.close();q=openQl566RecoveryWorkbench(f.args);b=openQl566RecoveryWorkbench(f.args);f.advance(1000);
 assert.equal(q.status({grant:f.grant('READ_RECOVERY_STATUS_ONLY')}).state,'RETRY_REVIEW_DUE');
 assert.equal((await q.reviewRecovery({grant:f.grant('REVIEW_ALTERNATE_ROUTE_ONLY'),readSource:async input=>f.sourceRead(input,{consent:'DENIED'})})).state,'HOLD');
 const request={grant:f.grant('REVIEW_ALTERNATE_ROUTE_ONLY'),readSource:async input=>f.sourceRead(input)};
 const results=await Promise.all([q.reviewRecovery(request),b.reviewRecovery(request)]);
 assert.equal(results.filter(x=>x.state==='DURABLE_ALTERNATE_ROUTE_REVIEW_ONLY').length,1,JSON.stringify(results));
 assert.ok(results.every(x=>x.dispatchEnabled===false&&x.providerAttempted===false));
 assert.equal(q.status({grant:f.grant('READ_RECOVERY_STATUS_ONLY')}).reviewRecorded,true);
 assert.equal(q.send,undefined);
 }finally{q?.close();b?.close();fs.rmSync(root,{recursive:true,force:true})}
});
test('QL566 ambiguous and accepted outcomes remain held after restart; forged, foreign or mismatched attempts denied',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 for(const [outcome,state] of [['AMBIGUOUS','DEAD_LETTER_AMBIGUOUS'],['ACCEPTED','RECEIPT_FOUND']]){
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql566-')));let q;
 try{
 const f=await fixture566(root);q=openQl566RecoveryWorkbench(f.args);const grant=f.grant('RECORD_PROVIDER_OUTCOME_ONLY');
 assert.equal(q.recordOutcome({grant,packet:f.packet(outcome,{},f.alt)}).state,'HOLD');
 assert.equal(q.recordOutcome({grant,packet:f.packet(outcome,{attemptDigest:'0'.repeat(64)})}).state,'HOLD');
 assert.equal(q.recordOutcome({grant:f.grant('RECORD_PROVIDER_OUTCOME_ONLY',{tenantDigest:'0'.repeat(64)}),packet:f.packet(outcome)}).state,'HOLD');
 assert.equal(q.recordOutcome({grant,packet:f.packet(outcome)}).state,state);
 q.close();q=openQl566RecoveryWorkbench(f.args);f.advance(2000);
 assert.equal(q.status({grant:f.grant('READ_RECOVERY_STATUS_ONLY')}).state,state);
 let reads=0;assert.equal((await q.reviewRecovery({grant:f.grant('REVIEW_ALTERNATE_ROUTE_ONLY'),readSource:async input=>{reads++;return f.sourceRead(input)}})).state,'HOLD');assert.equal(reads,0);
 }finally{q?.close();fs.rmSync(root,{recursive:true,force:true})}
 }
});

import {QL567_APPS,ql567ReviewSevenSources} from './ql567-seven-source-telemetry.mjs';
function fixture567(){
 const keys=QL567_APPS.map(()=>key538()),centralKey=key538();
 const central={pin:pin538(centralKey),publicKeyPem:pem538(centralKey)};
 const sources=Object.fromEntries(QL567_APPS.map((a,i)=>[a,{pin:pin538(keys[i]),publicKeyPem:pem538(keys[i]),expectedCommit:(i+1).toString(16).repeat(40),challenge:(i+1).toString(16).repeat(64)}]));
 const signedHex=(payload,key)=>{const p=packet538(payload,key);return {payload,signature:Buffer.from(p.signature,'base64url').toString('hex')}};
 const digest=x=>hash538('sha256').update(canonical538(x)).digest('hex');
 const record=(i,patch={},ackPatch={},key=keys[i])=>{
 const appId=QL567_APPS[i],sourceCommit=sources[appId].expectedCommit,challenge=sources[appId].challenge,eventId='event_ql567_'+String(i).padStart(8,'0'),nonce=(i+1).toString(16).repeat(32);
 const sample=signedHex({schema:'rosevear.sysop.statistics.v1',protocolVersion:'1.2',appId,sourceCommit,eventId,nonce,issuedAtMs:now538-10,expiresAtMs:now538+10000,state:'UNKNOWN',challenge,metricsWindowSeconds:60,metrics:{requests:null,serverErrors:null,jobsCompleted:null,jobsFailed:null,queueDepth:i,latencyP95Ms:null,activeSessions:null},sysop:{eventKind:'HEARTBEAT',observedAtMs:now538-10,processUptimeSec:null,restartCount:null,lastRestartAtMs:null,bootTimeMs:null,rebootIsIndependentlyWitnessed:false},dataClass:'NON_SENSITIVE_AGGREGATE',tenantId:null,authorizesAction:false,...patch},key);
 const ack=signedHex({schema:'rosevear.comms.ql567.central-readback.v1',issuer:'ai-data-platform',appId,sourceCommit,eventId,nonce,challenge,sampleDigest:digest(sample),receiptId:digest(['receipt',i]),readbackDigest:digest(['readback',i]),committedReadback:true,issuedAtMs:now538,expiresAtMs:now538+10000,authorizesAction:false,...ackPatch},centralKey);
 return {sample,ack};
 };
 return {sources,central,record,nowMs:now538,centralKey};
}
test('QL567 seven separately pinned sources and central readback review preserve unknown metrics',()=>{
 const f=fixture567(),records=QL567_APPS.map((_,i)=>f.record(i)),r=ql567ReviewSevenSources({...f,records});
 assert.equal(r.reviewedCount,7,JSON.stringify(r));assert.equal(r.fieldCertified,false);assert.equal(r.liveTransportVerified,false);assert.equal(r.rows[0].metrics.requests,null);assert.equal(r.rows[0].metrics.queueDepth,0);
 const partial=ql567ReviewSevenSources({...f,records:records.slice(0,2)});assert.equal(partial.reviewedCount,2);assert.equal(partial.rows[2].metrics.queueDepth,null);
});
test('QL567 denies wrong version, foreign tenant, forged source, missing readback and duplicate samples',()=>{
 const f=fixture567();
 for(const r of [f.record(0,{sourceCommit:'f'.repeat(40)}),f.record(0,{tenantId:'private'}),f.record(0,{expiresAtMs:now538-1}),f.record(0,{}, {committedReadback:false}),f.record(0,{}, {},f.centralKey),f.record(0,{challenge:'f'.repeat(64)})])assert.equal(ql567ReviewSevenSources({...f,records:[r]}).reviewedCount,0);
 const p=f.record(0);assert.equal(ql567ReviewSevenSources({...f,records:[p,p]}).state,'HOLD');
 const other=f.record(1,{}, {receiptId:p.ack.payload.receiptId});assert.equal(ql567ReviewSevenSources({...f,records:[p,other]}).state,'HOLD');
});

import {ql568ReadCampPilot} from './ql568-camp-pilot-readback.mjs';
function fixture568(root){
 const f=fixture563(root),q=openQl561PrivateOutbox(f.f.f.args);
 let updated;try{updated=q.enqueue({grant:f.f.f.g,intent:f.f.f.intent({version:2,idempotencyDigest:'e'.repeat(64),contentDigest:'f'.repeat(64)})});assert.equal(updated.state,'DURABLE_HELD_OUTBOX_COMMITTED',JSON.stringify(updated))}finally{q.close()}
 const inbound=f.inbound(),binding=inbound.payload,policy={...f.args.policy,campRosevearTenantDigest:f.args.scope.tenantDigest};
 const b={stayDigest:'2'.repeat(64),threadDigest:binding.threadDigest,recipientDigest:binding.recipientDigest,eventRef:'1'.repeat(64),originalRecordDigest:binding.recordDigest,updatedRecordDigest:updated.recordDigest,replyEventDigest:binding.replyEventDigest,faultDigest:'d'.repeat(64),deliveryDigest:'e'.repeat(64)};
 const scope=f.args.scope,t={issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false};
 const access=f.f.f.access,sourceKey=f.f.f.source;
 const grant=(patch={},key=access)=>packet538({schema:'rosevear.comms.ql568.pilot-read-grant.v1',...scope,...b,permission:'READ_CONTROLLED_CAMP_PILOT_ONLY',...t,...patch},key);
 const source=(g,patch={},key=sourceKey)=>packet538({schema:'rosevear.comms.ql568.camp-stay-mapping.v1',...scope,...b,grantDigest:hash538('sha256').update(canonical538(g)).digest('hex'),currentVersion:2,bookingState:'CONFIRMED',consent:'SERVICE_ALLOWED',transport:'AVAILABLE',faultState:'OPEN',deliveryState:'CANCELLED',...t,...patch},key);
 const g=grant(),args={...f.args,policy,grant:g,source:source(g)};
 function fill(){
  const receipt=openQl562ReceiptIntake(f.f.args);
  try{
   assert.equal(receipt.intake({grant:f.f.grant(),consent:f.f.consent(),packet:f.f.packet('DELIVERED')}).state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED');
   const v2={recordDigest:updated.recordDigest,version:2};
   for(const [stage,eventDigest,receiptDigest,precedingAcceptanceDigest] of [['ACCEPTED','d'.repeat(64),'e'.repeat(64),null],['DELIVERED','f'.repeat(64),'0'.repeat(64),'e'.repeat(64)]]){
    const result=receipt.intake({grant:f.f.grant(v2),consent:f.f.consent(v2),packet:f.f.packet(stage,{...v2,eventDigest,receiptDigest,precedingAcceptanceDigest})});
    assert.equal(result.state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED',JSON.stringify(result));
   }
  }finally{receipt.close()}
  const replies=openQl563ReplyIntake(f.args);
  try{
   assert.equal(replies.reply({grant:f.grant(),inbound,current:f.current()}).state,'SIGNED_REPLY_COMMITTED');
   assert.equal(replies.acknowledge({grant:f.grant('ACKNOWLEDGE_CONTROLLED_REPLY_ONLY'),ack:f.ack(inbound)}).state,'SIGNED_STAFF_ACK_COMMITTED');
  }finally{replies.close()}
 }
 // Initialize the existing staff identity without inventing a reply.
 const intake=openQl563ReplyIntake(f.args);intake.close();
 return {args,grant,source,fill,sourceKey};
}
test('QL568 reads committed Camp Rosevear v1/v2, older reply and staff handover without confusing acceptance with delivery',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql568-')));
 try{
 const f=fixture568(root),before=ql568ReadCampPilot(f.args);
 assert.equal(before.state,'CONTROLLED_CAMP_PILOT_READBACK',JSON.stringify(before));assert.equal(before.steps.find(s=>s.id==='arrival-v1').state,'SIGNED_ACCEPTANCE_RECORD');assert.equal(before.steps.find(s=>s.id==='arrival-v2').state,'SAVED_NOT_DISPATCHED');assert.equal(before.allArrivalEvidenceRecorded,false);
 f.fill();const r=ql568ReadCampPilot(f.args);
 assert.equal(r.state,'CONTROLLED_CAMP_PILOT_READBACK',JSON.stringify(r));assert.equal(r.allArrivalEvidenceRecorded,true);assert.equal(r.steps.find(s=>s.id==='guest-reply-v1').state,'OLDER_VERSION_REVIEW_REQUIRED');assert.equal(r.steps.find(s=>s.id==='staff-handover').state,'SIGNED_ACK_RECORD');assert.equal(r.paidDeliveryVeto,'CANCELLED_DELIVERY');assert.equal(r.siteFaultRemainsOpen,true);assert.equal(r.oldVersionRetryDenied,true);assert.equal(r.actualDeviceJourneysVerified,false);assert.equal(r.actualProviderDeliveryVerified,false);assert.equal(r.canSend,false);
 for(const [patch,reason] of [[{consent:'OPTED_OUT'},'CONSENT_NOT_CURRENT'],[{transport:'OUTAGE'},'PROVIDER_RECHECK_REQUIRED'],[{bookingState:'CANCELLED'},'STAY_CANCELLED']])assert.equal(ql568ReadCampPilot({...f.args,source:f.source(f.args.grant,patch)}).dispatchVeto,reason);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('QL568 rejects damaged source and grant evidence and impossible queue times',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path');
 const {DatabaseSync}=await import('node:sqlite');
 for(const mutation of ["source_evidence_digest='bad'","grant_evidence_digest='bad'",
  'queued_at_ms='+(now538+1),'queued_at_ms='+(now538-1)]){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'ql568-')));
  try{
   const f=fixture568(root);f.fill();
   assert.equal(ql568ReadCampPilot(f.args).allArrivalEvidenceRecorded,true);
   const db=new DatabaseSync(path.join(root,'ql561-outbox.sqlite'));
   try{db.exec('UPDATE outbox SET '+mutation+' WHERE version=2')}finally{db.close()}
   const denied=ql568ReadCampPilot(f.args);
   assert.equal(denied.state,'HOLD',mutation);
   assert.deepEqual(denied.steps,[]);
   assert.equal(denied.canSend,false);
  }finally{fs.rmSync(root,{recursive:true,force:true})}
 }
});

test('QL568 rejects wrong tenant, forged mapping, mismatched stay, duplicate fault and delivery identity, expired scope',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),p=await import('node:path');
 const root=fs.realpathSync(fs.mkdtempSync(p.join(os.tmpdir(),'ql568-')));
 try{
 const f=fixture568(root);
 for(const patch of [{tenantDigest:'0'.repeat(64)},{currentVersion:3},{stayDigest:'0'.repeat(64)},{expiresAtMs:now538-1},{grantDigest:'0'.repeat(64)}])assert.equal(ql568ReadCampPilot({...f.args,source:f.source(f.args.grant,patch)}).state,'HOLD');
 assert.equal(ql568ReadCampPilot({...f.args,source:f.source(f.args.grant,{},key538())}).state,'HOLD');
 const g=f.grant({deliveryDigest:f.args.grant.payload.faultDigest});assert.equal(ql568ReadCampPilot({...f.args,grant:g,source:f.source(g,{deliveryDigest:g.payload.deliveryDigest})}).state,'HOLD');
 assert.equal(ql568ReadCampPilot({...f.args,supervised:false}).state,'HOLD');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('QL564 snapshots verified account link, identity scope and session expiry across async callbacks',async()=>{
 const f=fixture564(),originalScope=structuredClone(f.args.scope),originalLink=structuredClone(f.args.link),expectedExpiry=f.session.expiresAtMs;
 const r=await ql564PrepareMembership({...f.args,verifyBrowserSession:async()=>{
  f.args.link.payload.linkRef='f'.repeat(64);
  f.args.scope.brandDigest='f'.repeat(64);
  return f.session;
 },readMembership:async input=>{
  assert.equal(input.linkRef,originalLink.payload.linkRef);
  assert.equal(input.brandDigest,originalScope.brandDigest);
  f.session.expiresAtMs=now538+60000;
  return f.membership(input);
 }});
 assert.equal(r.state,'SOURCE_MEMBERSHIP_PROJECTION_READY',JSON.stringify(r));
 assert.equal(r.projection.brand_digest,originalScope.brandDigest);
 assert.equal(r.expiresAtMs,expectedExpiry);
 assert.equal(r.projection.link_receipt_digest,hash538('sha256').update(canonical538(originalLink)).digest('hex'));
 assert.equal(r.grantWritten,false);
});
test('QL564 denies a membership matching a mutated, rather than originally signed, account link',async()=>{
 const f=fixture564();
 const r=await ql564PrepareMembership({...f.args,verifyBrowserSession:async()=>{f.args.link.payload.linkRef='f'.repeat(64);return f.session},readMembership:async input=>f.membership(input,{linkRef:'f'.repeat(64)})});
 assert.equal(r.state,'HOLD');
});

import {ql564RefreshMembership,ql564ProjectionCommitter} from './ql564-source-staff-membership.mjs';
test('QL564 commits only verified membership and requires the exact committed receipt',async()=>{
 const f=fixture564(),writes=[];
 const commit=ql564ProjectionCommitter({rpc:async(name,args)=>{
  assert.equal(name,'ql564_commit_source_membership');writes.push(structuredClone(args.p_projection));
  return {data:{state:'COMMITTED',projection:args.p_projection},error:null};
 }});
 const result=await ql564RefreshMembership({...f.args,commitProjection:commit});
 assert.equal(result.state,'SOURCE_MEMBERSHIP_COMMITTED');assert.equal(result.projectionCommitted,true);
 assert.equal(result.grantWritten,false);assert.equal(result.canSend,false);assert.equal(writes.length,1);
 assert.equal(writes[0].source_app,'icamp');assert.equal(writes[0].active,true);
 const invalid=await ql564RefreshMembership({...f.args,verifyBrowserSession:async()=>({...f.session,verified:false}),commitProjection:commit});
 assert.equal(invalid.state,'HOLD');assert.equal(writes.length,1);
 const revoked=await ql564RefreshMembership({...f.args,readMembership:async i=>f.membership(i,{active:false,membershipVersion:2}),commitProjection:commit});
 assert.equal(revoked.state,'SOURCE_MEMBERSHIP_REVOCATION_COMMITTED');assert.equal(writes[1].active,false);
});
test('QL564 rejects stale, conflicting, cross-scope and expired committed results',async()=>{
 const f=fixture564();
 for(const state of ['STALE','CONFLICT'])assert.equal((await ql564RefreshMembership({...f.args,commitProjection:async()=>({state,projection:null})})).state,'HOLD');
 assert.equal((await ql564RefreshMembership({...f.args,commitProjection:async p=>({state:'COMMITTED',projection:{...p,brand_digest:'f'.repeat(64)}})})).state,'HOLD');
 let t=now538;
 const expired=await ql564RefreshMembership({...f.args,now:()=>t,commitProjection:async p=>{t=now538+5000;return {state:'COMMITTED',projection:p}}});
 assert.equal(expired.state,'HOLD');assert.equal(expired.grantWritten,false);
 assert.equal((await ql564RefreshMembership({...f.args,commitProjection:ql564ProjectionCommitter({rpc:async()=>({error:new Error('unavailable')})})})).state,'HOLD');
});

import './ql569-business-pilot.test.mjs';
import './ql572-preferences.test.mjs';
import './ql573-localized-preview.test.mjs';
import './ql574-retrieval.test.mjs';
import './ql575-inbox.test.mjs';
import './ql576-review-offer.test.mjs';
import './ql577-financial-lines.test.mjs';
import './ql578-cost-readback.test.mjs';
import './ql579-recovery.test.mjs';
import './ql580-restore.test.mjs';
import './ql581-artifacts.test.mjs';
import './ql582-readiness.test.mjs';
import './ql589-durable-restore.test.mjs';
