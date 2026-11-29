/**
 * QL-514 — bounded, read-only one-shot provider ACCEPTED receipt lookup.
 * Never creates/sends a message, provisions credentials, or starts QL-340C.
 * Caller-provided gateway/approval still need independent real-world proof:
 * even a successful fake gateway is NOT a witnessed provider ACCEPTED event.
 */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
export const QL514_APPROVAL_SCHEMA='rosevear.comms.ql514.test-acceptance-read-approval.v1';
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{8,96}$/;
const APPS=new Set(['icamp','yw','rosiedazzlers','devilndove']);
const AP_FIELDS=['schema','pilotDigest','sourceApp','tenantDigest',
 'recipientDigest','sourcePacketDigest','messageKey','messageVersion',
 'ownerId','issuedAtMs','expiresAtMs','channel','purpose',
 'operations','maxReads','customerDataIncluded','sendAuthorized','authorityTransfer'];
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const h=x=>createHash('sha256').update(canonicalize(x)).digest('hex');
const hold=reason=>({build:'QL-514',state:'HOLD',reason,liveProviderAcceptedVerified:false,
 providerConnected:false,readOnlyGatewayCalled:false,customerMessageSent:false,
 recipientContacted:false,receiverStarted:false,serviceChanged:false,
 sendAuthorized:false,activationAuthorized:false,fieldCertified:false});
