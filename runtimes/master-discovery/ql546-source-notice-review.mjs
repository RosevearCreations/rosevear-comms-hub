/** QL546 private source-owned versioned notice review support, no dispatch path. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql540ReadCustomerContext} from './ql540-customer-context.mjs';
export const hexNotice=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const msNotice=x=>Number.isSafeInteger(x)&&x>0;
export const exactNotice=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const hash=x=>createHash('sha256').update(x).digest('hex');
const SCOPE=['sourceApp','tenantDigest','contactRef','operatorDigest'];
const REQ=['threadRef','workRef','workVersion','noticeRef','noticeVersion','contentDigest'];
const FIELDS=['schema',...SCOPE,...REQ,'sourceRevision','contextVersion','contextDigest','challenge','currentNoticeVersion','currentContentDigest','noticeState','consent','transport','detail','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const boundary={canSend:false,customerWrites:false,financialWrites:false,fieldCertified:false,dispatchAuthorized:false};
const hold=reason=>({...boundary,state:'HOLD',reason});
export async function reviewSourceNotice({scope,policy,grant,readCurrent,request,readNotice,now=()=>Date.now()}={},config){
 try{
  if(scope?.sourceApp!==config.app||!exactNotice(request,REQ)||!['threadRef','workRef','noticeRef','contentDigest'].every(k=>hexNotice(request[k]))||!msNotice(request.workVersion)||!msNotice(request.noticeVersion)||typeof readNotice!=='function')return hold('EXACT_SOURCE_NOTICE_REQUIRED');
  const ctx=await ql540ReadCustomerContext({scope,policy,grant,readCurrent,now});
  if(ctx.state!=='SOURCE_CONTEXT_READ_ONLY'||!ctx.conversations.some(t=>t.threadRef===request.threadRef)||!ctx.work.some(w=>w.workRef===request.workRef&&w.version===request.workVersion&&config.workKinds.includes(w.kind)))return hold('CURRENT_SCOPED_WORK_REQUIRED');
  const key=createPublicKey(policy.sourcePublicKeyPem);
  if(key.asymmetricKeyType!=='ed25519'||hash(key.export({type:'spki',format:'der'}))!==policy.sourcePin)return hold('SOURCE_PIN_REQUIRED');
  const start=now(),challenge=randomBytes(32).toString('hex');let timer;
  if(!msNotice(start)||start>=ctx.expiresAtMs)return hold('CONTEXT_EXPIRED');
  const packet=await Promise.race([Promise.resolve().then(()=>readNotice({...scope,...request,grant,challenge,contextVersion:ctx.contextVersion,contextDigest:ctx.evidenceDigest})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now(),p=packet?.payload;
  if(!msNotice(end)||end<start||end-start>5000||end>=ctx.expiresAtMs||!exactNotice(packet,['payload','signature'])||!exactNotice(p,FIELDS)||typeof packet.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(packet.signature))return hold('FRESH_SIGNED_SOURCE_REQUIRED');
  const sig=Buffer.from(packet.signature,'base64url');
  if(sig.length!==64||sig.toString('base64url')!==packet.signature||!verify(null,Buffer.from(canonicalize(p)),key,sig))return hold('SOURCE_SIGNATURE_DENIED');
  if(p.schema!==config.schema||!SCOPE.every(k=>p[k]===scope[k])||!REQ.every(k=>p[k]===request[k])||p.sourceRevision!==ctx.sourceRevision||p.contextVersion!==ctx.contextVersion||p.contextDigest!==ctx.evidenceDigest||p.challenge!==challenge||p.customerDataIncluded!==false||p.authorityTransfer!==false||!msNotice(p.currentNoticeVersion)||p.currentNoticeVersion<p.noticeVersion||!hexNotice(p.currentContentDigest)||!['ACTIVE','CANCELLED','WITHDRAWN','FILLED'].includes(p.noticeState)||!['SERVICE_ALLOWED','OPTED_OUT','UNKNOWN'].includes(p.consent)||!['AVAILABLE','OUTAGE','UNKNOWN'].includes(p.transport)||!msNotice(p.issuedAtMs)||p.issuedAtMs<start||p.issuedAtMs>end||!msNotice(p.expiresAtMs)||p.expiresAtMs<=end||p.expiresAtMs-p.issuedAtMs>30000||!config.validate(p.detail,end))return hold('SOURCE_NOTICE_SCOPE_DENIED');
  const result={...boundary,kind:p.detail.kind,noticeVersion:p.noticeVersion,currentNoticeVersion:p.currentNoticeVersion,sourceEvidenceDigest:hash(canonicalize(packet)),sourceRevision:p.sourceRevision,expiresAtMs:Math.min(ctx.expiresAtMs,p.expiresAtMs)};
  if(p.noticeState!=='ACTIVE'||p.currentNoticeVersion>p.noticeVersion)return {...result,state:'OBSOLETE_NOTICE_REVIEW'};
  if(p.currentContentDigest!==p.contentDigest)return hold('IMMUTABLE_NOTICE_CONTENT_CONFLICT');
  if(p.consent!=='SERVICE_ALLOWED')return {...result,state:'CONSENT_HOLD'};
  if(p.transport!=='AVAILABLE')return {...result,state:'TRANSPORT_HOLD_RECHECK_CURRENT_SOURCE'};
  return {...result,state:config.classify(p.detail,end)};
 }catch{return hold('PRIVATE_SOURCE_NOTICE_UNAVAILABLE')}
}
