/**
 * QL-518: original Comms QL503 RLS-scoped versioned customer communication
 * timeline. Read-only source metadata. Signed provider claims are never
 * independent proof of delivery, human read, or authorization to send.
 */
import type {Ql503DeliveryMessage,Ql503DeliveryEvent} from './ql503DeliveryRead';
export type Ql518Stage='SAVED'|'PROVIDER_ACCEPTED_CLAIM'|
 'PROVIDER_DELIVERED_CLAIM'|'REPLIED_CLAIM'|'SUPERSEDED'|
 'UNRESOLVED_OLD_VERSION_REPLY';
export type Ql518Entry={
 stage:Ql518Stage;label:string;source:'SOURCE'|'PROVIDER_CLAIM'|'STAFF_REVIEW';
 occurredAt:string|null;
};
export type Ql518Timeline={
 state:'READY'|'HOLD';reason:string;entries:readonly Ql518Entry[];
 latestVersion:number;messageVersion:number;
 humanAcknowledged:false;liveProviderDeliveredVerified:false;
 customerContacted:false;canSend:false;staffWritePerformed:false;
};
const H=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{8,96}$/;
const held=(reason:string,v:number):Ql518Timeline=>({
 state:'HOLD',reason,entries:[],latestVersion:v,messageVersion:v,
 humanAcknowledged:false,liveProviderDeliveredVerified:false,
 customerContacted:false,canSend:false,staffWritePerformed:false
});
export function ql518BuildVersionTimeline(m:Ql503DeliveryMessage,
 all:readonly Ql503DeliveryMessage[],
 events:readonly Ql503DeliveryEvent[]):Ql518Timeline{
 if(!m||!H.test(m.tenant_digest)||!H.test(m.thread_digest)||
  !H.test(m.content_digest)||!ID.test(m.message_key)||
  !Number.isSafeInteger(m.message_version)||m.message_version<1||
  !Number.isFinite(Date.parse(m.issued_at)))
  return held('INVALID_ORIGINAL_SOURCE_MESSAGE',m?.message_version??0);
 const scope=(v:Ql503DeliveryMessage|Ql503DeliveryEvent)=>
  v.source_app===m.source_app&&v.tenant_digest===m.tenant_digest&&
  v.thread_digest===m.thread_digest&&v.message_key===m.message_key;
 const versions=all.filter(v=>scope(v)&&Number.isSafeInteger(v.message_version)&&
  v.message_version>0&&H.test(v.content_digest));
 if(!versions.some(v=>v.message_version===m.message_version&&
  v.content_digest===m.content_digest))
  return held('SOURCE_VERSION_OR_CONTENT_HASH_MISSING',m.message_version);
 const latest=Math.max(...versions.map(v=>v.message_version));
 const relevant=events.filter(e=>scope(e)&&e.message_version===m.message_version);
 const ids=new Set<string>();
 for(const e of relevant){
  if(!ID.test(e.event_id)||ids.has(e.event_id)||
   !H.test(e.evidence_packet_digest)||
   !Number.isFinite(Date.parse(e.occurred_at))||
   !['PROVIDER_ACCEPTED','PROVIDER_DELIVERED','INBOUND_REPLY']
    .includes(e.evidence_kind)||
   (e.evidence_kind==='INBOUND_REPLY'
    ?e.signed_by!=='ORIGINAL_SOURCE'||e.provider_receipt_id!==null
    :e.signed_by!=='INDEPENDENT_PROVIDER'||
      !ID.test(e.provider_receipt_id??'')))
   return held('DUPLICATE_OR_UNTRUSTED_EVIDENCE',m.message_version);
  ids.add(e.event_id);
 }
 const accepted=relevant.filter(e=>e.evidence_kind==='PROVIDER_ACCEPTED');
 const delivered=relevant.filter(e=>e.evidence_kind==='PROVIDER_DELIVERED');
 const replies=relevant.filter(e=>e.evidence_kind==='INBOUND_REPLY');
 if(accepted.length>1||delivered.length>1||
  (delivered.length>0&&(accepted.length!==1||
   Date.parse(delivered[0].occurred_at)<Date.parse(accepted[0].occurred_at))))
  return held('DELIVERED_REQUIRES_PRIOR_ACCEPTED_CLAIM',m.message_version);
 if(replies.some(r=>!Number.isSafeInteger(r.reply_current_version)||
  (r.reply_current_version??0)<m.message_version||
  (r.reply_current_version??0)>latest))
  return held('REPLY_SOURCE_VERSION_UNVERIFIED',m.message_version);
 const entries:Ql518Entry[]=[{stage:'SAVED',
  label:'Saved source version',source:'SOURCE',occurredAt:m.issued_at}];
 if(accepted.length)entries.push({stage:'PROVIDER_ACCEPTED_CLAIM',
  label:'Provider-signed ACCEPTED claim (not delivery)',
  source:'PROVIDER_CLAIM',occurredAt:accepted[0].occurred_at});
 if(delivered.length)entries.push({stage:'PROVIDER_DELIVERED_CLAIM',
  label:'Provider-signed DELIVERED claim (not human read)',
  source:'PROVIDER_CLAIM',occurredAt:delivered[0].occurred_at});
 for(const r of replies)entries.push({stage:'REPLIED_CLAIM',
  label:'Signed inbound reply claim (staff review not certified)',
  source:'SOURCE',occurredAt:r.occurred_at});
 if(m.message_version<latest)entries.push({stage:'SUPERSEDED',
  label:'Superseded by v'+latest,source:'SOURCE',occurredAt:null});
 if(replies.some(r=>(r.reply_current_version??0)>m.message_version))
  entries.push({stage:'UNRESOLVED_OLD_VERSION_REPLY',
   label:'Old-version reply needs staff review against latest v'+latest,
   source:'STAFF_REVIEW',occurredAt:null});
 return {state:'READY',reason:'Source-scoped recorded event types',
  entries,latestVersion:latest,messageVersion:m.message_version,
  humanAcknowledged:false,liveProviderDeliveredVerified:false,
  customerContacted:false,canSend:false,staffWritePerformed:false};
}
