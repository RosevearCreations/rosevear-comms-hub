import {describe,it,expect} from 'vitest';
import {ql519BuildOldInstructionReviewQueue} from '../ql519OldInstructionResolution';
import type {Ql503DeliveryMessage,Ql503DeliveryEvent} from '../ql503DeliveryRead';
const h=(c:string)=>c.repeat(64);
const source:Ql503DeliveryMessage={source_app:'icamp',
 tenant_digest:h('a'),thread_digest:h('b'),
 message_key:'camp_rosevear_arrival_gate',
 message_version:1,content_digest:h('c'),source_packet_digest:h('d'),
 issued_at:'2026-11-29T12:00:00Z',recorded_at:'2026-11-29T12:00:01Z'};
const latest:Ql503DeliveryMessage={...source,message_version:2,
 content_digest:h('e'),source_packet_digest:h('f'),
 issued_at:'2026-11-29T12:10:00Z',recorded_at:'2026-11-29T12:10:01Z'};
const ev=(id:string,kind:Ql503DeliveryEvent['evidence_kind'],
 version=1):Ql503DeliveryEvent=>({
 source_app:'icamp',tenant_digest:h('a'),thread_digest:h('b'),
 message_key:'camp_rosevear_arrival_gate',message_version:version,
 event_id:id,evidence_kind:kind,evidence_packet_digest:h('f'),
 provider_receipt_id:kind==='INBOUND_REPLY'?null:id+'_provider',
 signed_by:kind==='INBOUND_REPLY'?'ORIGINAL_SOURCE':'INDEPENDENT_PROVIDER',
 reply_current_version:kind==='INBOUND_REPLY'?2:null,
 occurred_at:'2026-11-29T12:12:00Z',recorded_at:'2026-11-29T12:12:01Z'
});
const input={
 state:'READY',sourceApp:'icamp',tenantDigest:h('a'),
 accessRole:'operator',messages:[source,latest],
 events:[ev('event_accepted_ql519','PROVIDER_ACCEPTED'),
  ev('event_reply_ql519','INBOUND_REPLY')]
};
describe('QL519 original source RLS outdated-instruction reply review',()=>{
 it('Camp Rosevear v1 reply to replaced arrival gate v2 is visible and unresolved',()=>{
  const r=ql519BuildOldInstructionReviewQueue(input);
  expect(r.state).toBe('READY');
  expect(r.unresolvedCount).toBe(1);
  expect(r.cases).toHaveLength(1);
  expect(r.cases[0].replyToVersion).toBe(1);
  expect(r.cases[0].currentVersion).toBe(2);
  expect(r.cases[0].sourceApp).toBe('icamp');
  expect(r.cases[0].disposition).toBe('UNRESOLVED_HUMAN_REVIEW_REQUIRED');
  expect(r.cases[0].staffAction).toContain('owning application');
  expect(r.cases[0].staffAction).toContain('Do not auto-send');
  expect(r.actualGuestReplyIndependentlyVerified).toBe(false);
  expect(r.staffQueuePersisted).toBe(false);
  expect(r.correctionSent).toBe(false);
  expect(r.customerAcknowledged).toBe(false);
  expect(r.writePerformed).toBe(false);
  expect(r.canSend).toBe(false);
 });
 it('saved-only and current-version replies do not create outdated instruction queue cases',()=>{
  const a=ql519BuildOldInstructionReviewQueue({...input,events:[]});
  expect(a.state).toBe('READY');expect(a.unresolvedCount).toBe(0);
  const b=ql519BuildOldInstructionReviewQueue({...input,
   events:[{...ev('event_reply_latest','INBOUND_REPLY',2),
    reply_current_version:2}]});
  expect(b.state).toBe('READY');expect(b.unresolvedCount).toBe(0);
 });
 it('does not trust client brand selection, missing RLS grant or foreign tenant',()=>{
  for(const change of [
   {state:'AUTH_REQUIRED'},{state:'TENANT_GRANT_MISSING'},
   {accessRole:null},{accessRole:'customer'},{sourceApp:'unknown'},
   {tenantDigest:h('b')},{messages:[{...source,tenant_digest:h('f')},latest]},
   {events:[{...ev('event_reply_ql519','INBOUND_REPLY'),tenant_digest:h('f')}]}
  ]){
   const r=ql519BuildOldInstructionReviewQueue({...input,...change});
   expect(r.state).toBe('HOLD');
   expect(r.cases).toEqual([]);
   expect(r.canSend).toBe(false);
  }
 });
 it('rejects missing latest version, false source signer and conflicting events',()=>{
  for(const change of [
   {messages:[source]},
   {messages:[source,source,latest]},
   {events:[{...ev('event_reply_ql519','INBOUND_REPLY'),
    signed_by:'INDEPENDENT_PROVIDER' as const}]},
   {events:[{...ev('event_reply_ql519','INBOUND_REPLY'),
    reply_current_version:3}]},
   {events:[{...ev('event_reply_ql519','INBOUND_REPLY'),
    evidence_packet_digest:'bad'}]},
   {events:[ev('event_reply_ql519','INBOUND_REPLY'),
    ev('event_reply_ql519','INBOUND_REPLY')]},
   {events:[ev('event_delivered_without_accepted','PROVIDER_DELIVERED'),
    ev('event_reply_ql519','INBOUND_REPLY')]}
  ]){
   const r=ql519BuildOldInstructionReviewQueue({...input,...change});
   expect(r.state).toBe('HOLD');
   expect(r.correctionSent).toBe(false);
  }
 });
 it('multiple old replies are separate unresolved cases and have stable ordering',()=>{
  const one=ev('event_reply_one_ql519','INBOUND_REPLY');
  const two={...ev('event_reply_two_ql519','INBOUND_REPLY'),
   occurred_at:'2026-11-29T12:13:00Z'};
  const r=ql519BuildOldInstructionReviewQueue({...input,
   events:[ev('event_accepted_ql519','PROVIDER_ACCEPTED'),two,one]});
  expect(r.state).toBe('READY');
  expect(r.cases.map(v=>v.caseId)).toEqual([
   'event_reply_one_ql519','event_reply_two_ql519']);
  expect(r.unresolvedCount).toBe(2);
 });
});