function publicPin(pem){
 const k=createPublicKey(pem);
 if(k.asymmetricKeyType!=='ed25519')throw Error('ED25519_REQUIRED');
 return {key:k,fp:createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex')};
}
export function ql514PreparePilot({
 custodyVerdict,sourceApp,tenantDigest,recipientDigest,
 sourcePacketDigest,messageKey,messageVersion,channel,purpose,
 nonce,now=Date.now()
}={}){
 if(custodyVerdict?.state!=='QL513_SIGNED_SIGNER_RECIPIENT_CUSTODY_CLAIMS_FIELD_HOLD'||
  custodyVerdict.fieldCertified!==false||
  custodyVerdict.sendAuthorized!==false||
  custodyVerdict.customerMessageSent!==false||
  custodyVerdict.receiverStarted!==false||
  custodyVerdict.sourceApp!==sourceApp||
  custodyVerdict.tenantDigest!==tenantDigest||
  custodyVerdict.testRecipientDigest!==recipientDigest||
  custodyVerdict.messageVersion!==messageVersion||
  custodyVerdict.channel!==channel||custodyVerdict.purpose!==purpose||
  !APPS.has(sourceApp)||!SHA.test(tenantDigest??'')||
  !SHA.test(recipientDigest??'')||!SHA.test(sourcePacketDigest??'')||
  !ID.test(messageKey??'')||!Number.isSafeInteger(messageVersion)||
  messageVersion<1||!SHA.test(nonce??'')||!Number.isSafeInteger(now))
  return hold('QL514_SIGNED_QL513_RECIPIENT_CUSTODY_AND_BOUND_SOURCE_REQUIRED');
 const content={sourceApp,tenantDigest,recipientDigest,
  sourcePacketDigest,messageKey,messageVersion,channel,purpose,
  nonce,issuedAtMs:now,expiresAtMs:now+300000};
 return {build:'QL-514',state:'QL514_PREPARED_READ_ONLY_PROVIDER_PILOT_FIELD_HOLD',
  ...content,pilotDigest:h(content),
  ownerAuthorizationVerified:false,liveProviderAcceptedVerified:false,
  fieldCertified:false,recipientContacted:false,customerMessageSent:false,
  receiverStarted:false,serviceChanged:false,sendAuthorized:false};
}
/**
 * A genuine read-only gateway is supplied by separately approved provider
 * custody. This function NEVER calls a send method or creates a recipient.
 * A caller-provided atomic ledger must claim the idempotency token FIRST.
 * Unavailable, duplicate, expired or untrusted reads return HOLD.
 */
export async function ql514ReadOneShotProviderAcceptance({
 pilot,approvalPacket,ownerPublicKeyPem,independentlyPinnedOwnerFingerprint,
 credentialScope,readOnlyGateway,atomicReplayLedger,now=Date.now()
}={}){
 try{
  if(pilot?.state!=='QL514_PREPARED_READ_ONLY_PROVIDER_PILOT_FIELD_HOLD'||
   pilot?.fieldCertified!==false||pilot?.sendAuthorized!==false||
   pilot?.receiverStarted!==false||pilot?.customerMessageSent!==false||
   !SHA.test(pilot.pilotDigest??'')||
   !APPS.has(pilot.sourceApp)||!SHA.test(pilot.tenantDigest??'')||
   !SHA.test(pilot.recipientDigest??'')||!SHA.test(pilot.sourcePacketDigest??'')||
   !ID.test(pilot.messageKey??'')||!SHA.test(pilot.nonce??'')||
   !Number.isSafeInteger(pilot.messageVersion)||pilot.messageVersion<1||
   pilot.expiresAtMs-pilot.issuedAtMs!==300000||
   pilot.pilotDigest!==h({sourceApp:pilot.sourceApp,tenantDigest:pilot.tenantDigest,
    recipientDigest:pilot.recipientDigest,sourcePacketDigest:pilot.sourcePacketDigest,
    messageKey:pilot.messageKey,messageVersion:pilot.messageVersion,
    channel:pilot.channel,purpose:pilot.purpose,nonce:pilot.nonce,
    issuedAtMs:pilot.issuedAtMs,expiresAtMs:pilot.expiresAtMs})||
   !Number.isSafeInteger(now)||now<pilot.issuedAtMs||
   now>=pilot.expiresAtMs||
   !exact(approvalPacket,['payload','signature'])||
   !exact(approvalPacket.payload,AP_FIELDS)||
   !/^[A-Za-z0-9_-]{86}$/.test(approvalPacket.signature??''))
   return hold('QL514_FRESH_EXACT_PILOT_AND_OWNER_PACKET_REQUIRED');
  const p=approvalPacket.payload,owner=publicPin(ownerPublicKeyPem);
  if(owner.fp!==independentlyPinnedOwnerFingerprint||
   p.schema!==QL514_APPROVAL_SCHEMA||
   p.pilotDigest!==pilot.pilotDigest||
   p.sourceApp!==pilot.sourceApp||
   p.tenantDigest!==pilot.tenantDigest||
   p.recipientDigest!==pilot.recipientDigest||
   p.sourcePacketDigest!==pilot.sourcePacketDigest||
   p.messageKey!==pilot.messageKey||
   p.messageVersion!==pilot.messageVersion||
   p.channel!==pilot.channel||p.purpose!==pilot.purpose||
   !ID.test(p.ownerId??'')||
   !Number.isSafeInteger(p.issuedAtMs)||
   p.issuedAtMs<pilot.issuedAtMs||p.issuedAtMs>now||
   now-p.issuedAtMs>120000||
   !Number.isSafeInteger(p.expiresAtMs)||
   p.expiresAtMs<=now||p.expiresAtMs>pilot.expiresAtMs||
   !Array.isArray(p.operations)||p.operations.length!==1||
   p.operations[0]!=='receipts.read'||p.maxReads!==1||
   p.sendAuthorized!==false||p.customerDataIncluded!==false||
   p.authorityTransfer!==false)
   return hold('QL514_OWNER_SCOPE_OR_EXPIRY_REVOKED_DENIED');
  const signature=Buffer.from(approvalPacket.signature,'base64url');
  if(signature.length!==64||
   signature.toString('base64url')!==approvalPacket.signature||
   !verify(null,Buffer.from(canonicalize(p)),owner.key,signature))
   return hold('QL514_OWNER_SIGNATURE_DENIED');
  if(!exact(credentialScope,['mode','permissions','expiryMs','revoked'])||
   credentialScope.mode!=='ORIGINAL_PROVIDER_READ_ONLY'||
   !Array.isArray(credentialScope.permissions)||
   credentialScope.permissions.length!==1||
   credentialScope.permissions[0]!=='receipts.read'||
   credentialScope.revoked!==false||
   !Number.isSafeInteger(credentialScope.expiryMs)||
   credentialScope.expiryMs<=now)
   return hold('QL514_READ_ONLY_SERVICE_CREDENTIAL_SCOPE_REQUIRED');
  if(typeof readOnlyGateway?.lookupAcceptedReceipt!=='function'||
   typeof atomicReplayLedger?.claimOnce!=='function')
   return hold('QL514_APPROVED_PROVIDER_READBACK_AND_DURABLE_REPLAY_REQUIRED');
  const accepted=await atomicReplayLedger.claimOnce({
   pilotDigest:pilot.pilotDigest,approvalDigest:h(approvalPacket),
   expiresAtMs:pilot.expiresAtMs});
  if(accepted!==true)return hold('QL514_DUPLICATE_OR_FAILED_DURABLE_CLAIM');
  const response=await readOnlyGateway.lookupAcceptedReceipt({
   pilotDigest:pilot.pilotDigest,brand:pilot.sourceApp,
   tenantDigest:pilot.tenantDigest,
   recipientDigest:pilot.recipientDigest,
   messageKey:pilot.messageKey,messageVersion:pilot.messageVersion});
  if(!exact(response,['state','providerAccountDigest','receiptDigest',
   'sourcePacketDigest','observedAtMs','customerDataIncluded'])||
   response.state!=='PROVIDER_ACCEPTED_CLAIM'||
   !SHA.test(response.providerAccountDigest??'')||
   !SHA.test(response.receiptDigest??'')||
   response.sourcePacketDigest!==pilot.sourcePacketDigest||
   !Number.isSafeInteger(response.observedAtMs)||
   response.observedAtMs<pilot.issuedAtMs||
   response.observedAtMs>now||
   response.customerDataIncluded!==false)
   return hold('QL514_PROVIDER_ACCEPTED_READBACK_MISSING_OR_SCOPE_INVALID');
  return {build:'QL-514',state:'QL514_ONE_SHOT_READ_ONLY_ACCEPTED_CLAIM_FIELD_HOLD',
   pilotDigest:pilot.pilotDigest,approvalPacketDigest:h(approvalPacket),
   receiptDigest:response.receiptDigest,
   providerAccountDigest:response.providerAccountDigest,
   readOnlyGatewayCalled:true,atomicClaimSucceeded:true,
   ownerPacketSignatureVerified:true,
   gatewayReturnedAcceptedClaim:true,
   claimedAcceptedAtMs:response.observedAtMs,
   liveProviderAcceptedVerified:false,
   independentNetworkProviderWitnessVerified:false,
   independentlyPinnedOwnerEnrollmentVerified:false,
   originalProviderCredentialCustodyVerified:false,
   providerConnected:false,recipientContacted:false,
   customerMessageSent:false,receiverStarted:false,serviceChanged:false,
   sendAuthorized:false,fieldCertified:false,
   note:'Gateway response is caller-supplied; independently observed live provider acceptance still required.'};
 }catch{return hold('QL514_GATEWAY_READ_OR_REPLAY_LEDGER_UNAVAILABLE')}
}
