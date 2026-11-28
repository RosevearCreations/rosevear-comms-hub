/**
 * QL-508: original Windows worker-presence CLAIM and controlled pilot
 * authority REVIEW only. Private Node code; no network or service changes.
 * Signed proof is never a device attestation or send authorization.
 */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql507ReviewPilotPreparation} from './ql507-field-pilot-preflight.mjs';

export const QL508_AUTHORITY_SCHEMA='rosevear.comms.ql508.pilot-authority-review.v1';
const HEX=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{8,96}$/;
const PRESENCE_FIELDS=['hostLabel','serviceCandidate','serviceState','servicePid',
 'inspectionMethod','inspectionTimeMs','receiverState'];
const AUTHORITY_FIELDS=['schema','sourceApp','tenantDigest','messageVersion',
 'observerPacketDigest','presenceDigest','ownerId','pilotPurpose',
 'decision','receiverEnableApproved','customerSendApproved',
 'issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const exact=(v,fields)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const sha=v=>createHash('sha256').update(canonicalize(v)).digest('hex');
function ed(pem){
 const key=createPublicKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('INVALID_ED25519_KEY');
 return {key,fp:createHash('sha256').update(key.export({
  format:'der',type:'spki'})).digest('hex')};
}
const hold=reason=>({state:'HOLD',reason,fieldCertified:false,
 originalDevicePhysicallyAttested:false,serviceIdentityAuthenticated:false,
 privateCredentialCustodyAttested:false,
 providerDeliveryIndependentlyObserved:false,
 originalWindowsPilotAuthorized:false,receiverStarted:false,
 customerMessageSent:false,customerSendAuthorized:false});
/** Parse read-only Windows sc.exe queryex result; never run a command here. */
export function ql508ParseServiceQuery(output){
 if(typeof output!=='string'||output.length>24000)
  return {state:'UNKNOWN',pid:null};
 const m=output.match(/^\s*STATE\s*:\s*\d+\s+(RUNNING|STOPPED|PAUSED|START_PENDING|STOP_PENDING)\b/m);
 const p=output.match(/^\s*PID\s*:\s*(\d+)\s*$/m);
 const pid=p?Number(p[1]):null;
 if(!m||!['RUNNING','STOPPED'].includes(m[1]))return {state:'UNKNOWN',pid:null};
 if(m[1]==='RUNNING'&&(!Number.isSafeInteger(pid)||pid<=0))
  return {state:'UNKNOWN',pid:null};
 return {state:m[1],pid:m[1]==='RUNNING'?pid:null};
}
/**
 * Six distinct issuer keys: source, provider, independent readback reviewer,
 * service identity, independent original-host observer and original owner.
 * A valid fixture stays FIELD_HOLD and can never authorize a send.
 */
export function ql508ReviewControlledPilotAuthority({
 enrollmentPacket,witnessPacket,sourcePacket,providerPacket,
 sourcePublicKeyPem,providerPublicKeyPem,reviewerPublicKeyPem,
 serviceIdentityPublicKeyPem,observerPublicKeyPem,ownerPublicKeyPem,
 expectedSourceApp,expectedTenantDigest,expectedWorkerBundleDigest,
 expectedJournalDigest,currentVersion,
 presence,ownerPacket,now=Date.now()
}={}){
 try{
  const witness=ql507ReviewPilotPreparation({
   enrollmentPacket,witnessPacket,sourcePacket,providerPacket,
   sourcePublicKeyPem,providerPublicKeyPem,reviewerPublicKeyPem,
   serviceIdentityPublicKeyPem,observerPublicKeyPem,expectedSourceApp,
   expectedTenantDigest,expectedWorkerBundleDigest,
   expectedJournalDigest,currentVersion,now
  });
  if(witness.state!=='QL507_SIGNED_PILOT_PREPARATION_CLAIMS_FIELD_HOLD')
   return hold('QL508_QL507_SIGNED_PREPARATION_REQUIRED');
  const pins=[sourcePublicKeyPem,providerPublicKeyPem,
   reviewerPublicKeyPem,serviceIdentityPublicKeyPem,
   observerPublicKeyPem,ownerPublicKeyPem].map(ed);
  if(new Set(pins.map(k=>k.fp)).size!==6)
   return hold('QL508_SIX_DISTINCT_PINS_REQUIRED');
  if(!exact(presence,PRESENCE_FIELDS)||
   presence.hostLabel!=='DESKTOP-AE894KC'||
   presence.serviceCandidate!=='Rosevear-CommsHub'||
   presence.serviceState!=='RUNNING'||
   !Number.isSafeInteger(presence.servicePid)||presence.servicePid<=0||
   presence.inspectionMethod!=='ORIGINAL_WINDOWS_READ_ONLY_SC_QUERY'||
   presence.receiverState!=='NOT_OBSERVED'||
   !Number.isSafeInteger(presence.inspectionTimeMs)||
   presence.inspectionTimeMs>now||now-presence.inspectionTimeMs>60000)
   return hold('QL508_ORIGINAL_SERVICE_RUNNING_OBSERVATION_MISSING');
  const p=ownerPacket?.payload;
  if(!exact(ownerPacket,['payload','signature'])||!exact(p,AUTHORITY_FIELDS)||
   p.schema!==QL508_AUTHORITY_SCHEMA||
   p.sourceApp!==expectedSourceApp||p.tenantDigest!==expectedTenantDigest||
   !HEX.test(p.tenantDigest??'')||
   p.messageVersion!==currentVersion||
   p.observerPacketDigest!==sha(witnessPacket)||
   p.presenceDigest!==sha(presence)||
   !ID.test(p.ownerId??'')||
   p.pilotPurpose!=='ONE_CONTROLLED_TEST_RECIPIENT'||
   p.decision!=='REVIEW_ONLY_NO_ACTIVATION'||
   p.receiverEnableApproved!==false||p.customerSendApproved!==false||
   p.customerDataIncluded!==false||p.authorityTransfer!==false||
   !Number.isSafeInteger(p.issuedAtMs)||p.issuedAtMs>now||
   now-p.issuedAtMs>120000||
   !Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=now||
   p.expiresAtMs-p.issuedAtMs>180000||
   typeof ownerPacket.signature!=='string'||
   !/^[A-Za-z0-9_-]{86}$/.test(ownerPacket.signature))
   return hold('QL508_OWNER_SCOPE_MODE_OR_EXPIRY_DENIED');
  const bytes=Buffer.from(ownerPacket.signature,'base64url');
  if(bytes.length!==64||bytes.toString('base64url')!==ownerPacket.signature||
   !verify(null,Buffer.from(canonicalize(p)),pins[5].key,bytes))
   return hold('QL508_UNTRUSTED_OWNER_REVIEW_SIGNATURE');
  return {state:'QL508_SIGNED_PREPARATORY_AUTHORITY_REVIEW_FIELD_HOLD',
   sourceApp:expectedSourceApp,tenantDigest:expectedTenantDigest,
   reviewedVersion:currentVersion,
   serviceCandidate:presence.serviceCandidate,serviceStateClaim:presence.serviceState,
   servicePidClaim:presence.servicePid,
   observerPacketDigest:sha(witnessPacket),
   localPresenceDigest:sha(presence),
   ownerReviewPacketDigest:sha(ownerPacket),
   ownerReviewSignatureVerified:true,independentSixthSignerVerified:true,
   providerAcceptedClaimVerified:true,
   fieldCertified:false,originalDevicePhysicallyAttested:false,
   serviceIdentityAuthenticated:false,privateCredentialCustodyAttested:false,
   providerDeliveryIndependentlyObserved:false,
   humanAcknowledged:false,originalWindowsPilotAuthorized:false,
   receiverStarted:false,customerMessageSent:false,customerSendAuthorized:false,
   remaining:[
    'Original Windows query is not an independent physical witness',
    'Signed owner review packet is not a supervised production activation',
    'Service credential custody and actual provider delivery still unverified',
    'Separate controlled one-shot pilot approval and real provider readback required'
   ]};
 }catch{return hold('QL508_UNTRUSTED_OBSERVATION_OR_KEY')}
}
