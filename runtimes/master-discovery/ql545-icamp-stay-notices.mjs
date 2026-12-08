/** QL545: iCamp source-owned guest communications review, never access, billing or dispatch authority. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql540ReadCustomerContext} from './ql540-customer-context.mjs';
const H=/^[a-f0-9]{64}$/;
const SCOPE=['sourceApp','tenantDigest','contactRef','operatorDigest'];
const REQ=['threadRef','stayRef','stayVersion','noticeRef','noticeVersion','contentDigest'];
const FIELDS=['schema',...SCOPE,...REQ,'contextDigest','contextVersion','sourceRevision','challenge','kind','currentNoticeVersion','currentContentDigest','stayState','itemState','staffState','consent','transport','replyPacket','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const REPLY=['schema','sourceApp','tenantDigest','contactRef','threadRef','stayRef','noticeRef','noticeVersion','contentDigest','replyRef','action','authentication','occurredAtMs','customerDataIncluded','authorityTransfer'];
const hex=x=>typeof x==='string'&&H.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const exact=(o,ks)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const privateOnly=x=>x.customerDataIncluded===false&&x.authorityTransfer===false;
const flags={canSend:false,folioWrites:false,reservationWrites:false,maintenanceWrites:false,gateAccessAuthorized:false,fieldCertified:false,guestReplyIndependentlyObserved:false};
const hold=reason=>({...flags,state:'HOLD',reason});
const kinds={ARRIVAL_CHANGE:['OPEN','UPDATED'],SITE_FAULT:['OPEN','IN_PROGRESS','RESOLVED'],PAID_DELIVERY:['REQUESTED','CONFIRMED','FULFILLED','CANCELLED'],STAFF_UPDATE:['OPEN','UPDATED'],DEPARTURE_REMINDER:['OPEN','UPDATED']};
function pin(pem,expected){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(expected)||hash(k.export({type:'spki',format:'der'}))!==expected)throw Error('PIN');return k}
function signed(packet,k,fields){if(!exact(packet,['payload','signature'])||!exact(packet.payload,fields)||typeof packet.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(packet.signature))return false;const s=Buffer.from(packet.signature,'base64url');return s.length===64&&s.toString('base64url')===packet.signature&&verify(null,Buffer.from(canonicalize(packet.payload)),k,s)}
/** The private iCamp adapter must establish the actual reservation, thread and notice
 * association, current consent, transport status and item type from source records.
 * Guest-action signer is separately pinned; a provider delivery is not a guest reply.
 * No sends, mutation or durable replay authority are provided. */
