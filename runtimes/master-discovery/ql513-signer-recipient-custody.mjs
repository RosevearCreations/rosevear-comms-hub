/**
 * QL-513: signed source/provider/test recipient CUSTODY CLAIM review only.
 * This pure Node module never accepts, sends, enrols, revokes, reads a secret
 * or contacts a provider. External pins/consent/revocation remain FIELD HOLD.
 */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from './manifest.mjs';

export const QL513_SOURCE_SCHEMA='rosevear.comms.ql513.source-recipient.v1';
export const QL513_PROVIDER_SCHEMA='rosevear.comms.ql513.provider-credential-scope.v1';
export const QL513_OWNER_SCHEMA='rosevear.comms.ql513.test-recipient-review.v1';
const HEX=/^[a-f0-9]{64}$/;
const SHA=/^[a-f0-9]{40}$/;
const IDENT=/^[a-zA-Z0-9_-]{8,96}$/;
const SIGNATURE=/^[A-Za-z0-9_-]{86}$/;
const APPS=new Set(['icamp','yw','rosiedazzlers','devilndove']);
const CHANNELS=new Set(['sms','email']);
const PURPOSES=new Set(['ARRIVAL_INSTRUCTIONS_TEST','OPERATOR_REPLY_TEST','SERVICE_NOTIFICATION_TEST']);
const SOURCE_FIELDS=['schema','sourceApp','tenantDigest','recipientDigest','consentReceiptDigest',
 'messageDigest','sourceRevision','messageVersion','channel','purpose',
 'issuedAtMs','expiresAtMs','customerDataIncluded','sendAuthorized','authorityTransfer'];
const PROVIDER_FIELDS=['schema','sourcePacketSha256','providerAccountDigest',
 'recipientDigest','channel','serviceCredentialSpkiSha256','credentialPermissions',
 'credentialExpiresAtMs','providerMode','issuedAtMs','expiresAtMs',
 'providerAccepted','providerDelivered','customerDataIncluded','authorityTransfer'];
const OWNER_FIELDS=['schema','sourcePacketSha256','providerPacketSha256','ownerId',
 'approvedTestRecipientDigest','approvedConsentReceiptDigest',
 'approvedChannel','approvedPurpose','consentConfirmedClaim','consentWithdrawnAtMs',
 'reviewMode','issuedAtMs','expiresAtMs','sendAuthorized','authorityTransfer'];
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const digest=v=>createHash('sha256').update(canonicalize(v)).digest('hex');
const sha=v=>createHash('sha256').update(v).digest('hex');
const hold=(reason)=>({build:'QL-513',state:'HOLD',reason,
 sourceSignerVerified:false,providerSignerVerified:false,ownerReviewVerified:false,
 independentSignerEnrollmentVerified:false,serviceCredentialCustodyVerified:false,
 externalConsentVerified:false,durableRevocationVerified:false,
 testRecipientReallyOptedIn:false,providerAccepted:false,providerDelivered:false,
 customerMessageSent:false,receiverStarted:false,fieldCertified:false,
 sendAuthorized:false,serviceChanged:false,privateKeysRead:false,networkContacted:false});
function signer(pem){
 const key=createPublicKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('ED25519_SIGNER_REQUIRED');
 return {key,fp:sha(key.export({format:'der',type:'spki'}))};
}
function signed(packet,fields,pub){
 if(!exact(packet,['payload','signature'])||!exact(packet.payload,fields)||
  !SIGNATURE.test(packet.signature??''))return false;
 const bytes=Buffer.from(packet.signature,'base64url');
 return bytes.length===64&&bytes.toString('base64url')===packet.signature&&
  verify(null,Buffer.from(canonicalize(packet.payload)),pub,bytes);
}
/**
 * Signature and scope validation only. RevokedSignerFingerprints and the
 * expected pins are supplied claims; NO independently trusted live provider
 * or consent source is available through this function.
 */
