/**
 * QL-515: provider-signed DELIVERED callback correlation to a PREVIOUS
 * QL-514 ACCEPTED read-only claim, without confusing the two milestones.
 * No HTTP listener, network, message send, provider credential, or DB write.
 * A verified signed packet is NOT independent carrier delivery evidence.
 */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
export const QL515_CALLBACK_SCHEMA='rosevear.comms.ql515.provider-delivered-callback.v1';
const H=/^[a-f0-9]{64}$/,ID=/^[A-Za-z0-9_-]{8,96}$/;
const fields=['schema','eventId','pilotDigest','providerAccountDigest',
 'acceptedReceiptDigest','deliveredReceiptDigest','sourceApp','tenantDigest',
 'recipientDigest','messageKey','messageVersion','stage',
 'deliveredAtMs','issuedAtMs','expiresAtMs',
 'customerDataIncluded','authorityTransfer'];
const exact=(v,n)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===n.length&&n.every(k=>Object.hasOwn(v,k));
const digest=v=>createHash('sha256').update(canonicalize(v)).digest('hex');
const hold=reason=>({build:'QL-515',state:'HOLD',reason,
 deliveredClaimSignatureVerified:false,independentlyObservedCarrierDelivery:false,
 providerCallbackNetworkObserved:false,customerMessageSent:false,
 receiverStarted:false,fieldCertified:false,sendAuthorized:false,
 providerDelivered:false,providerAccepted:false,serviceChanged:false,
 rawCustomerDataIncluded:false});
export function ql515ReviewDeliveredCallback({
 pilot,acceptedReadback,callbackPacket,providerPublicKeyPem,
 expectedProviderSignerFingerprint,expectedSourceSignerFingerprint,
 priorEventDigests=[],now=Date.now()
}={}){
 try{
  if(pilot?.state!=='QL514_PREPARED_READ_ONLY_PROVIDER_PILOT_FIELD_HOLD'||
   pilot?.sendAuthorized!==false||pilot?.fieldCertified!==false||
   acceptedReadback?.state!=='QL514_ONE_SHOT_READ_ONLY_ACCEPTED_CLAIM_FIELD_HOLD'||
   acceptedReadback.fieldCertified!==false||
   acceptedReadback.liveProviderAcceptedVerified!==false||
   acceptedReadback.pilotDigest!==pilot.pilotDigest||
   !H.test(acceptedReadback.receiptDigest??'')||
   !Number.isSafeInteger(acceptedReadback.claimedAcceptedAtMs)||
   acceptedReadback.claimedAcceptedAtMs<pilot.issuedAtMs||
   !H.test(acceptedReadback.providerAccountDigest??'')||
   !Number.isSafeInteger(now)||
   !exact(callbackPacket,['payload','signature'])||
   !exact(callbackPacket.payload,fields)||
   !/^[A-Za-z0-9_-]{86}$/.test(callbackPacket.signature??''))
   return hold('QL515_EXACT_PRIOR_ACCEPTANCE_AND_CALLBACK_REQUIRED');
  const p=callbackPacket.payload;
  if(p.schema!==QL515_CALLBACK_SCHEMA||
   !ID.test(p.eventId??'')||
   p.pilotDigest!==pilot.pilotDigest||
   p.providerAccountDigest!==acceptedReadback.providerAccountDigest||
   p.acceptedReceiptDigest!==acceptedReadback.receiptDigest||
   !H.test(p.deliveredReceiptDigest??'')||
   p.deliveredReceiptDigest===p.acceptedReceiptDigest||
   p.sourceApp!==pilot.sourceApp||
   p.tenantDigest!==pilot.tenantDigest||
   p.recipientDigest!==pilot.recipientDigest||
   p.messageKey!==pilot.messageKey||
   p.messageVersion!==pilot.messageVersion||
   p.stage!=='PROVIDER_DELIVERED'||
   !Number.isSafeInteger(p.deliveredAtMs)||
   p.deliveredAtMs<acceptedReadback.claimedAcceptedAtMs||
   p.deliveredAtMs>now||
   !Number.isSafeInteger(p.issuedAtMs)||
   p.issuedAtMs<p.deliveredAtMs||
   p.issuedAtMs>now||
   now-p.issuedAtMs>120000||
   !Number.isSafeInteger(p.expiresAtMs)||
   p.expiresAtMs<=now||p.expiresAtMs-p.issuedAtMs>180000||
   p.customerDataIncluded!==false||p.authorityTransfer!==false)
   return hold('QL515_DELIVERY_MISMATCH_STALE_VERSION_OR_SCOPE_INVALID');
  const key=createPublicKey(providerPublicKeyPem);
  if(key.asymmetricKeyType!=='ed25519')return hold('QL515_PROVIDER_ED25519_KEY_REQUIRED');
  const fp=createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex');
  if(fp!==expectedProviderSignerFingerprint||
   !H.test(expectedSourceSignerFingerprint??'')||
   fp===expectedSourceSignerFingerprint)
   return hold('QL515_INDEPENDENT_PROVIDER_KEY_PIN_REQUIRED');
  const s=Buffer.from(callbackPacket.signature,'base64url');
  if(s.length!==64||s.toString('base64url')!==callbackPacket.signature||
   !verify(null,Buffer.from(canonicalize(p)),key,s))
   return hold('QL515_PROVIDER_DELIVERY_SIGNATURE_INVALID');
  if(!Array.isArray(priorEventDigests)||priorEventDigests.length>5000||
   priorEventDigests.some(x=>!H.test(x))||
   new Set(priorEventDigests).size!==priorEventDigests.length)
   return hold('QL515_UNTRUSTED_REPLAY_PROJECTION_INVALID');
  const packetDigest=digest(callbackPacket);
  if(priorEventDigests.includes(packetDigest))
   return hold('QL515_DELIVERY_REPLAY_DENIED');
  return {build:'QL-515',
   state:'QL515_SIGNED_DELIVERED_CALLBACK_CLAIM_FIELD_HOLD',
   pilotDigest:pilot.pilotDigest,
   acceptedReceiptDigest:acceptedReadback.receiptDigest,
   deliveredReceiptDigest:p.deliveredReceiptDigest,
   deliveredCallbackDigest:packetDigest,
   providerSignerFingerprint:fp,
   providerAccountDigest:p.providerAccountDigest,
   sourceApp:p.sourceApp,tenantDigest:p.tenantDigest,
   recipientDigest:p.recipientDigest,
   messageKey:p.messageKey,messageVersion:p.messageVersion,
   claimedDeliveredAtMs:p.deliveredAtMs,
   precedingAcceptedClaimReviewed:true,
   deliveredClaimSignatureVerified:true,
   independentlyObservedCarrierDelivery:false,
   independentlyWitnessedCallbackTransport:false,
   durableReplayLedgerIndependentlyVerified:false,
   recipientConsentIndependentVerified:false,
   fieldCertified:false,providerAccepted:false,providerDelivered:false,
   customerMessageSent:false,receiverStarted:false,
   sendAuthorized:false,serviceChanged:false,
   rawCustomerDataIncluded:false,
   nextStage:'AWAIT_INDEPENDENT_PROVIDER_TRANSPORT_AND_EXACT_RECEIPT_READBACK',
   note:'A signed DELIVERED claim is not independent carrier delivery or customer acknowledgement.'};
 }catch{return hold('QL515_INVALID_CALLBACK_OR_PROVIDER_PIN')}
}