export async function ql545ReviewStayNotice({scope,policy,grant,readCurrent,request,readNotice,replyPolicy,now=()=>Date.now()}={}){
 try{
  if(scope?.sourceApp!=='icamp'||!exact(request,REQ)||!['threadRef','stayRef','noticeRef','contentDigest'].every(k=>hex(request[k]))||!ms(request.stayVersion)||!ms(request.noticeVersion)||typeof readNotice!=='function')return hold('EXACT_ICAMP_STAY_NOTICE_REQUIRED');
  const ctx=await ql540ReadCustomerContext({scope,policy,grant,readCurrent,now});
  if(ctx.state!=='SOURCE_CONTEXT_READ_ONLY'||!ctx.conversations.some(t=>t.threadRef===request.threadRef)||!ctx.work.some(w=>w.workRef===request.stayRef&&w.version===request.stayVersion&&['BOOKING','STAY'].includes(w.kind)))return hold('CURRENT_SCOPED_STAY_REQUIRED');
  const source=pin(policy.sourcePublicKeyPem,policy.sourcePin),start=now(),challenge=randomBytes(32).toString('hex');let timer;
  if(!ms(start)||start>=ctx.expiresAtMs)return hold('CONTEXT_EXPIRED');
  const packet=await Promise.race([Promise.resolve().then(()=>readNotice({...scope,...request,grant,challenge,contextDigest:ctx.evidenceDigest,contextVersion:ctx.contextVersion})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now();
  if(!ms(end)||end<start||end-start>5000||end>=ctx.expiresAtMs||!signed(packet,source,FIELDS))return hold('FRESH_ICAMP_NOTICE_REQUIRED');
  const p=packet.payload;
  if(p.schema!=='rosevear.comms.ql545.stay-notice.v1'||!SCOPE.every(k=>p[k]===scope[k])||!REQ.every(k=>p[k]===request[k])||p.challenge!==challenge||p.contextDigest!==ctx.evidenceDigest||p.contextVersion!==ctx.contextVersion||p.sourceRevision!==ctx.sourceRevision||!privateOnly(p)||!Object.hasOwn(kinds,p.kind)||!kinds[p.kind].includes(p.itemState)||!ms(p.currentNoticeVersion)||p.currentNoticeVersion<request.noticeVersion||!hex(p.currentContentDigest)||!['CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED','PENDING'].includes(p.stayState)||!['NOT_REVIEWED','REVIEWED','FOLLOW_UP_NEEDED'].includes(p.staffState)||!['SERVICE_ALLOWED','OPTED_OUT','UNKNOWN'].includes(p.consent)||!['AVAILABLE','OUTAGE','UNKNOWN'].includes(p.transport)||!ms(p.issuedAtMs)||p.issuedAtMs<start||p.issuedAtMs>end||!ms(p.expiresAtMs)||p.expiresAtMs<=end||p.expiresAtMs-p.issuedAtMs>30000)return hold('ICAMP_NOTICE_SCOPE_DENIED');
  const result={...flags,kind:p.kind,noticeVersion:p.noticeVersion,currentNoticeVersion:p.currentNoticeVersion,staffState:p.staffState,sourceRevision:p.sourceRevision,sourceEvidenceDigest:dig(packet),expiresAtMs:Math.min(ctx.expiresAtMs,p.expiresAtMs),replyState:'NONE',replyEvidenceDigest:null};
  if(p.replyPacket!==null){
   if(!replyPolicy||replyPolicy.sourceApp!=='icamp'||replyPolicy.tenantDigest!==scope.tenantDigest||[policy.sourcePin,policy.accessPin].includes(replyPolicy.pin))return hold('INDEPENDENT_GUEST_ACTION_SIGNER_REQUIRED');
   const key=pin(replyPolicy.publicKeyPem,replyPolicy.pin);
   if(!signed(p.replyPacket,key,REPLY))return hold('EXPLICIT_GUEST_REPLY_REQUIRED');
   const r=p.replyPacket.payload;
   if(r.schema!=='rosevear.comms.ql545.guest-action.v1'||!['sourceApp','tenantDigest','contactRef','threadRef','stayRef','noticeRef','noticeVersion','contentDigest'].every(k=>r[k]===p[k])||!privateOnly(r)||!hex(r.replyRef)||!['ACKNOWLEDGE','ASK_QUESTION','REQUEST_CHANGE'].includes(r.action)||r.authentication!=='AUTHENTICATED_GUEST_ACTION'||!ms(r.occurredAtMs)||r.occurredAtMs>p.issuedAtMs)return hold('GUEST_REPLY_SCOPE_DENIED');
   result.replyState=p.currentNoticeVersion>p.noticeVersion?'OLDER_VERSION_STAFF_REVIEW':'GUEST_ACTION_CLAIM_REVIEW';result.replyEvidenceDigest=dig(p.replyPacket);
  }
  if(p.currentNoticeVersion>p.noticeVersion||p.stayState==='CANCELLED'||p.itemState==='CANCELLED')return {...result,state:'OBSOLETE_NOTICE_REVIEW'};
  if(p.currentContentDigest!==p.contentDigest)return hold('IMMUTABLE_NOTICE_CONTENT_CONFLICT');
  if(p.consent!=='SERVICE_ALLOWED')return {...result,state:'CONSENT_HOLD'};
  if(p.transport!=='AVAILABLE')return {...result,state:'TRANSPORT_HOLD_RECHECK_CURRENT_SOURCE'};
  if(p.stayState==='PENDING'||p.stayState==='CHECKED_OUT'||(p.kind==='DEPARTURE_REMINDER'&&p.stayState!=='CHECKED_IN')||(p.kind==='ARRIVAL_CHANGE'&&p.stayState!=='CONFIRMED'))return {...result,state:'STAY_PHASE_REVIEW'};
  if(p.kind==='PAID_DELIVERY'&&p.itemState==='FULFILLED'||p.kind==='SITE_FAULT'&&p.itemState==='RESOLVED')return {...result,state:'COMPLETION_NOTICE_REVIEW_ONLY'};
  return {...result,state:'CURRENT_STAY_NOTICE_REVIEW_ONLY'};
 }catch{return hold('PRIVATE_ICAMP_NOTICE_UNAVAILABLE')}
}
