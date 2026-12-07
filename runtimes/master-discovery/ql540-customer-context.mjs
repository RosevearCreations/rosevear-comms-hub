/** QL540 private read-only source-owned conversation context. Never merges customer identities or dispatches. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const H=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/;
const APPS=new Set(['icamp','yw','devilndove','rosiedazzlers']);
const WORK={icamp:['BOOKING','STAY','SERVICE_REQUEST'],yw:['QUOTE','WORK_ORDER','SERVICE_REQUEST'],devilndove:['ORDER','CUSTOM_ORDER','REPAIR'],rosiedazzlers:['BOOKING','DETAIL_JOB','QUOTE']};
const STATUS=new Set(['REQUESTED','PENDING','CONFIRMED','IN_PROGRESS','COMPLETED','CANCELLED','UNKNOWN']);
const EVENTS=new Set(['SOURCE_SAVED','PROVIDER_ACCEPTED_CLAIM','PROVIDER_DELIVERED_CLAIM','INBOUND_REPLY_CLAIM','STAFF_REVIEW']);
const SCOPE=['sourceApp','tenantDigest','contactRef','operatorDigest'];
const GRANT=['schema',...SCOPE,'role','grantId','issuedAtMs','expiresAtMs','permission','customerDataIncluded','authorityTransfer'];
const CONTEXT=['schema',...SCOPE,'grantId','challenge','sourceRevision','contextVersion','conversations','work','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const ms=n=>Number.isSafeInteger(n)&&n>0;
const digest=v=>createHash('sha256').update(v).digest('hex');
const hold=reason=>({state:'HOLD',reason,conversations:[],work:[],canSend:false,customerWrites:false,identityLinked:false});
function trustedKey(pem,pin){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!H.test(pin??'')||digest(k.export({type:'spki',format:'der'}))!==pin)throw Error('PIN');return k}
function signed(packet,k,fields){if(!exact(packet,['payload','signature'])||!exact(packet.payload,fields)||!/^[A-Za-z0-9_-]{86}$/.test(packet.signature??''))return false;
 const sig=Buffer.from(packet.signature,'base64url');return sig.length===64&&sig.toString('base64url')===packet.signature&&verify(null,Buffer.from(canonicalize(packet.payload)),k,sig)}
const scopeOK=(p,s)=>SCOPE.every(k=>p[k]===s[k]);
const current=(p,at,max)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=at&&p.expiresAtMs>at&&p.expiresAtMs-p.issuedAtMs<=max;
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
function validRows(p){
 if(!Array.isArray(p.conversations)||p.conversations.length>100||!Array.isArray(p.work)||p.work.length>50)return false;
 const threads=new Set(),work=new Set(),events=new Set();
 for(const c of p.conversations){
  if(!exact(c,['threadRef','channel','events'])||!H.test(c.threadRef??'')||threads.has(c.threadRef)||!['email','sms','voice','web'].includes(c.channel)||!Array.isArray(c.events)||c.events.length>100)return false;
  threads.add(c.threadRef);let prior=0;
  for(const e of c.events){if(!exact(e,['eventRef','kind','occurredAtMs','version'])||!H.test(e.eventRef??'')||events.has(e.eventRef)||events.size>=500||!EVENTS.has(e.kind)||!ms(e.occurredAtMs)||e.occurredAtMs<prior||e.occurredAtMs>p.issuedAtMs||!ms(e.version))return false;events.add(e.eventRef);prior=e.occurredAtMs;}
 }
 for(const w of p.work){if(!exact(w,['workRef','kind','status','version','updatedAtMs'])||!H.test(w.workRef??'')||work.has(w.workRef)||!WORK[p.sourceApp].includes(w.kind)||!STATUS.has(w.status)||!ms(w.version)||!ms(w.updatedAtMs)||w.updatedAtMs>p.issuedAtMs)return false;work.add(w.workRef);}
 return true;
}
/** Policy/pins and access grant originate in authenticated private services, not UI input.
 * Source must check grant and its own contact/thread/work associations on every read.
 * Readback is metadata only: no names, phone, email, message bodies, addresses or linkage across brands.
 */
export async function ql540ReadCustomerContext({scope,policy,grant,readCurrent,now=()=>Date.now()}={}){
 try{
  if(!exact(scope,SCOPE)||!APPS.has(scope.sourceApp)||!SCOPE.slice(1).every(k=>H.test(scope[k]??''))||
   !policy||policy.sourceApp!==scope.sourceApp||policy.tenantDigest!==scope.tenantDigest||!SHA.test(policy.sourceRevision??'')||
   !H.test(policy.accessPin??'')||policy.accessPin===policy.sourcePin||typeof readCurrent!=='function'||typeof now!=='function')return hold('EXACT_BRAND_TENANT_SCOPE_REQUIRED');
  const access=trustedKey(policy.accessPublicKeyPem,policy.accessPin),source=trustedKey(policy.sourcePublicKeyPem,policy.sourcePin),start=now();
  if(!ms(start)||!signed(grant,access,GRANT))return hold('INDEPENDENT_ACCESS_GRANT_REQUIRED');
  const g=grant.payload;
  if(g.schema!=='rosevear.comms.ql540.context-grant.v1'||!scopeOK(g,scope)||!['operator','auditor'].includes(g.role)||!H.test(g.grantId??'')||g.permission!=='READ_CONTEXT_ONLY'||!privacy(g)||!current(g,start,30000))return hold('FRESH_SCOPED_ACCESS_GRANT_REQUIRED');
  const challenge=randomBytes(32).toString('hex');let timer;
  const packet=await Promise.race([Promise.resolve().then(()=>readCurrent({...scope,grant,challenge})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now();
  if(!ms(end)||end<start||end-start>5000||!current(g,end,30000)||!signed(packet,source,CONTEXT))return hold('CURRENT_SOURCE_CONTEXT_REQUIRED');
  const p=packet.payload;
  if(p.schema!=='rosevear.comms.ql540.source-context.v1'||!scopeOK(p,scope)||p.grantId!==g.grantId||p.challenge!==challenge||p.sourceRevision!==policy.sourceRevision||!ms(p.contextVersion)||!current(p,end,30000)||p.issuedAtMs<start||!privacy(p)||!validRows(p))return hold('SOURCE_CONTEXT_SCOPE_OR_SCHEMA_DENIED');
  return {state:'SOURCE_CONTEXT_READ_ONLY',sourceApp:p.sourceApp,tenantDigest:p.tenantDigest,contactRef:p.contactRef,role:g.role,sourceRevision:p.sourceRevision,contextVersion:p.contextVersion,expiresAtMs:Math.min(g.expiresAtMs,p.expiresAtMs),evidenceDigest:digest(canonicalize(packet)),
   conversations:p.conversations.map(c=>({threadRef:c.threadRef,channel:c.channel,events:c.events.map(e=>({...e}))})),
   work:p.work.map(w=>({...w})),canSend:false,customerWrites:false,identityLinked:false};
 }catch{return hold('PRIVATE_SOURCE_OR_ACCESS_UNAVAILABLE')}
}
