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
