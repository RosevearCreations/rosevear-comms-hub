/** QL536 private source-owned consent precheck, never a dispatch grant.
 * The policy and readCurrent adapter must be independently enrolled and
 * authenticated by the private runtime. Never accept them from a browser.
 * The owning business remains the authority for consent and suppression.
 */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const APPS=new Set(['icamp','yw','devilndove','rosiedazzlers']);
const CHANNELS=new Set(['email','sms','voice']);
const PHASES=new Set(['INTAKE','BEFORE_SEND','RETRY']);
const H=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/,ID=/^[A-Za-z0-9_-]{8,96}$/;
const REQUEST=['sourceApp','tenantDigest','subjectDigest','channel','purpose','messageId','messageVersion','contentDigest'];
const FIELDS=['schema',...REQUEST,'phase','challenge','sourceRevision','policyVersion','consentVersion','decision','preferredChannel','suppressed','basis','evidenceDigest','issuedAtMs','expiresAtMs','consentExpiresAtMs','customerDataIncluded','authorityTransfer'];
const exact=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const hash=v=>createHash('sha256').update(v).digest('hex');
const ms=v=>Number.isSafeInteger(v)&&v>0;
const version=v=>Number.isSafeInteger(v)&&v>0;
const hold=reason=>({state:'HOLD',reason,canSend:false,customerWrites:false,consentGranted:false});
export async function ql536ReviewCurrentConsent({request,phase,policy,sourcePublicKeyPem,readCurrent,now=()=>Date.now()}={}){
 try{
  if(!exact(request,REQUEST)||!APPS.has(request.sourceApp)||!H.test(request.tenantDigest??'')||
   !H.test(request.subjectDigest??'')||!H.test(request.contentDigest??'')||!CHANNELS.has(request.channel)||
   !ID.test(request.messageId??'')||!version(request.messageVersion)||
   !['SERVICE','MARKETING','MIXED'].includes(request.purpose)||!PHASES.has(phase)||
   !policy||request.sourceApp!==policy.sourceApp||request.tenantDigest!==policy.tenantDigest||
   !SHA.test(policy.sourceRevision??'')||!H.test(policy.sourcePin??'')||
   !ID.test(policy.policyVersion??'')||!version(policy.minimumConsentVersion)||
   typeof readCurrent!=='function'||typeof now!=='function')
    return hold('EXACT_SOURCE_POLICY_AND_SCOPE_REQUIRED');
  if(request.purpose!=='SERVICE'||request.channel==='voice')return hold('SEPARATE_PURPOSE_OR_VOICE_REVIEW_REQUIRED');
  if(typeof sourcePublicKeyPem!=='string'||!sourcePublicKeyPem.startsWith('-----BEGIN PUBLIC KEY-----'))return hold('SOURCE_PUBLIC_KEY_REQUIRED');
  const key=createPublicKey(sourcePublicKeyPem);
  if(key.asymmetricKeyType!=='ed25519'||hash(key.export({format:'der',type:'spki'}))!==policy.sourcePin)
    return hold('INDEPENDENT_SOURCE_PIN_REQUIRED');
  const start=now();if(!ms(start))return hold('INVALID_CLOCK');
  const challenge=randomBytes(32).toString('hex');
  // Bounded, challenge-specific read from the source; never reuse an intake
  // response at retry. Adapter must impose its own network deadline as well.
  let timer;
  const response=await Promise.race([
   Promise.resolve().then(()=>readCurrent({...request,phase,challenge})),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})
  ]).finally(()=>clearTimeout(timer));
  const end=now(),p=response?.payload;
  if(!ms(end)||end<start||end-start>5000||
   !exact(response,['payload','signature'])||!exact(p,FIELDS)||
   !/^[A-Za-z0-9_-]{86}$/.test(response.signature??'')||
   p.schema!=='rosevear.comms.ql536.source-consent-readback.v1'||
   !REQUEST.every(k=>p[k]===request[k])||p.phase!==phase||p.challenge!==challenge||
   p.sourceRevision!==policy.sourceRevision||p.policyVersion!==policy.policyVersion||
   !version(p.consentVersion)||p.consentVersion<policy.minimumConsentVersion||
   !ms(p.issuedAtMs)||p.issuedAtMs<start||p.issuedAtMs>end||
   !ms(p.expiresAtMs)||p.expiresAtMs<=end||p.expiresAtMs-p.issuedAtMs>30000||
   p.customerDataIncluded!==false||p.authorityTransfer!==false)
    return hold('FRESH_SCOPED_SOURCE_READBACK_REQUIRED');
  const sig=Buffer.from(response.signature,'base64url');
  if(sig.length!==64||sig.toString('base64url')!==response.signature||
   !verify(null,Buffer.from(canonicalize(p)),key,sig))return hold('SOURCE_CONSENT_SIGNATURE_DENIED');
  if(p.suppressed!==false||p.decision!=='SERVICE_ALLOWED')return hold('SUPPRESSED_OR_CONSENT_UNKNOWN');
  if(p.preferredChannel!==request.channel)return hold('CHANNEL_PREFERENCE_MISMATCH');
  if(!['SOURCE_REVIEWED_SERVICE_BASIS','SOURCE_REVIEWED_EXPRESS_CONSENT'].includes(p.basis)||
   !H.test(p.evidenceDigest??'')||!ms(p.consentExpiresAtMs)||p.consentExpiresAtMs<=end)
    return hold('CURRENT_CONSENT_BASIS_AND_EXPIRY_REQUIRED');
  return {state:'SOURCE_CONSENT_PRECHECK_ONLY',phase,consentVersion:p.consentVersion,expiresAtMs:Math.min(p.expiresAtMs,p.consentExpiresAtMs),
   evidenceSha256:hash(canonicalize(response)),canSend:false,customerWrites:false,consentGranted:false};
 }catch{return hold('SOURCE_CONSENT_READ_UNAVAILABLE_OR_INVALID')}
}
