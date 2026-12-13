/** QL537: independently signed current source state, permanent version-specific
 * outbound notice suppression. Separate from historical provider receipt import.
 * Private Node runtime only; never a dispatch path. The owning application is
 * authoritative. Caller must obtain the pin and adapter from trusted custody.
 */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {mkdirSync,lstatSync,openSync,readFileSync,writeFileSync,fsyncSync,closeSync,fstatSync,constants,readdirSync} from 'node:fs';
import {isAbsolute,resolve,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
const H=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/,ID=/^[A-Za-z0-9_-]{8,96}$/;
const APPS=new Set(['icamp','yw','rosiedazzlers','devilndove']);
const JOB=['sourceApp','tenantDigest','businessObjectDigest','noticeId','noticeVersion','contentDigest'];
const FIELDS=['schema',...JOB,'challenge','sourceRevision','currentVersion','currentContentDigest','businessState','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const REASONS=new Set(['CANCELLED','WITHDRAWN','FILLED','SUPERSEDED']);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
const hash=v=>createHash('sha256').update(canonicalize(v)).digest('hex');
const ms=v=>Number.isSafeInteger(v)&&v>0;
const hold=reason=>({state:'HOLD',reason,canSend:false,customerWrites:false,operationalAck:false});
const suppressed=r=>({state:'DURABLE_NOTICE_SUPPRESSED',reason:r.reason,recordDigest:r.digest,canSend:false,customerWrites:false,operationalAck:false});
function validJob(j){return exact(j,JOB)&&APPS.has(j.sourceApp)&&H.test(j.tenantDigest??'')&&H.test(j.businessObjectDigest??'')&&ID.test(j.noticeId??'')&&ms(j.noticeVersion)&&H.test(j.contentDigest??'')}
// Identity excludes content: two bodies claiming the same version cannot bypass suppression.
const keyFor=j=>hash([j.sourceApp,j.tenantDigest,j.businessObjectDigest,j.noticeId,j.noticeVersion]);
/** Append-only local suppression markers. Owner-only directory, exclusive create,
 * file and directory fsync. A truncated/corrupt marker is HOLD, never absent.
 * No auto-delete, expiry, reactivation or copying a marker between tenants. */
export function openQl537SuppressionLedger(directory){
 if(process.platform==='win32')throw Error('QL537_WINDOWS_ACL_LEDGER_REQUIRED');
 if(typeof directory!=='string'||!isAbsolute(directory))throw Error('PRIVATE_ABSOLUTE_PATH_REQUIRED');
 const root=resolve(directory);mkdirSync(root,{recursive:true,mode:0o700});
 const st=lstatSync(root);if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077))throw Error('UNSAFE_PRIVATE_DIRECTORY');
 const filename=id=>{if(!H.test(id??''))throw Error('INVALID_NOTICE_KEY');return join(root,id+'.json')};
 function read(id){
  let fd;try{fd=openSync(filename(id),constants.O_RDONLY|constants.O_NOFOLLOW)}
  catch(e){if(e.code==='ENOENT')return null;throw e}
  try{
   const s=fstatSync(fd);if(!s.isFile()||(s.mode&0o077)||s.size>4096)throw Error('UNSAFE_SUPPRESSION_MARKER');
   const r=JSON.parse(readFileSync(fd,'utf8'));
   if(!exact(r,['id','reason','evidenceDigest','recordedAtMs','digest'])||r.id!==id||!REASONS.has(r.reason)||!H.test(r.evidenceDigest??'')||!ms(r.recordedAtMs))throw Error('INVALID_SUPPRESSION_MARKER');
   const {digest,...record}=r;if(digest!==hash(record))throw Error('SUPPRESSION_DIGEST_MISMATCH');
   return r;
  }finally{closeSync(fd)}
 }
 function recordOnce(id,reason,evidenceDigest,recordedAtMs){
  const existing=read(id);if(existing)return existing;
  if(!REASONS.has(reason)||!H.test(evidenceDigest??'')||!ms(recordedAtMs))throw Error('INVALID_SUPPRESSION_EVIDENCE');
  if(readdirSync(root).length>=10000)throw Error('SUPPRESSION_CAPACITY_HOLD');
  const record={id,reason,evidenceDigest,recordedAtMs},r={...record,digest:hash(record)};
  let fd;try{fd=openSync(filename(id),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600)}
  catch(e){if(e.code==='EEXIST'){const prior=read(id);if(prior)return prior}throw e}
  try{writeFileSync(fd,JSON.stringify(r));fsyncSync(fd)}finally{closeSync(fd)}
  const dir=openSync(root,constants.O_RDONLY);try{fsyncSync(dir)}finally{closeSync(dir)}
  const persisted=read(id);if(persisted?.digest!==r.digest)throw Error('SUPPRESSION_READBACK_MISMATCH');
  return persisted;
 }
 return Object.freeze({read,recordOnce});
}
/** Fresh source read at every queue/replay review. Terminal suppression is
 * durable even if the source is later unavailable or reports old state.
 * Current active status is review-only, not an atomic authorization to send. */
