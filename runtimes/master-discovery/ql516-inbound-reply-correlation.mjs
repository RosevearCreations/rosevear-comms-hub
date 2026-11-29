/**
 * QL-516: no-send, tenant-scoped inbound reply correlation to the original
 * approved test recipient, message version and owning source's signed CURRENT
 * version. No listener, private message storage, network or real reply proof.
 */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
export const QL516_INBOUND_SCHEMA='rosevear.comms.ql516.provider-inbound-reply.v1';
export const QL516_CURRENT_SCHEMA='rosevear.comms.ql516.source-current-version.v1';
const H=/^[a-f0-9]{64}$/,ID=/^[A-Za-z0-9_-]{8,96}$/;
const INBOUND=['schema','eventId','providerAccountDigest',
 'pilotDigest','sourceApp','tenantDigest','recipientDigest','channel',
 'threadDigest','messageKey','replyToVersion','replyDigest',
 'receivedAtMs','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const CURRENT=['schema','sourceApp','tenantDigest','threadDigest',
 'messageKey','currentVersion','staffQueueDigest',
 'issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const hash=b=>createHash('sha256').update(b).digest('hex');
const digest=v=>hash(canonicalize(v));
const hold=reason=>({build:'QL-516',state:'HOLD',reason,
 originalSenderVerified:false,authenticatedSourceCurrentVersionVerified:false,
 liveInboundMessageObserved:false,staffQueueWritePerformed:false,
 customerMessageSent:false,receiverStarted:false,serviceChanged:false,
 fieldCertified:false,sendAuthorized:false});
function key(pem){
 const k=createPublicKey(pem);
 if(k.asymmetricKeyType!=='ed25519')throw Error('ED25519_REQUIRED');
 return {k,fp:hash(k.export({type:'spki',format:'der'}))};
}
function signature(packet,fields,k){
 if(!exact(packet,['payload','signature'])||!exact(packet.payload,fields)||
  !/^[A-Za-z0-9_-]{86}$/.test(packet.signature??''))return false;
 const sig=Buffer.from(packet.signature,'base64url');
 return sig.length===64&&sig.toString('base64url')===packet.signature&&
  verify(null,Buffer.from(canonicalize(packet.payload)),k,sig);
}
export function ql516CorrelateSignedInboundReply({
 pilot,acceptedReadback,inboundPacket,currentVersionPacket,
 providerPublicKeyPem,sourcePublicKeyPem,
 approvedProviderSignerFingerprint,approvedSourceSignerFingerprint,
 priorInboundPacketDigests=[],now=Date.now()
}={}){
 try{
  if(pilot?.state!=='QL514_PREPARED_READ_ONLY_PROVIDER_PILOT_FIELD_HOLD'||
   pilot.fieldCertified!==false||pilot.sendAuthorized!==false||
   acceptedReadback?.state!=='QL514_ONE_SHOT_READ_ONLY_ACCEPTED_CLAIM_FIELD_HOLD'||
   acceptedReadback.liveProviderAcceptedVerified!==false||
   acceptedReadback.pilotDigest!==pilot.pilotDigest||
   !H.test(acceptedReadback.providerAccountDigest??'')||
   !Number.isSafeInteger(acceptedReadback.claimedAcceptedAtMs)||
   acceptedReadback.claimedAcceptedAtMs<pilot.issuedAtMs||
   !Number.isSafeInteger(now))
   return hold('QL516_APPROVED_QL514_PILOT_AND_ACCEPTANCE_REQUIRED');
  const source=key(sourcePublicKeyPem),provider=key(providerPublicKeyPem);
  if(source.fp===provider.fp||source.fp!==approvedSourceSignerFingerprint||
   provider.fp!==approvedProviderSignerFingerprint)
   return hold('QL516_DISTINCT_SOURCE_AND_PROVIDER_PINS_REQUIRED');
  if(!signature(inboundPacket,INBOUND,provider.k)||
   !signature(currentVersionPacket,CURRENT,source.k))
   return hold('QL516_ORIGINAL_PROVIDER_AND_SOURCE_SIGNATURES_REQUIRED');
  const p=inboundPacket.payload,s=currentVersionPacket.payload;
  if(p.schema!==QL516_INBOUND_SCHEMA||s.schema!==QL516_CURRENT_SCHEMA||
   !ID.test(p.eventId??'')||!H.test(p.threadDigest??'')||
   !H.test(p.replyDigest??'')||
   p.providerAccountDigest!==acceptedReadback.providerAccountDigest||
   p.pilotDigest!==pilot.pilotDigest||
   p.sourceApp!==pilot.sourceApp||p.tenantDigest!==pilot.tenantDigest||
   p.recipientDigest!==pilot.recipientDigest||
   p.channel!==pilot.channel||
   p.messageKey!==pilot.messageKey||
   p.replyToVersion!==pilot.messageVersion||
   s.sourceApp!==p.sourceApp||s.tenantDigest!==p.tenantDigest||
   s.threadDigest!==p.threadDigest||s.messageKey!==p.messageKey||
   !Number.isSafeInteger(s.currentVersion)||
   s.currentVersion<p.replyToVersion||s.currentVersion>999999||
   !H.test(s.staffQueueDigest??'')||
   !Number.isSafeInteger(p.receivedAtMs)||
   p.receivedAtMs<acceptedReadback.claimedAcceptedAtMs||
   p.receivedAtMs>now||
   !Number.isSafeInteger(p.issuedAtMs)||
   p.issuedAtMs<p.receivedAtMs||p.issuedAtMs>now||
   now-p.issuedAtMs>120000||
   !Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=now||
   p.expiresAtMs-p.issuedAtMs>180000||
   !Number.isSafeInteger(s.issuedAtMs)||
   s.issuedAtMs<p.receivedAtMs||s.issuedAtMs>now||
   now-s.issuedAtMs>120000||
   !Number.isSafeInteger(s.expiresAtMs)||s.expiresAtMs<=now||
   s.expiresAtMs-s.issuedAtMs>180000||
   p.customerDataIncluded!==false||s.customerDataIncluded!==false||
   p.authorityTransfer!==false||s.authorityTransfer!==false)
   return hold('QL516_REPLY_SENDER_TENANT_THREAD_OR_VERSION_SCOPE_DENIED');
  if(!Array.isArray(priorInboundPacketDigests)||
   priorInboundPacketDigests.length>5000||
   priorInboundPacketDigests.some(x=>!H.test(x))||
   new Set(priorInboundPacketDigests).size!==priorInboundPacketDigests.length)
   return hold('QL516_REPLAY_REGISTRY_UNTRUSTED');
  const inboundDigest=digest(inboundPacket);
  if(priorInboundPacketDigests.includes(inboundDigest))
   return hold('QL516_DUPLICATE_INBOUND_EVENT_HELD');
  return {build:'QL-516',state:'QL516_SIGNED_INBOUND_REPLY_CLAIM_FIELD_HOLD',
   sourceApp:p.sourceApp,tenantDigest:p.tenantDigest,
   threadDigest:p.threadDigest,recipientDigest:p.recipientDigest,
   messageKey:p.messageKey,replyToVersion:p.replyToVersion,
   currentVersion:s.currentVersion,
   staleVersionNeedsStaffReview:p.replyToVersion<s.currentVersion,
   replyDigest:p.replyDigest,staffQueueDigest:s.staffQueueDigest,
   providerInboundPacketDigest:inboundDigest,
   sourceCurrentPacketDigest:digest(currentVersionPacket),
   originalProviderSignatureVerified:true,
   owningSourceCurrentVersionSignatureVerified:true,
   providerKeyFingerprint:provider.fp,sourceKeyFingerprint:source.fp,
   independentProviderInboundTransportVerified:false,
   originalSenderVerified:false,
   authenticatedSourceCurrentVersionVerified:false,
   staffQueueWritePerformed:false,liveInboundMessageObserved:false,
   durableReplayLedgerIndependentlyVerified:false,
   fieldCertified:false,customerMessageSent:false,
   receiverStarted:false,serviceChanged:false,sendAuthorized:false,
   note:'Signed metadata is only a claim; genuine inbound transport and staff queue must be independently verified.'};
 }catch{return hold('QL516_INVALID_INBOUND_OR_SOURCE_PACKET')}
}
