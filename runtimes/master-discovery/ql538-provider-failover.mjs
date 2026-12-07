/** QL538 private failover decision review. Never invokes a provider send.
 * Independently pinned provider receipts and fresh source policy reads must be
 * supplied by enrolled private services, not a browser or customer request.
 * Ambiguous outcome is not a failure and never authorizes alternate delivery.
 */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const H=/^[a-f0-9]{64}$/,ID=/^[A-Za-z0-9_-]{8,96}$/;
const APPS=new Set(['icamp','yw','devilndove','rosiedazzlers']);
const CHANNELS=new Set(['email','sms']);
const JOB=['sourceApp','tenantDigest','noticeDigest','recipientDigest','version','contentDigest'];
const OUTCOME=['schema','intentDigest','providerId','channel','attempt','attemptDigest','outcome','receiptDigest','observedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const SOURCE=['schema','intentDigest','providerId','channel','challenge','currentVersion','consent','noticeState','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hash=x=>createHash('sha256').update(canonicalize(x)).digest('hex');
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hold=reason=>({state:'HOLD',reason,canSend:false,liveDelivery:false,customerWrites:false,operationalAck:false});
function pinned(packet,pin,pem,fields){
 try{
  if(!exact(packet,['payload','signature'])||!exact(packet.payload,fields)||!H.test(pin??'')||
   !/^[A-Za-z0-9_-]{86}$/.test(packet.signature??''))return false;
  const k=createPublicKey(pem),sig=Buffer.from(packet.signature,'base64url');
  return k.asymmetricKeyType==='ed25519'&&createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex')===pin&&
   sig.length===64&&sig.toString('base64url')===packet.signature&&verify(null,Buffer.from(canonicalize(packet.payload)),k,sig);
 }catch{return false}
}
function bounded(call){let timer;return Promise.race([Promise.resolve().then(call),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer))}
/** Attempts must come from the private durable outbox readback, including any
 * interrupted attempt. Never infer "not accepted" from a timeout or HTTP error.
 * The review does not reserve an attempt, so it cannot authorize dispatch. */
export async function ql538ReviewFailover({job,policy,readAttempts,readSource,now=()=>Date.now()}={}){
 try{
  if(!exact(job,JOB)||!APPS.has(job.sourceApp)||!['tenantDigest','noticeDigest','recipientDigest','contentDigest'].every(k=>H.test(job[k]??''))||
   !ms(job.version)||!policy||policy.sourceApp!==job.sourceApp||policy.tenantDigest!==job.tenantDigest||
   !H.test(policy.sourcePin??'')||!Number.isSafeInteger(policy.maxAttempts)||policy.maxAttempts<1||policy.maxAttempts>4||
   !Array.isArray(policy.routes)||policy.routes.length<1||policy.routes.length>3||
   policy.routes.some(r=>!r||!ID.test(r.id??'')||!CHANNELS.has(r.channel)||!H.test(r.pin??'')||r.pin===policy.sourcePin||typeof r.publicKeyPem!=='string')||
   new Set(policy.routes.map(r=>r.id)).size!==policy.routes.length||new Set(policy.routes.map(r=>r.pin)).size!==policy.routes.length||
   typeof readAttempts!=='function'||typeof readSource!=='function'||typeof now!=='function')return hold('EXACT_PRIVATE_FAILOVER_POLICY_REQUIRED');
  const intentDigest=hash(job),start=now();if(!ms(start))return hold('INVALID_CLOCK');
  const attempts=await bounded(()=>readAttempts(intentDigest));
  const checked=now();
  if(!ms(checked)||checked<start||checked-start>5000||!Array.isArray(attempts)||attempts.length>policy.maxAttempts)return hold('DURABLE_ATTEMPT_HISTORY_REQUIRED');
  let last=null;
  for(let i=0;i<attempts.length;i++){
   const row=attempts[i],route=policy.routes.find(r=>r.id===row?.providerId);
   if(!route||row.attempt!==i+1||row.channel!==route.channel||row.intentDigest!==intentDigest||
    !H.test(row.attemptDigest??'')||!ms(row.startedAtMs)||row.startedAtMs>checked||
    (last&&row.startedAtMs<last.observedAtMs))return hold('ATTEMPT_SEQUENCE_OR_SCOPE_INVALID');
   if(!row.outcomePacket)return hold('AMBIGUOUS_PRIOR_ATTEMPT_RECONCILE_FIRST');
   const p=row.outcomePacket.payload;
   if(!pinned(row.outcomePacket,route.pin,route.publicKeyPem,OUTCOME)||p.schema!=='rosevear.comms.ql538.provider-outcome.v1'||
    p.intentDigest!==intentDigest||p.providerId!==route.id||p.channel!==route.channel||p.attempt!==row.attempt||p.attemptDigest!==row.attemptDigest||
    !H.test(p.receiptDigest??'')||!ms(p.observedAtMs)||p.observedAtMs<row.startedAtMs||p.observedAtMs>checked||
    !ms(p.expiresAtMs)||p.expiresAtMs<=checked||p.expiresAtMs-p.observedAtMs>120000||
    p.customerDataIncluded!==false||p.authorityTransfer!==false)return hold('CURRENT_SIGNED_PROVIDER_OUTCOME_REQUIRED');
   if(p.outcome==='ACCEPTED'||p.outcome==='DELIVERED')return {...hold('ORIGINAL_RECEIPT_FOUND_NO_FALLBACK'),state:'ORIGINAL_RECEIPT_REVIEW_ONLY',receiptDigest:p.receiptDigest};
   if(p.outcome!=='DEFINITIVELY_NOT_ACCEPTED')return hold('AMBIGUOUS_PRIOR_ATTEMPT_RECONCILE_FIRST');
   last=p;
  }
  if(attempts.length>=policy.maxAttempts)return hold('RETRY_BUDGET_EXHAUSTED');
  const retryAt=last?last.observedAtMs+Math.min(60000,1000*2**(attempts.length-1)):checked;
  if(checked<retryAt)return {...hold('BOUNDED_BACKOFF'),retryAtMs:retryAt};
  // Do not recycle exhausted routes; a new route needs its own source consent.
  const route=policy.routes.find(r=>!attempts.some(a=>a.providerId===r.id));
  if(!route)return hold('NO_UNUSED_APPROVED_PROVIDER');
  const challenge=randomBytes(32).toString('hex');
  const source=await bounded(()=>readSource({intentDigest,providerId:route.id,channel:route.channel,challenge}));
  const end=now(),p=source?.payload;
  if(!ms(end)||end<checked||end-checked>5000||!pinned(source,policy.sourcePin,policy.sourcePublicKeyPem,SOURCE)||
   p.schema!=='rosevear.comms.ql538.source-route-review.v1'||p.intentDigest!==intentDigest||p.providerId!==route.id||
   p.channel!==route.channel||p.challenge!==challenge||p.currentVersion!==job.version||
   p.consent!=='SERVICE_ALLOWED'||p.noticeState!=='ACTIVE'||!ms(p.issuedAtMs)||p.issuedAtMs<checked||p.issuedAtMs>end||
   !ms(p.expiresAtMs)||p.expiresAtMs<=end||p.expiresAtMs-p.issuedAtMs>30000||
   p.customerDataIncluded!==false||p.authorityTransfer!==false)return hold('FRESH_SOURCE_CHANNEL_CONSENT_AND_NOTICE_REQUIRED');
  if(last&&last.expiresAtMs<=end)return hold('PRIOR_PROVIDER_EVIDENCE_EXPIRED');
  return {state:'APPROVED_ROUTE_REVIEW_ONLY',providerId:route.id,channel:route.channel,attempt:attempts.length+1,
   canSend:false,liveDelivery:false,customerWrites:false,operationalAck:false};
 }catch{return hold('PRIVATE_PROVIDER_OR_SOURCE_READ_UNAVAILABLE')}
}
