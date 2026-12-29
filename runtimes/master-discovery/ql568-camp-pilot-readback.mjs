/** QL568 — supervised Camp Rosevear controlled-pilot readback.
 * Reads QL561/562/563 committed private metadata in one SQLite snapshot.
 * Requires a current separately signed source mapping and access grant.
 * No browser credentials, delivery, reservation/folio writes or gate controls.
 */
import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,realpathSync} from 'node:fs';
import {resolve,isAbsolute,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];
const B=['stayDigest','threadDigest','recipientDigest','eventRef','originalRecordDigest','updatedRecordDigest','replyEventDigest','faultDigest','deliveryDigest'];
const T=['issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const G=['schema',...SC,...B,'permission',...T];
const S=['schema',...SC,...B,'grantDigest','currentVersion','bookingState','consent','transport','faultState','deliveryState',...T];
const flags={canSend:false,dispatchEnabled:false,customerWrites:false,folioWrites:false,gateAccessAuthorized:false,fieldCertified:false,liveGuestSessionVerified:false,liveStaffSessionVerified:false,actualProviderDeliveryVerified:false};
const hold=reason=>({...flags,state:'HOLD',reason,steps:[]});
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const fresh=(p,t)=>ms(t)&&ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000&&p.customerDataIncluded===false&&p.authorityTransfer===false;
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
function safeFile(root){
 if(typeof root!=='string'||!isAbsolute(root))throw Error('ROOT');
 const r=resolve(root),st=lstatSync(r);
 if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(r)!==r||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw Error('ROOT');
 const p=join(r,'ql561-outbox.sqlite');
 for(const n of [p,p+'-journal',p+'-wal',p+'-shm']){const f=lstatSync(n,{throwIfNoEntry:false});if(!f){if(n===p)throw Error('MISSING_OUTBOX');continue}if(!f.isFile()||f.isSymbolicLink()||f.nlink!==1||(process.platform!=='win32'&&(f.mode&0o077)!==0))throw Error('FILE')}
 return p;
}
export function ql568ReadCampPilot({root,scope,policy,grant,source,supervised=false,now=()=>Date.now()}={}){
 let db;
 try{
  if(supervised!==true||!exact(scope,SC)||scope.sourceApp!=='icamp'||!SC.slice(1).every(k=>hex(scope[k]))||!same(policy,scope,SC)||policy.campRosevearTenantDigest!==scope.tenantDigest||new Set([policy.accessPin,policy.sourcePin,policy.providerPin,policy.staffPin]).size!==4||!hex(policy.providerAccountDigest)||!hex(policy.staffDigest))return hold('CAMP_ROSEVEAR_PRIVATE_SCOPE_REQUIRED');
  const ak=pin(policy.accessPublicKeyPem,policy.accessPin),sk=pin(policy.sourcePublicKeyPem,policy.sourcePin);
  pin(policy.providerPublicKeyPem,policy.providerPin);pin(policy.staffPublicKeyPem,policy.staffPin);
  const t=now();
  if(!signed(grant,ak,G)||!signed(source,sk,S))return hold('INDEPENDENT_ACCESS_AND_SOURCE_MAPPING_REQUIRED');
  const g=grant.payload,s=source.payload;
  if(g.schema!=='rosevear.comms.ql568.pilot-read-grant.v1'||s.schema!=='rosevear.comms.ql568.camp-stay-mapping.v1'||!same(g,scope,SC)||!same(s,g,[...SC,...B])||!B.every(k=>hex(g[k]))||new Set([g.stayDigest,g.threadDigest,g.originalRecordDigest,g.updatedRecordDigest,g.faultDigest,g.deliveryDigest]).size!==6||g.permission!=='READ_CONTROLLED_CAMP_PILOT_ONLY'||s.grantDigest!==dig(grant)||!fresh(g,t)||!fresh(s,t)||s.issuedAtMs<g.issuedAtMs||s.currentVersion!==2||!['CONFIRMED','CHECKED_IN','CANCELLED'].includes(s.bookingState)||!['SERVICE_ALLOWED','OPTED_OUT','UNKNOWN'].includes(s.consent)||!['AVAILABLE','OUTAGE','UNKNOWN'].includes(s.transport)||!['OPEN','IN_PROGRESS','RESOLVED'].includes(s.faultState)||!['REQUESTED','CONFIRMED','CANCELLED','FULFILLED'].includes(s.deliveryState))return hold('CURRENT_SOURCE_PILOT_MAPPING_DENIED');
  db=new DatabaseSync(safeFile(root),{readOnly:true});db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF; BEGIN;');
  const id=db.prepare('SELECT * FROM identity WHERE id=1').get(),p=db.prepare('SELECT * FROM ql562_provider_identity WHERE id=1').get(),staff=db.prepare('SELECT * FROM ql563_staff_identity WHERE id=1').get();
  if(!id||id.scope_digest!==dig(scope)||id.access_pin!==policy.accessPin||id.source_pin!==policy.sourcePin||!p||p.provider_pin!==policy.providerPin||p.provider_account!==policy.providerAccountDigest||!staff||staff.staff_pin!==policy.staffPin||staff.staff_digest!==policy.staffDigest)throw Error('LEDGER_SCOPE');
  const readVersion=(d,v)=>{
   const r=db.prepare('SELECT * FROM outbox WHERE record_digest=?').get(d);
   if(!r)return null;
   if(r.event_ref!==g.eventRef||r.version!==v||r.state!=='HELD_NO_DISPATCH'||r.purpose!=='CONTROLLED_TEST'||!hex(r.content_digest)||!hex(r.idempotency_digest)||!['email','sms'].includes(r.channel)||dig({...scope,eventRef:r.event_ref,version:r.version,idempotencyDigest:r.idempotency_digest,contentDigest:r.content_digest,channel:r.channel,purpose:r.purpose})!==d)throw Error('VERSION_SCOPE');
   if(!hex(r.source_evidence_digest)||!hex(r.grant_evidence_digest)||
      !ms(r.queued_at_ms)||r.queued_at_ms>t)throw Error('OUTBOX_EVIDENCE');
   const a=db.prepare("SELECT * FROM ql562_receipts WHERE record_digest=? AND stage='ACCEPTED'").get(d),b=db.prepare("SELECT * FROM ql562_receipts WHERE record_digest=? AND stage='DELIVERED'").get(d);
   for(const x of [a,b])if(x&&(x.recipient_digest!==g.recipientDigest||!hex(x.receipt_digest)||!hex(x.packet_digest)||!hex(x.event_digest)||!ms(x.observed_at_ms)||x.observed_at_ms<r.queued_at_ms||x.observed_at_ms>t))throw Error('RECEIPT_SCOPE');
   if(a&&a.preceding_digest!==null||b&&(!a||b.preceding_digest!==a.receipt_digest||b.receipt_digest===a.receipt_digest||b.observed_at_ms<a.observed_at_ms))throw Error('RECEIPT_ORDER');
   return {r,a,b};
  };
  const v1=readVersion(g.originalRecordDigest,1),v2=readVersion(g.updatedRecordDigest,2);
  if(v1&&v2&&(v2.r.queued_at_ms<v1.r.queued_at_ms||v1.r.content_digest===v2.r.content_digest||v1.r.channel!==v2.r.channel))throw Error('REVISION_CONFLICT');
  if(db.prepare('SELECT 1 FROM outbox WHERE event_ref=? AND version>2').get(g.eventRef))throw Error('SUPERSEDED_PILOT');
  const reply=db.prepare('SELECT * FROM ql563_replies WHERE reply_event_digest=?').get(g.replyEventDigest);
  if(reply&&(!v1?.a||reply.record_digest!==g.originalRecordDigest||reply.recipient_digest!==g.recipientDigest||reply.thread_digest!==g.threadDigest||reply.reply_version!==1||reply.current_version!==2||reply.accepted_receipt_digest!==v1.a.receipt_digest||!hex(reply.reply_digest)||!hex(reply.packet_digest)||!ms(reply.received_at_ms)||reply.received_at_ms<v1.a.observed_at_ms||reply.received_at_ms>t))throw Error('REPLY_SCOPE');
  const ack=db.prepare('SELECT * FROM ql563_acknowledgments WHERE reply_event_digest=?').get(g.replyEventDigest);
  if(ack&&(!reply||ack.staff_digest!==policy.staffDigest||!hex(ack.packet_digest)||!hex(ack.ack_event_digest)||!ms(ack.acknowledged_at_ms)||ack.acknowledged_at_ms<reply.received_at_ms||ack.acknowledged_at_ms>t))throw Error('ACK_SCOPE');
  const at=now();if(at<t||!fresh(g,at)||!fresh(s,at))throw Error('EXPIRED');
  const status=v=>!v?'MISSING':v.b?'SIGNED_DELIVERY_RECORD':v.a?'SIGNED_ACCEPTANCE_RECORD':'SAVED_NOT_DISPATCHED';
  const veto=s.bookingState==='CANCELLED'?'STAY_CANCELLED':s.consent!=='SERVICE_ALLOWED'?'CONSENT_NOT_CURRENT':s.transport!=='AVAILABLE'?'PROVIDER_RECHECK_REQUIRED':null;
  const steps=[{id:'booking',state:s.bookingState,source:'SIGNED_SOURCE_MAPPING'},{id:'arrival-v1',state:status(v1),superseded:true},{id:'arrival-v2',state:status(v2),superseded:false},{id:'guest-reply-v1',state:reply?'OLDER_VERSION_REVIEW_REQUIRED':'MISSING'},{id:'staff-handover',state:ack?'SIGNED_ACK_RECORD':'MISSING'},{id:'site-fault',state:s.faultState,source:'SIGNED_SOURCE_MAPPING'},{id:'paid-delivery',state:s.deliveryState,source:'SIGNED_SOURCE_MAPPING'}];
  db.exec('COMMIT');
  return {...flags,state:'CONTROLLED_CAMP_PILOT_READBACK',steps,dispatchVeto:veto,paidDeliveryVeto:s.deliveryState==='CANCELLED'?'CANCELLED_DELIVERY':veto,siteFaultRemainsOpen:s.faultState!=='RESOLVED',oldVersionRetryDenied:true,committedReadback:true,allArrivalEvidenceRecorded:!!(v1?.b&&v2?.b&&reply&&ack),actualDeviceJourneysVerified:false};
 }catch{return hold('PILOT_SCOPE_OR_COMMITTED_READBACK_DENIED')}finally{if(db)db.close()}
}
