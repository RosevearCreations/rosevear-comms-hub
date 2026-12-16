/** QL564 — trusted server membership projection; no browser-supplied roles.
 * A source-specific signed response and independent account-link signer must
 * agree. No grant is issued and no production database is modified here.
 */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const ROLES=['operator','auditor'];
const SC=['sourceApp','tenantDigest','brandDigest','userId','sourceSubjectDigest','sessionId'];
const L=['schema',...SC,'linkRef','issuedAtMs','expiresAtMs','authorityTransfer'];
const M=['schema',...SC,'linkRef','challenge','membershipVersion','role','active','issuedAtMs','expiresAtMs','authorityTransfer'];
const flags={canSend:false,customerWrites:false,grantWritten:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason});
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const fresh=(p,t,max=60000)=>ms(t)&&ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=max;
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
async function bounded(fn,input){let timer;return await Promise.race([Promise.resolve().then(()=>fn(input)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),4000)})]).finally(()=>clearTimeout(timer))}
export async function ql564PrepareMembership({scope,policy,link,verifyBrowserSession,readMembership,now=()=>Date.now()}={}){
 try{
  if(!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!['tenantDigest','brandDigest','sourceSubjectDigest'].every(k=>hex(scope[k]))||!uuid(scope.userId)||!uuid(scope.sessionId)||!same(policy,scope,['sourceApp','tenantDigest','brandDigest'])||policy.linkPin===policy.sourcePin||typeof verifyBrowserSession!=='function'||typeof readMembership!=='function')return hold('EXACT_SOURCE_SCOPE_REQUIRED');
  // Snapshot caller-owned values before awaiting adapters. Never allow a
  // callback to change the already verified link, scope, or session expiry.
  scope=structuredClone(scope);policy=structuredClone(policy);link=structuredClone(link);
  const lk=pin(policy.linkPublicKeyPem,policy.linkPin),sk=pin(policy.sourcePublicKeyPem,policy.sourcePin),start=now();
  if(!ms(start)||!signed(link,lk,L))return hold('SIGNED_ACCOUNT_LINK_REQUIRED');
  const l=link.payload;if(l.schema!=='rosevear.comms.ql564.account-link.v1'||!same(l,scope,SC)||!hex(l.linkRef)||!fresh(l,start)||l.authorityTransfer!==false)return hold('ACCOUNT_LINK_SCOPE_DENIED');
  // Trusted server adapter must validate the actual Auth token and session
  // (not a decoded JWT, browser metadata, or an email address).
  const session=structuredClone(await bounded(verifyBrowserSession,{userId:scope.userId,sessionId:scope.sessionId})),checked=now();
  if(!exact(session,['userId','sessionId','verified','anonymous','expiresAtMs'])||!same(session,scope,['userId','sessionId'])||session.verified!==true||session.anonymous!==false||!ms(session.expiresAtMs)||!ms(checked)||checked<start||checked-start>4000||session.expiresAtMs<=checked||!fresh(l,checked))return hold('CURRENT_AUTH_SESSION_REQUIRED');
  const challenge=randomBytes(32).toString('hex'),packet=structuredClone(await bounded(readMembership,{...scope,linkRef:l.linkRef,challenge})),end=now(),p=packet?.payload;
  if(!ms(end)||end<checked||end-checked>4000||session.expiresAtMs<=end||!fresh(l,end)||!signed(packet,sk,M)||p.schema!=='rosevear.comms.ql564.source-membership.v1'||!same(p,scope,SC)||p.linkRef!==l.linkRef||p.challenge!==challenge||!ms(p.membershipVersion)||!fresh(p,end)||p.issuedAtMs<checked||p.authorityTransfer!==false||!ROLES.includes(p.role)||typeof p.active!=='boolean')return hold('CURRENT_SIGNED_SOURCE_MEMBERSHIP_REQUIRED');
  const expiresAtMs=Math.min(l.expiresAtMs,session.expiresAtMs,p.expiresAtMs);
  return {...flags,state:p.active?'SOURCE_MEMBERSHIP_PROJECTION_READY':'SOURCE_MEMBERSHIP_REVOCATION_READY',projection:{source_app:scope.sourceApp,tenant_digest:scope.tenantDigest,brand_digest:scope.brandDigest,user_id:scope.userId,session_id:scope.sessionId,source_subject_digest:scope.sourceSubjectDigest,access_role:p.role,active:p.active,membership_version:p.membershipVersion,source_receipt_digest:dig(packet),link_receipt_digest:dig(link),verified_at:new Date(end).toISOString(),expires_at:new Date(expiresAtMs).toISOString()},expiresAtMs};
 }catch{return hold('MEMBERSHIP_OR_SESSION_UNAVAILABLE')}
}

/** End-to-end trusted refresh: never accept a projection from a caller.
 * The private, configured server client is the sole RPC transport.
 * No QL503 access grant is issued and the browser cutover remains separate.
 */
const projectionMatches=(a,b)=>exact(a,Object.keys(b))&&Object.keys(b).every(k=>
 ['verified_at','expires_at'].includes(k)?Date.parse(a[k])===Date.parse(b[k]):a[k]===b[k]);
export async function ql564RefreshMembership({commitProjection,...args}={}){
 if(typeof commitProjection!=='function')return hold('COMMITTED_PROJECTION_WRITER_REQUIRED');
 const prepared=await ql564PrepareMembership(args);
 if(!['SOURCE_MEMBERSHIP_PROJECTION_READY','SOURCE_MEMBERSHIP_REVOCATION_READY'].includes(prepared.state))return prepared;
 try{
  const p=structuredClone(prepared.projection),clock=args.now??(()=>Date.now());
  const before=clock();
  if(!ms(before)||before<Date.parse(p.verified_at)||before>=prepared.expiresAtMs)return hold('PROJECTION_EXPIRED_BEFORE_COMMIT');
  const receipt=structuredClone(await bounded(commitProjection,structuredClone(p)));
  const end=clock();
  if(!ms(end)||end<Date.parse(p.verified_at)||end>=prepared.expiresAtMs||!exact(receipt,['state','projection'])||receipt.state!=='COMMITTED'||!projectionMatches(receipt.projection,p))return hold('COMMITTED_PROJECTION_READBACK_REQUIRED');
  return {...flags,state:p.active?'SOURCE_MEMBERSHIP_COMMITTED':'SOURCE_MEMBERSHIP_REVOCATION_COMMITTED',projectionCommitted:true,expiresAtMs:prepared.expiresAtMs};
 }catch{return hold('COMMITTED_PROJECTION_UNAVAILABLE')}
}
/** Bind a preconfigured private Supabase service client; never import into app/. */
export function ql564ProjectionCommitter(client){
 if(!client||typeof client.rpc!=='function')throw Error('QL564_PRIVATE_CLIENT_REQUIRED');
 return async projection=>{
  const {data,error}=await client.rpc('ql564_commit_source_membership',{p_projection:projection});
  if(error)throw Error('QL564_COMMIT_REJECTED');
  return data;
 };
}