export async function ql537ReviewQueuedNotice({job,policy,sourcePublicKeyPem,ledger,readCurrent,now=()=>Date.now()}={}){
 try{
  if(!validJob(job)||!policy||job.sourceApp!==policy.sourceApp||job.tenantDigest!==policy.tenantDigest||
   !SHA.test(policy.sourceRevision??'')||!H.test(policy.sourcePin??'')||
   typeof ledger?.read!=='function'||typeof ledger?.recordOnce!=='function'||typeof now!=='function')
    return hold('EXACT_NOTICE_SCOPE_AND_PRIVATE_LEDGER_REQUIRED');
  const id=keyFor(job),prior=ledger.read(id);
  if(prior)return suppressed(prior);
  const k=createPublicKey(sourcePublicKeyPem);
  if(k.asymmetricKeyType!=='ed25519'||createHash('sha256').update(k.export({format:'der',type:'spki'})).digest('hex')!==policy.sourcePin||typeof readCurrent!=='function')
   return hold('INDEPENDENT_SOURCE_PIN_AND_READ_REQUIRED');
  const start=now();if(!ms(start))return hold('INVALID_CLOCK');
  const challenge=randomBytes(32).toString('hex');let timer;
  const packet=await Promise.race([Promise.resolve().then(()=>readCurrent({...job,challenge})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now(),p=packet?.payload;
  if(!ms(end)||end<start||end-start>5000||!exact(packet,['payload','signature'])||!exact(p,FIELDS)||
   p.schema!=='rosevear.comms.ql537.notice-state.v1'||!JOB.every(v=>p[v]===job[v])||
   p.challenge!==challenge||p.sourceRevision!==policy.sourceRevision||
   !ms(p.currentVersion)||p.currentVersion<job.noticeVersion||!H.test(p.currentContentDigest??'')||
   !['ACTIVE','CANCELLED','WITHDRAWN','FILLED'].includes(p.businessState)||
   !ms(p.issuedAtMs)||p.issuedAtMs<start||p.issuedAtMs>end||!ms(p.expiresAtMs)||p.expiresAtMs<=end||
   p.expiresAtMs-p.issuedAtMs>30000||p.customerDataIncluded!==false||p.authorityTransfer!==false||
   !/^[A-Za-z0-9_-]{86}$/.test(packet.signature??''))return hold('CURRENT_SIGNED_BUSINESS_STATE_REQUIRED');
  const sig=Buffer.from(packet.signature,'base64url');
  if(sig.length!==64||sig.toString('base64url')!==packet.signature||!verify(null,Buffer.from(canonicalize(p)),k,sig))return hold('SOURCE_SIGNATURE_DENIED');
  const reason=p.businessState!=='ACTIVE'?p.businessState:p.currentVersion>job.noticeVersion?'SUPERSEDED':null;
  if(reason){
   const saved=ledger.recordOnce(id,reason,hash(packet),end);
   const readback=ledger.read(id);
   if(!saved||readback?.digest!==saved.digest)return hold('SUPPRESSION_COMMIT_READBACK_REQUIRED');
   return suppressed(readback);
  }
  if(p.currentContentDigest!==job.contentDigest)return hold('IMMUTABLE_NOTICE_CONTENT_CONFLICT');
  const concurrent=ledger.read(id);if(concurrent)return suppressed(concurrent);
  return {state:'CURRENT_NOTICE_REVIEW_ONLY',canSend:false,customerWrites:false,operationalAck:false};
 }catch{return hold('SOURCE_OR_SUPPRESSION_LEDGER_UNAVAILABLE')}
}
