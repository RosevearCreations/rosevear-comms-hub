/**
 * QL-519 — read-only original staff resolution queue for responses to
 * superseded instructions. Uses only QL-503 authenticated RLS-scoped source
 * messages and inbound signed evidence metadata. NO writes, messages,
 * provider network operations, recipient contact, or invented acknowledgments.
 */
import type {Ql503DeliveryMessage,Ql503DeliveryEvent} from './ql503DeliveryRead';
import {ql518BuildVersionTimeline} from './ql518VersionTimeline';
export type Ql519Case={
 caseId:string;sourceApp:string;tenantDigest:string;threadDigest:string;
 messageKey:string;replyToVersion:number;currentVersion:number;
 replyEvidenceDigest:string;occurredAt:string;
 disposition:'UNRESOLVED_HUMAN_REVIEW_REQUIRED';
 staffAction:string;
};
export type Ql519Review={
 state:'READY'|'HOLD';reason:string;cases:readonly Ql519Case[];
 unresolvedCount:number;staffQueuePersisted:false;
 actualGuestReplyIndependentlyVerified:false;providerDeliveredVerified:false;
 correctionSent:false;customerAcknowledged:false;writePerformed:false;
 canSend:false;automaticResolution:false;
};
const HEX=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{8,96}$/;
const held=(reason:string):Ql519Review=>({
 state:'HOLD',reason,cases:[],unresolvedCount:0,
 staffQueuePersisted:false,actualGuestReplyIndependentlyVerified:false,
 providerDeliveredVerified:false,correctionSent:false,
 customerAcknowledged:false,writePerformed:false,canSend:false,
 automaticResolution:false
});
const key=(x:{source_app:string;tenant_digest:string;
 thread_digest:string;message_key:string})=>[
 x.source_app,x.tenant_digest,x.thread_digest,x.message_key].join(':');
/**
 * Do not use a brand switcher to grant tenant access. Caller MUST provide
 * only an original QL503 READY response already authenticated by server RLS.
 * A claim is visible for review but never proof of physical guest contact.
 */
export function ql519BuildOldInstructionReviewQueue(input:{
 state:string;sourceApp:string;tenantDigest:string|null;
 accessRole:string|null;
 messages:readonly Ql503DeliveryMessage[];
 events:readonly Ql503DeliveryEvent[];
}):Ql519Review{
 if(!input||input.state!=='READY'||
  !['operator','auditor'].includes(input.accessRole??'')||
  !['icamp','yw','rosiedazzlers','devilndove'].includes(input.sourceApp)||
  !HEX.test(input.tenantDigest??'')||
  !Array.isArray(input.messages)||!Array.isArray(input.events))
  return held('AUTHENTICATED_SOURCE_TENANT_STAFF_GRANT_REQUIRED');
 const tenant=input.tenantDigest;
 if(input.messages.length>25||input.events.length>75)
  return held('ORIGINAL_READ_SCOPE_EXCEEDED');
 const groups=new Map<string,Ql503DeliveryMessage[]>();
 const versions=new Set<string>();
 for(const m of input.messages){
  if(m.source_app!==input.sourceApp||m.tenant_digest!==tenant||
   !HEX.test(m.thread_digest)||!HEX.test(m.content_digest)||
   !HEX.test(m.source_packet_digest)||!ID.test(m.message_key)||
   !Number.isSafeInteger(m.message_version)||m.message_version<1||
   !Number.isFinite(Date.parse(m.issued_at)))return held('INVALID_TENANT_MESSAGE_PROJECTION');
  const unique=key(m)+':'+m.message_version;
  if(versions.has(unique))return held('DUPLICATE_OR_CONFLICTING_SOURCE_VERSIONS');
  versions.add(unique);
  const group=key(m);groups.set(group,[...(groups.get(group)??[]),m]);
 }
 const ids=new Set<string>();
 for(const e of input.events){
  if(e.source_app!==input.sourceApp||e.tenant_digest!==tenant||
   !HEX.test(e.thread_digest)||!ID.test(e.message_key)||
   !ID.test(e.event_id)||ids.has(e.event_id)||
   !HEX.test(e.evidence_packet_digest)||
   !Number.isSafeInteger(e.message_version)||e.message_version<1||
   !Number.isFinite(Date.parse(e.occurred_at))||
   !['PROVIDER_ACCEPTED','PROVIDER_DELIVERED','INBOUND_REPLY'].includes(e.evidence_kind))
   return held('INVALID_OR_DUPLICATE_TENANT_EVENT');
  ids.add(e.event_id);
  if(!versions.has(key(e)+':'+e.message_version))
   return held('EVENT_ORIGINAL_SOURCE_VERSION_NOT_PRESENT');
 }
 const found:Ql519Case[]=[];
 for(const [thread,ms] of groups){
  const relevant=input.events.filter(e=>key(e)===thread);
  const latest=Math.max(...ms.map(m=>m.message_version));
  for(const m of ms){
   const v=ql518BuildVersionTimeline(m,ms,relevant);
   if(v.state!=='READY')return held('QL518_TIMELINE_EVIDENCE_UNVERIFIED');
   if(m.message_version>=latest)continue;
   for(const event of relevant.filter(e=>e.message_version===m.message_version&&
    e.evidence_kind==='INBOUND_REPLY')){
    if(event.signed_by!=='ORIGINAL_SOURCE'||
     event.provider_receipt_id!==null||
     !Number.isSafeInteger(event.reply_current_version)||
     !ms.some(v=>v.message_version===event.reply_current_version))
     return held('ORIGINAL_OLD_REPLY_SOURCE_SIGNATURE_OR_LATEST_VERSION_UNVERIFIED');
    // A reply records the current version at its original occurrence, not
    // at today's readback. Never reinterpret a previously current-version
    // reply as an outdated reply simply because another version was issued.
    if((event.reply_current_version??0)<=m.message_version)continue;
    found.push({
     caseId:event.event_id,sourceApp:m.source_app,
     tenantDigest:m.tenant_digest,threadDigest:m.thread_digest,
     messageKey:m.message_key,replyToVersion:m.message_version,
     currentVersion:latest,replyEvidenceDigest:event.evidence_packet_digest,
     occurredAt:event.occurred_at,
     disposition:'UNRESOLVED_HUMAN_REVIEW_REQUIRED',
     staffAction:'Review the original v'+m.message_version+
      ' reply against currently approved v'+latest+
      ' instructions in the owning application; confirm guest consent and recipient before any separately authorized follow-up. Do not auto-send.'
    });
   }
  }
 }
 found.sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)||
  a.caseId.localeCompare(b.caseId));
 return {state:'READY',
  reason:'Authenticated tenant RLS metadata only; no staff queue write or customer receipt proof',
  cases:found,unresolvedCount:found.length,
  staffQueuePersisted:false,actualGuestReplyIndependentlyVerified:false,
  providerDeliveredVerified:false,correctionSent:false,
  customerAcknowledged:false,writePerformed:false,canSend:false,
  automaticResolution:false};
}
