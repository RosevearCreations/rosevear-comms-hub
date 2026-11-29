import {describe,it,expect} from 'vitest';
import {ql518BuildVersionTimeline} from '../ql518VersionTimeline';
import type {Ql503DeliveryMessage,Ql503DeliveryEvent} from '../ql503DeliveryRead';
const h=(c:string)=>c.repeat(64);
const original:Ql503DeliveryMessage={source_app:'icamp',
 tenant_digest:h('a'),thread_digest:h('b'),
 message_key:'camp_rosevear_gate_instructions',
 message_version:1,content_digest:h('c'),source_packet_digest:h('d'),
 issued_at:'2026-11-29T12:00:00Z',recorded_at:'2026-11-29T12:00:01Z'};
const v2={...original,message_version:2,content_digest:h('e')};
const event=(kind:Ql503DeliveryEvent['evidence_kind'],n:number,
 timestamp='2026-11-29T12:05:00Z'):Ql503DeliveryEvent=>({
 source_app:'icamp',tenant_digest:h('a'),thread_digest:h('b'),
 message_key:original.message_key,message_version:1,
 event_id:'ql518_event_'+n,evidence_kind:kind,evidence_packet_digest:h('f'),
 provider_receipt_id:kind==='INBOUND_REPLY'?null:'receipt_ql518_'+n,
 signed_by:kind==='INBOUND_REPLY'?'ORIGINAL_SOURCE':'INDEPENDENT_PROVIDER',
 reply_current_version:kind==='INBOUND_REPLY'?2:null,
 occurred_at:timestamp,recorded_at:timestamp
});
describe('QL-518 existing RLS-backed versioned communication timeline',()=>{
 it('distinguishes saved/accepted/delivered/reply/superseded/unresolved with no ACK',()=>{
  const e=[event('PROVIDER_ACCEPTED',1),
   event('PROVIDER_DELIVERED',2,'2026-11-29T12:06:00Z'),
   event('INBOUND_REPLY',3,'2026-11-29T12:07:00Z')];
  const x=ql518BuildVersionTimeline(original,[original,v2],e);
  expect(x.state).toBe('READY');
  expect(x.entries.map(z=>z.stage)).toEqual([
   'SAVED','PROVIDER_ACCEPTED_CLAIM','PROVIDER_DELIVERED_CLAIM',
   'REPLIED_CLAIM','SUPERSEDED','UNRESOLVED_OLD_VERSION_REPLY']);
  expect(x.latestVersion).toBe(2);
  expect(x.humanAcknowledged).toBe(false);
  expect(x.liveProviderDeliveredVerified).toBe(false);
  expect(x.canSend).toBe(false);
  expect(x.customerContacted).toBe(false);
 });
 it('saved-only metadata is not accepted, delivered, or human read',()=>{
  const x=ql518BuildVersionTimeline(v2,[original,v2],[]);
  expect(x.entries.map(z=>z.stage)).toEqual(['SAVED']);
  expect(x.humanAcknowledged).toBe(false);
 });
 it('accepted is separate from delivered and delivery cannot precede acceptance',()=>{
  const a=ql518BuildVersionTimeline(original,[original],[event('PROVIDER_ACCEPTED',1)]);
  expect(a.entries.map(e=>e.stage)).toEqual(['SAVED','PROVIDER_ACCEPTED_CLAIM']);
  expect(ql518BuildVersionTimeline(original,[original],
   [event('PROVIDER_DELIVERED',2)]).state).toBe('HOLD');
  expect(ql518BuildVersionTimeline(original,[original],
   [event('PROVIDER_ACCEPTED',1),
    event('PROVIDER_DELIVERED',2,'2026-11-29T12:04:00Z')]).state).toBe('HOLD');
 });
 it('requires exact source version and rejects forged/duplicate evidence',()=>{
  const a=event('PROVIDER_ACCEPTED',1);
  expect(ql518BuildVersionTimeline(original,[original],[a,a]).state).toBe('HOLD');
  expect(ql518BuildVersionTimeline(original,[original],
   [{...a,signed_by:'ORIGINAL_SOURCE'}]).state).toBe('HOLD');
  expect(ql518BuildVersionTimeline(original,[original],
   [{...a,evidence_packet_digest:'wrong'}]).state).toBe('HOLD');
  expect(ql518BuildVersionTimeline(original,[v2],[]).state).toBe('HOLD');
  expect(ql518BuildVersionTimeline(original,[original],
   [{...event('INBOUND_REPLY',3),reply_current_version:3}]).state).toBe('HOLD');
  const foreign=ql518BuildVersionTimeline(original,[original],
   [{...event('PROVIDER_DELIVERED',2),tenant_digest:h('f')}]);
  expect(foreign.state).toBe('READY');
  expect(foreign.entries.map(e=>e.stage)).toEqual(['SAVED']);
 });
});
