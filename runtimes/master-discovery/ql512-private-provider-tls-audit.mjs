/**
 * QL-512: private provider endpoint and offline TLS pin/certificate audit.
 * No network, DNS, socket, provider send, TLS handshake, key store, or service
 * control. A passing review proves supplied certificate bytes and signatures
 * are internally consistent, never that a live provider served those bytes.
 */
import {createHash,createPublicKey,verify,X509Certificate} from 'node:crypto';
import {isIP} from 'node:net';
import {canonicalize} from './manifest.mjs';

export const QL512_POLICY_SCHEMA='rosevear.comms.ql512.provider-tls-policy.v1';
export const QL512_CAPTURE_SCHEMA='rosevear.comms.ql512.provider-tls-capture.v1';
const HEX=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{8,96}$/;
const SIG=/^[A-Za-z0-9_-]{86}$/;
const POLICY=['schema','endpointOrigin','requestPath','approvedCaSpkiSha256',
 'approvedLeafSpkiSha256','ownerId','purpose','transportMode','issuedAtMs',
 'expiresAtMs','receiverEnableApproved','customerSendApproved',
 'customerDataIncluded','authorityTransfer'];
const CAPTURE=['schema','policyPacketSha256','reviewerId','endpointOrigin',
 'leafCertificateDerSha256','caCertificateDerSha256','captureMethod',
 'observedAtMs','issuedAtMs','expiresAtMs',
 'customerDataIncluded','authorityTransfer'];
const exact=(v,fields)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===fields.length&&fields.every(f=>Object.hasOwn(v,f));
const digest=v=>createHash('sha256').update(canonicalize(v)).digest('hex');
const hex=b=>createHash('sha256').update(b).digest('hex');
const HOLD=reason=>({build:'QL-512',state:'HOLD',reason,
 policySignatureVerified:false,reviewerSignatureVerified:false,
 suppliedChainSignatureValid:false,hostnameCertificateMatched:false,
 independentlyPinnedCaVerified:false,originalProviderTlsObserved:false,
 providerConnected:false,liveTlsHandshakeVerified:false,
 providerAccepted:false,providerDelivered:false,
 serviceChanged:false,receiverStarted:false,customerMessageSent:false,
 sendAuthorized:false,activationAuthorized:false,fieldCertified:false,
 networkContacted:false,privateKeysRead:false});
function key(pem){
 const v=createPublicKey(pem);
 if(v.asymmetricKeyType!=='ed25519')throw Error('ED25519_KEY_REQUIRED');
 return {key:v,fp:hex(v.export({format:'der',type:'spki'}))};
}
function signed(packet,fields,pub){
 if(!exact(packet,['payload','signature'])||
  !exact(packet.payload,fields)||!SIG.test(packet.signature??''))return false;
 const s=Buffer.from(packet.signature,'base64url');
 return s.length===64&&s.toString('base64url')===packet.signature&&
  verify(null,Buffer.from(canonicalize(packet.payload)),pub,s);
}
function safeOrigin(value){
 if(typeof value!=='string'||value.length>253||
  value!==value.toLowerCase()||value.includes('%')||
  value.includes('@')||value.includes('\\'))return null;
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.origin!==value||
   url.username||url.password||url.port||url.pathname!=='/'||
   url.search||url.hash)return null;
  const name=url.hostname;
  const labels=name.split('.');
  if(labels.length<2||isIP(name)||labels.some(l=>!l||l.length>63||
   !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(l)||
   l.startsWith('xn--'))||
   ['localhost','local','invalid','test','example','internal','onion']
    .includes(labels.at(-1)))return null;
  return name;
 }catch{return null}
}
function safePath(value){
 return typeof value==='string'&&value.length>=2&&value.length<=200&&
  /^\/[A-Za-z0-9._~/-]+$/.test(value)&&
  !value.includes('//')&&!value.includes('..')&&!value.includes('/./')&&
  !value.endsWith('/.')&&!value.includes('%')&&!value.includes('\\');
}
/**
 * Validate an independently signed owner policy and reviewer capture CLAIM
 * against a supplied (not remotely fetched) X509 leaf and pinned root cert.
 * Independently enrolled public pins are passed in; their provenance cannot
 * be established by this pure function and MUST remain FIELD_HOLD.
 */
