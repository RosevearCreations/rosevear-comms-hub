/** QL534 private enrollment proof admission. Never enrolls a workload or
 * grants access. Trust policy and keys MUST be loaded by the private broker
 * from independent provider/source custody, never from a client request.
 * Restricted RS256 provider token profile; unsupported formats HOLD.
 * No raw token, public key, subject, customer data or secret returned.
 * See RFC 8725 sections 3.1, 3.8, 3.9 and 3.12. */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from '../master-discovery/manifest.mjs';
const H=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/,ID=/^[A-Za-z0-9_-]{8,128}$/;
const peers=new Set(['ai-data-platform','rosevear-ai-hub','icamp','yw','devilndove','rosiedazzlers']);
const providers=new Set(['CLOUDFLARE_WORKER_OIDC','MANAGED_KMS_OIDC']);
const fields=['schema','shellId','sourceRevision','providerTokenSha256','challengeNonce','sourceKeySha256','issuedAt','expiresAt','purpose','authorityTransfer','customerDataIncluded'];
const hash=v=>createHash('sha256').update(v).digest('hex');
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const sec=v=>Number.isSafeInteger(v)&&v>0;
const hold=reason=>({state:'HOLD',reason,enrolled:false,operationalAckVerified:false,canGrant:false,canSend:false});
function bytes(s){if(typeof s!=='string'||!s||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('encoding');const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s)throw Error('encoding');return b}
const decode=s=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes(s)));
function key(pem){if(typeof pem!=='string'||pem.length>16000||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))throw Error('public key required');const k=createPublicKey(pem);return {k,fp:hash(k.export({format:'der',type:'spki'}))}}
function httpsIssuer(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.port===''&&s.length<=512}catch{return false}}
export async function ql534AdmitEnrollmentProof({token,peerPacket,policy,providerPublicKeyPem,peerPublicKeyPem,replayLedger,now=Date.now()}={}){
 try{
  if(!policy||!providers.has(policy.provider)||!peers.has(policy.shellId)||
   !httpsIssuer(policy.issuer)||typeof policy.subject!=='string'||policy.subject.length<12||policy.subject.length>512||
   typeof policy.audience!=='string'||policy.audience.length<12||policy.audience.length>512||
   !['JWT','at+jwt'].includes(policy.tokenType)||!ID.test(policy.keyId??'')||
   !H.test(policy.providerKeySha256??'')||!H.test(policy.peerKeySha256??'')||
   !SHA.test(policy.sourceRevision??'')||!H.test(policy.challengeNonce??'')||
   !sec(now)||!sec(policy.expiresAtMs)||policy.expiresAtMs<=now||
   typeof token!=='string'||token.length>16000||typeof replayLedger?.claimOnce!=='function')
   return hold('INDEPENDENT_PROVIDER_POLICY_AND_REPLAY_LEDGER_REQUIRED');
  const segments=token.split('.');if(segments.length!==3)return hold('INVALID_TOKEN_FORMAT');
  const [h,p,s]=segments,header=decode(h),claims=decode(p);
  if(!exact(header,['alg','kid','typ'])||header.alg!=='RS256'||header.kid!==policy.keyId||header.typ!==policy.tokenType)
   return hold('TOKEN_ALGORITHM_TYPE_OR_KEY_DENIED');
  const issuer=key(providerPublicKeyPem),peer=key(peerPublicKeyPem);
  if(issuer.k.asymmetricKeyType!=='rsa'||(issuer.k.asymmetricKeyDetails?.modulusLength??0)<2048||
   peer.k.asymmetricKeyType!=='ed25519'||issuer.fp!==policy.providerKeySha256||peer.fp!==policy.peerKeySha256||
   issuer.fp===peer.fp||!verify('RSA-SHA256',Buffer.from(h+'.'+p),issuer.k,bytes(s)))
   return hold('INDEPENDENT_KEY_PIN_OR_PROVIDER_SIGNATURE_DENIED');
  const n=Math.floor(now/1000);
  if(!claims||typeof claims!=='object'||Array.isArray(claims)||claims.iss!==policy.issuer||
   claims.sub!==policy.subject||claims.aud!==policy.audience||!ID.test(claims.jti??'')||
   !sec(claims.iat)||!sec(claims.exp)||claims.iat>n||n-claims.iat>120||
   claims.exp<=n||claims.exp-claims.iat>300||claims.exp*1000>policy.expiresAtMs||
   (claims.nbf!==undefined&&(!sec(claims.nbf)||claims.nbf>n||claims.nbf>=claims.exp)))
   return hold('TOKEN_ISSUER_SUBJECT_AUDIENCE_OR_FRESHNESS_DENIED');
  const tokenDigest=hash(token),q=peerPacket?.payload;
  if(!exact(peerPacket,['payload','signature'])||!exact(q,fields)||
   q.schema!=='rosevear.comms.ql534.peer-enrollment-proof.v1'||q.shellId!==policy.shellId||
   q.sourceRevision!==policy.sourceRevision||q.providerTokenSha256!==tokenDigest||
   q.challengeNonce!==policy.challengeNonce||q.sourceKeySha256!==peer.fp||
   q.purpose!=='METADATA_TEST_ENROLLMENT_ONLY'||q.authorityTransfer!==false||q.customerDataIncluded!==false||
   !sec(q.issuedAt)||!sec(q.expiresAt)||q.issuedAt<claims.iat||q.issuedAt>n||n-q.issuedAt>120||
   q.expiresAt<=n||q.expiresAt>claims.exp||q.expiresAt-q.issuedAt>120||
   !verify(null,Buffer.from(canonicalize(q)),peer.k,bytes(peerPacket.signature)))
   return hold('PEER_SIGNATURE_CHALLENGE_SCOPE_OR_REVISION_DENIED');
  // Atomic durable uniqueness across provider/issuer/JTI and challenge. The
  // private store must claim both keys in ONE transaction, not one per call.
  const replayKey=hash(canonicalize([policy.provider,policy.issuer,claims.jti]));
  const challengeKey=hash(canonicalize([policy.shellId,policy.challengeNonce]));
  if(await replayLedger.claimOnce({replayKey,challengeKey,expiresAtMs:claims.exp*1000})!==true)
   return hold('DUPLICATE_OR_UNAVAILABLE_ENROLLMENT_REPLAY_LEDGER');
  return {state:'SIGNED_ENROLLMENT_PROOF_ADMITTED_REVIEW_ONLY',shellId:policy.shellId,
   sourceRevision:policy.sourceRevision,provider:policy.provider,tokenSha256:tokenDigest,
   peerProofSha256:hash(canonicalize(peerPacket)),providerSignatureVerified:true,peerSignatureVerified:true,
   enrolled:false,operationalAckVerified:false,canGrant:false,canSend:false};
 }catch{return hold('INVALID_ENROLLMENT_PROOF_OR_LEDGER_UNAVAILABLE')}
}