describe('QL528 Camp Rosevear historical gate instruction review continuity',()=>{
 const third:Ql503DeliveryMessage={...latest,message_version:3,
  content_digest:h('1'),source_packet_digest:h('2'),
  issued_at:'2026-11-29T12:20:00Z',recorded_at:'2026-11-29T12:20:01Z'};
 it('preserves an unresolved reply to v1 that recorded v2 current when v3 is later published',()=>{
  const r=ql519BuildOldInstructionReviewQueue({...input,messages:[source,latest,third]});
  expect(r.state).toBe('READY');expect(r.unresolvedCount).toBe(1);
  expect(r.cases[0].replyToVersion).toBe(1);expect(r.cases[0].currentVersion).toBe(3);
  expect(r.cases[0].caseId).toBe('event_reply_ql519');
  expect(r.canSend).toBe(false);expect(r.customerAcknowledged).toBe(false);
 });
 it('does not retroactively treat a once-current reply as an outdated reply',()=>{
  const old={...ev('event_reply_once_current','INBOUND_REPLY',1),reply_current_version:1,
   occurred_at:'2026-11-29T12:05:00Z'};
  const r=ql519BuildOldInstructionReviewQueue({...input,messages:[source,latest,third],events:[old]});
  expect(r.state).toBe('READY');expect(r.unresolvedCount).toBe(0);
  expect(r.canSend).toBe(false);
 });
 it('holds when the claimed historical current version is absent from the scoped readback',()=>{
  const r=ql519BuildOldInstructionReviewQueue({...input,messages:[source,third]});
  expect(r.state).toBe('HOLD');expect(r.cases).toEqual([]);
  expect(r.actualGuestReplyIndependentlyVerified).toBe(false);
 });
});