export function ql512ReviewOfflineProviderTls({
 policyPacket,capturePacket,ownerPublicKeyPem,reviewerPublicKeyPem,
 independentlyPinnedOwnerFingerprint,independentlyPinnedReviewerFingerprint,
 independentlyPinnedCaSpkiSha256,leafCertificatePem,caCertificatePem,
 expectedEndpointOrigin,expectedRequestPath,now=Date.now()
}={}){
 try{
  if(!Number.isSafeInteger(now)||now<1||
   !exact(policyPacket,['payload','signature'])||
   !exact(policyPacket.payload,POLICY))return HOLD('QL512_POLICY_PACKET_REQUIRED');
  const p=policyPacket.payload;
  const host=safeOrigin(p.endpointOrigin);
  if(p.schema!==QL512_POLICY_SCHEMA||
   !host||!safePath(p.requestPath)||
   p.endpointOrigin!==expectedEndpointOrigin||
   p.requestPath!==expectedRequestPath||
   !HEX.test(p.approvedCaSpkiSha256??'')||
   !HEX.test(p.approvedLeafSpkiSha256??'')||
   !ID.test(p.ownerId??'')||
   p.purpose!=='PROVIDER_RECEIPT_READBACK_ONLY'||
   p.transportMode!=='PINNED_HTTPS_443_NO_REDIRECTS'||
   p.receiverEnableApproved!==false||p.customerSendApproved!==false||
   p.customerDataIncluded!==false||p.authorityTransfer!==false||
   !Number.isSafeInteger(p.issuedAtMs)||p.issuedAtMs>now||
   now-p.issuedAtMs>7*86400000||
   !Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=now||
   p.expiresAtMs-p.issuedAtMs>30*86400000)
   return HOLD('QL512_ENDPOINT_POLICY_SCOPE_OR_FRESHNESS_DENIED');
  const owner=key(ownerPublicKeyPem),reviewer=key(reviewerPublicKeyPem);
  if(owner.fp===reviewer.fp||
   owner.fp!==independentlyPinnedOwnerFingerprint||
   reviewer.fp!==independentlyPinnedReviewerFingerprint)
   return HOLD('QL512_DISTINCT_INDEPENDENT_PRE_ENROLLED_SIGNER_PINS_REQUIRED');
  if(!signed(policyPacket,POLICY,owner.key))
   return HOLD('QL512_UNTRUSTED_OWNER_ENDPOINT_POLICY_SIGNATURE');
  if(!exact(capturePacket,['payload','signature'])||
   !exact(capturePacket.payload,CAPTURE))
   return HOLD('QL512_REVIEWER_CERTIFICATE_CAPTURE_REQUIRED');
  const q=capturePacket.payload;
  if(q.schema!==QL512_CAPTURE_SCHEMA||
   q.policyPacketSha256!==digest(policyPacket)||
   q.endpointOrigin!==p.endpointOrigin||
   !ID.test(q.reviewerId??'')||q.reviewerId===p.ownerId||
   !HEX.test(q.leafCertificateDerSha256??'')||
   !HEX.test(q.caCertificateDerSha256??'')||
   q.captureMethod!=='INDEPENDENT_READ_ONLY_TLS_SNAPSHOT_CLAIM'||
   !Number.isSafeInteger(q.observedAtMs)||q.observedAtMs>now||
   now-q.observedAtMs>120000||
   !Number.isSafeInteger(q.issuedAtMs)||
   q.issuedAtMs<q.observedAtMs||q.issuedAtMs>now||
   now-q.issuedAtMs>120000||
   !Number.isSafeInteger(q.expiresAtMs)||q.expiresAtMs<=now||
   q.expiresAtMs-q.issuedAtMs>180000||
   q.expiresAtMs>p.expiresAtMs||
   q.customerDataIncluded!==false||q.authorityTransfer!==false)
   return HOLD('QL512_CAPTURE_SCOPE_OR_FRESHNESS_DENIED');
  if(!signed(capturePacket,CAPTURE,reviewer.key))
   return HOLD('QL512_UNTRUSTED_REVIEWER_CAPTURE_SIGNATURE');
  if(typeof leafCertificatePem!=='string'||typeof caCertificatePem!=='string'||
   leafCertificatePem.length>16000||caCertificatePem.length>16000)
   return HOLD('QL512_BOUNDED_PEM_INPUT_REQUIRED');
  const leaf=new X509Certificate(leafCertificatePem);
  const ca=new X509Certificate(caCertificatePem);
  if(q.leafCertificateDerSha256!==hex(leaf.raw)||
   q.caCertificateDerSha256!==hex(ca.raw))
   return HOLD('QL512_CAPTURE_CERTIFICATE_DIGEST_MISMATCH');
  const caSpki=hex(ca.publicKey.export({type:'spki',format:'der'}));
  const leafSpki=hex(leaf.publicKey.export({type:'spki',format:'der'}));
  if(caSpki!==p.approvedCaSpkiSha256||
   caSpki!==independentlyPinnedCaSpkiSha256||
   leafSpki!==p.approvedLeafSpkiSha256)
   return HOLD('QL512_CA_OR_LEAF_SPKI_PIN_DRIFT');
  if(ca.ca!==true||!ca.checkIssued(ca)||!ca.verify(ca.publicKey)||
   !leaf.checkIssued(ca)||!leaf.verify(ca.publicKey))
   return HOLD('QL512_UNVERIFIED_CA_TO_PEER_CERT_CHAIN');
  if(leaf.checkHost(host,{wildcards:false,subject:'never'})!==host)
   return HOLD('QL512_CERTIFICATE_HOSTNAME_MISMATCH');
  const leafNotBefore=Date.parse(leaf.validFrom);
  const leafNotAfter=Date.parse(leaf.validTo);
  const caNotBefore=Date.parse(ca.validFrom);
  const caNotAfter=Date.parse(ca.validTo);
  if([leafNotBefore,leafNotAfter,caNotBefore,caNotAfter]
   .some(v=>!Number.isFinite(v))||
   leafNotBefore>now||caNotBefore>now||
   leafNotAfter<=now||caNotAfter<=now)
   return HOLD('QL512_CERTIFICATE_NOT_YET_VALID_OR_EXPIRED');
  if(Math.min(leafNotAfter,caNotAfter)-now<14*86400000)
   return HOLD('QL512_CERTIFICATE_EXPIRING_WITHIN_14_DAYS');
  return {build:'QL-512',state:'QL512_OFFLINE_PINNED_TLS_CERTIFICATE_REVIEW_FIELD_HOLD',
   policyDigest:digest(policyPacket),captureDigest:digest(capturePacket),
   endpointDigest:hex(Buffer.from(p.endpointOrigin+p.requestPath)),
   caSpkiSha256:caSpki,leafSpkiSha256:leafSpki,
   certificateExpiresAtMs:leafNotAfter,caExpiresAtMs:caNotAfter,
   ownerPolicySignatureVerified:true,reviewerCaptureSignatureVerified:true,
   twoDistinctSignerPinsMatched:true,caAndPeerSpkiPinsMatched:true,
   suppliedChainSignatureValid:true,hostnameCertificateMatched:true,
   ownerScopeAndExpiryChecked:true,
   independentlyPinnedCaVerified:false,
   independentlyEnrolledKeyCustodyVerified:false,
   originalProviderTlsObserved:false,providerConnected:false,
   liveTlsHandshakeVerified:false,providerAccepted:false,
   providerDelivered:false,serviceChanged:false,
   receiverStarted:false,customerMessageSent:false,
   sendAuthorized:false,activationAuthorized:false,
   fieldCertified:false,networkContacted:false,privateKeysRead:false,
   remaining:[
    'Signed snapshot does not prove live provider presented certificates',
    'Owner and CA public-key pin enrollment must be independently witnessed',
    'Genuine TLS handshake, private endpoint route and provider custody remain unobserved',
    'QL-340C receiver is OFF/UNAUTHORIZED and no customer send is permitted'
   ]};
 }catch{return HOLD('QL512_INVALID_CERTIFICATE_PUBLIC_PIN_OR_SIGNED_PACKET')}
}