export function ql513ReviewSourceProviderRecipient({
 sourcePacket,providerPacket,ownerPacket,
 sourcePublicKeyPem,providerPublicKeyPem,ownerPublicKeyPem,
 expectedSourceSignerPin,expectedProviderSignerPin,expectedOwnerSignerPin,
 expectedServiceCredentialPin,revokedSignerFingerprints=[],
 expectedSourceApp,expectedTenantDigest,expectedTestRecipientDigest,
 expectedProductionSha,now=Date.now()
}={}){
 try{
  if(!APPS.has(expectedSourceApp)||!HEX.test(expectedTenantDigest??'')||
   !HEX.test(expectedTestRecipientDigest??'')||!SHA.test(expectedProductionSha??'')||
   !Number.isSafeInteger(now)||now<1)
   return hold('QL513_EXACT_EXPECTED_SOURCE_TENANT_RECIPIENT_RELEASE_REQUIRED');
  const source=signer(sourcePublicKeyPem),
   provider=signer(providerPublicKeyPem),owner=signer(ownerPublicKeyPem);
  const pins=[source.fp,provider.fp,owner.fp];
  if(new Set(pins).size!==3||
   source.fp!==expectedSourceSignerPin||
   provider.fp!==expectedProviderSignerPin||
   owner.fp!==expectedOwnerSignerPin||
   !HEX.test(expectedServiceCredentialPin??'')||
   pins.includes(expectedServiceCredentialPin))
   return hold('QL513_THREE_DISTINCT_SOURCE_PROVIDER_OWNER_PINS_REQUIRED');
  if(!Array.isArray(revokedSignerFingerprints)||
   revokedSignerFingerprints.length>5000||
   revokedSignerFingerprints.some(p=>!HEX.test(p))||
   new Set(revokedSignerFingerprints).size!==revokedSignerFingerprints.length)
   return hold('QL513_REVOCATION_PROJECTION_INVALID');
  if([...pins,expectedServiceCredentialPin].some(p=>revokedSignerFingerprints.includes(p)))
   return hold('QL513_SIGNER_OR_SERVICE_CREDENTIAL_REVOKED');
  if(!signed(sourcePacket,SOURCE_FIELDS,source.key))
   return hold('QL513_SOURCE_SIGNATURE_OR_PACKET_INVALID');
  const s=sourcePacket.payload;
  if(s.schema!==QL513_SOURCE_SCHEMA||
   s.sourceApp!==expectedSourceApp||
   s.tenantDigest!==expectedTenantDigest||
   s.recipientDigest!==expectedTestRecipientDigest||
   !HEX.test(s.consentReceiptDigest??'')||
   !HEX.test(s.messageDigest??'')||
   s.sourceRevision!==expectedProductionSha||
   !Number.isSafeInteger(s.messageVersion)||s.messageVersion<1||
   !CHANNELS.has(s.channel)||!PURPOSES.has(s.purpose)||
   !Number.isSafeInteger(s.issuedAtMs)||s.issuedAtMs>now||
   now-s.issuedAtMs>120000||
   !Number.isSafeInteger(s.expiresAtMs)||s.expiresAtMs<=now||
   s.expiresAtMs-s.issuedAtMs>300000||
   s.customerDataIncluded!==false||s.sendAuthorized!==false||
   s.authorityTransfer!==false)
   return hold('QL513_SOURCE_BRAND_CONSENT_VERSION_OR_EXPIRY_DENIED');
  if(!signed(providerPacket,PROVIDER_FIELDS,provider.key))
   return hold('QL513_PROVIDER_SIGNATURE_OR_PACKET_INVALID');
  const p=providerPacket.payload;
  if(p.schema!==QL513_PROVIDER_SCHEMA||
   p.sourcePacketSha256!==digest(sourcePacket)||
   !HEX.test(p.providerAccountDigest??'')||
   p.recipientDigest!==s.recipientDigest||
   p.channel!==s.channel||
   p.serviceCredentialSpkiSha256!==expectedServiceCredentialPin||
   !Array.isArray(p.credentialPermissions)||
   p.credentialPermissions.length!==1||
   p.credentialPermissions[0]!=='receipts.read'||
   p.providerMode!=='OFFLINE_READONLY_ENROLLMENT_CLAIM'||
   p.providerAccepted!==false||p.providerDelivered!==false||
   p.customerDataIncluded!==false||p.authorityTransfer!==false||
   !Number.isSafeInteger(p.credentialExpiresAtMs)||
   p.credentialExpiresAtMs<=now||
   !Number.isSafeInteger(p.issuedAtMs)||
   p.issuedAtMs<s.issuedAtMs||p.issuedAtMs>now||
   now-p.issuedAtMs>120000||
   !Number.isSafeInteger(p.expiresAtMs)||
   p.expiresAtMs<=now||
   p.expiresAtMs>s.expiresAtMs||
   p.expiresAtMs>p.credentialExpiresAtMs||
   p.expiresAtMs-p.issuedAtMs>120000)
   return hold('QL513_PROVIDER_CREDENTIAL_SCOPE_EXPIRY_OR_RECEIPT_DENIED');
  if(!signed(ownerPacket,OWNER_FIELDS,owner.key))
   return hold('QL513_OWNER_REVIEW_SIGNATURE_OR_PACKET_INVALID');
  const o=ownerPacket.payload;
  if(o.schema!==QL513_OWNER_SCHEMA||
   o.sourcePacketSha256!==digest(sourcePacket)||
   o.providerPacketSha256!==digest(providerPacket)||
   !IDENT.test(o.ownerId??'')||
   o.approvedTestRecipientDigest!==s.recipientDigest||
   o.approvedConsentReceiptDigest!==s.consentReceiptDigest||
   o.approvedChannel!==s.channel||
   o.approvedPurpose!==s.purpose||
   o.consentConfirmedClaim!==true||
   o.consentWithdrawnAtMs!==null||
   o.reviewMode!=='TEST_RECIPIENT_CUSTODY_ONLY_NO_SEND'||
   !Number.isSafeInteger(o.issuedAtMs)||
   o.issuedAtMs<p.issuedAtMs||o.issuedAtMs>now||
   now-o.issuedAtMs>120000||
   !Number.isSafeInteger(o.expiresAtMs)||o.expiresAtMs<=now||
   o.expiresAtMs>s.expiresAtMs||
   o.expiresAtMs-p.issuedAtMs>300000||
   o.sendAuthorized!==false||o.authorityTransfer!==false)
   return hold('QL513_OWNER_TEST_RECIPIENT_CONSENT_OR_SCOPE_DENIED');
  return {build:'QL-513',state:'QL513_SIGNED_SIGNER_RECIPIENT_CUSTODY_CLAIMS_FIELD_HOLD',
   sourceApp:s.sourceApp,tenantDigest:s.tenantDigest,
   testRecipientDigest:s.recipientDigest,channel:s.channel,purpose:s.purpose,
   messageVersion:s.messageVersion,
   sourcePacketDigest:digest(sourcePacket),
   providerPacketDigest:digest(providerPacket),
   ownerPacketDigest:digest(ownerPacket),
   sourceSignerFingerprint:source.fp,
   providerSignerFingerprint:provider.fp,ownerSignerFingerprint:owner.fp,
   serviceCredentialFingerprint:expectedServiceCredentialPin,
   expiryMs:Math.min(s.expiresAtMs,p.expiresAtMs,o.expiresAtMs),
   sourceSignerVerified:true,providerSignerVerified:true,ownerReviewVerified:true,
   distinctScopedSignaturesVerified:true,
   submittedRevocationProjectionHasNoMatchedPins:true,
   readOnlyCredentialScopeClaimVerified:true,consentReviewClaimVerified:true,
   independentSignerEnrollmentVerified:false,
   serviceCredentialCustodyVerified:false,
   durableRevocationVerified:false,externalConsentVerified:false,
   testRecipientReallyOptedIn:false,
   fieldCertified:false,providerAccepted:false,providerDelivered:false,
   customerMessageSent:false,receiverStarted:false,
   sendAuthorized:false,serviceChanged:false,privateKeysRead:false,
   networkContacted:false,remaining:[
    'Separate independent provider/source/owner key enrollment and durable revocation readback',
    'Genuine approved test recipient and channel-specific opt-in confirmation',
    'Private credential permissions and expires/revoked status from original provider',
    'No live send; QL-340C receiver is OFF/UNAUTHORIZED'
   ]};
 }catch{return hold('QL513_INVALID_SIGNER_PACKET_OR_KEY')}
}
