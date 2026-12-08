/** QL543 private, bounded source-grounded reply drafting. Never dispatches. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql540ReadCustomerContext} from './ql540-customer-context.mjs';
const H=/^[a-f0-9]{64}$/;
const SCOPE=['sourceApp','tenantDigest','contactRef','operatorDigest'];
const AUTH=['schema',...SCOPE,'threadRef','workRef','workVersion','contextDigest','contextVersion','sourceRevision','challenge','disclosure','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const APPROVAL=['schema',...SCOPE,'draftDigest','challenge','decision','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const exact=(o,ks)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const hex=x=>typeof x==='string'&&H.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>hash(canonicalize(x));
const privacy=x=>x.customerDataIncluded===false&&x.authorityTransfer===false;
const fresh=(p,start,end)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs>=start&&p.issuedAtMs<=end&&p.expiresAtMs>end&&p.expiresAtMs-p.issuedAtMs<=30000;
const boundary={canSend:false,customerWrites:false,persisted:false,fieldCertified:false,dispatchAuthorized:false};
const hold=reason=>({...boundary,state:'HOLD',reason,draft:null});
function pin(pem,expected){
 const k=createPublicKey(pem);
 if(k.asymmetricKeyType!=='ed25519'||!hex(expected)||hash(k.export({type:'spki',format:'der'}))!==expected)throw Error('PIN');
 return k;
}
function signed(packet,k,fields){
 if(!exact(packet,['payload','signature'])||!exact(packet.payload,fields)||typeof packet.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(packet.signature))return false;
 const s=Buffer.from(packet.signature,'base64url');
 return s.length===64&&s.toString('base64url')===packet.signature&&verify(null,Buffer.from(canonicalize(packet.payload)),k,s);
}
async function bounded(fn,input){
 let timer;
 return await Promise.race([Promise.resolve().then(()=>fn(input)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
}
const labels={BOOKING:'booking',STAY:'stay',SERVICE_REQUEST:'service request',QUOTE:'quote',WORK_ORDER:'work order',ORDER:'order',CUSTOM_ORDER:'custom order',REPAIR:'repair',DETAIL_JOB:'detailing service'};
const statuses={REQUESTED:'requested',PENDING:'pending review',CONFIRMED:'confirmed',IN_PROGRESS:'in progress',COMPLETED:'completed',CANCELLED:'cancelled'};
const openers={STANDARD:'Thank you for contacting us.',WARM:'Thank you for getting in touch with us.',BRIEF:'Thank you for your inquiry.'};
const closers={STANDARD:'Please contact us if you have any questions.',WARM:'Please let us know if you need further assistance.',BRIEF:'Please let us know if you have questions.'};
/** Model adapter gets only two finite enum facts, never customer identifiers,
 * message content, raw business records, access grants or source evidence.
 * Model may select tone only. Server renders fixed, factual language.
 * Separate source disclosure approval binds exact thread and work version.
 * Optional reviewer adapter must use an independently pinned human-review
 * service; even its valid signed review never authorizes a send.
 */
export async function ql543DraftReply({scope,policy,grant,readCurrent,authorizeDisclosure,request,selectTone,reviewPolicy,reviewDraft,now=()=>Date.now()}={}){
 try{
  if(!exact(request,['threadRef','workRef','workVersion'])||!hex(request.threadRef)||!hex(request.workRef)||!ms(request.workVersion)||typeof authorizeDisclosure!=='function'||typeof selectTone!=='function')return hold('EXACT_SELECTED_RECORD_REQUIRED');
  const ctx=await ql540ReadCustomerContext({scope,policy,grant,readCurrent,now});
  if(ctx.state!=='SOURCE_CONTEXT_READ_ONLY'||ctx.role!=='operator')return hold('CURRENT_OPERATOR_CONTEXT_REQUIRED');
  const thread=ctx.conversations.find(t=>t.threadRef===request.threadRef);
  const work=ctx.work.find(w=>w.workRef===request.workRef&&w.version===request.workVersion);
  if(!thread||!work||!Object.hasOwn(statuses,work.status)||!Object.hasOwn(labels,work.kind))return hold('CURRENT_KNOWN_RECORD_REQUIRED');
  const source=pin(policy.sourcePublicKeyPem,policy.sourcePin);
  const start=now(),challenge=randomBytes(32).toString('hex');
  if(!ms(start)||start>=ctx.expiresAtMs)return hold('CONTEXT_EXPIRED');
  const auth=await bounded(authorizeDisclosure,{...scope,...request,grant,challenge,contextDigest:ctx.evidenceDigest,contextVersion:ctx.contextVersion});
  let end=now();
  if(!ms(end)||end<start||end-start>5000||end>=ctx.expiresAtMs||!signed(auth,source,AUTH))return hold('SIGNED_SOURCE_DISCLOSURE_REQUIRED');
  const p=auth.payload;
  if(p.schema!=='rosevear.comms.ql543.disclosure.v1'||!SCOPE.every(k=>p[k]===scope[k])||!Object.keys(request).every(k=>p[k]===request[k])||p.contextDigest!==ctx.evidenceDigest||p.contextVersion!==ctx.contextVersion||p.sourceRevision!==ctx.sourceRevision||p.challenge!==challenge||p.disclosure!=='STATUS_ONLY_REPLY_DRAFT'||!privacy(p)||!fresh(p,start,end))return hold('DISCLOSURE_SCOPE_DENIED');
  const expiry=Math.min(ctx.expiresAtMs,p.expiresAtMs);
  const modelStart=now();
  if(modelStart>=expiry)return hold('DISCLOSURE_EXPIRED');
  const selection=await bounded(selectTone,{task:'SELECT_REPLY_TONE',workKind:work.kind,status:work.status,allowedTones:['STANDARD','WARM','BRIEF']});
  end=now();
  if(!ms(end)||end<modelStart||end-modelStart>5000||end>=expiry||!exact(selection,['tone'])||typeof selection.tone!=='string'||!Object.hasOwn(openers,selection.tone))return hold('MODEL_SELECTION_DENIED_OR_EXPIRED');
  const tone=selection.tone;
  const draft={schema:'rosevear.comms.ql543.reply-draft.v1',...scope,...request,channel:thread.channel,text:openers[tone]+' Our current record shows that your '+labels[work.kind]+' is '+statuses[work.status]+'. '+closers[tone],citations:[{sourceApp:scope.sourceApp,sourceRevision:ctx.sourceRevision,contextVersion:ctx.contextVersion,recordRef:work.workRef,recordVersion:work.version,contextDigest:ctx.evidenceDigest,disclosureDigest:digest(auth)}],expiresAtMs:expiry};
  const draftDigest=digest(draft);
  const result={...boundary,state:'DRAFT_REVIEW_REQUIRED',draft,draftDigest,humanApprovalVerified:false,modelAdapterUsed:true};
  if(reviewDraft===undefined&&reviewPolicy===undefined)return result;
  if(typeof reviewDraft!=='function'||!reviewPolicy||reviewPolicy.sourceApp!==scope.sourceApp||reviewPolicy.tenantDigest!==scope.tenantDigest||reviewPolicy.operatorDigest!==scope.operatorDigest||[policy.sourcePin,policy.accessPin].includes(reviewPolicy.pin))return hold('INDEPENDENT_REVIEW_AUTHORITY_REQUIRED');
  const reviewer=pin(reviewPolicy.publicKeyPem,reviewPolicy.pin),reviewStart=now(),reviewChallenge=randomBytes(32).toString('hex');
  if(reviewStart>=expiry)return hold('DRAFT_EXPIRED');
  // Clone prevents a reviewer adapter from changing the exact hashed draft.
  const decision=await bounded(reviewDraft,{draft:structuredClone(draft),draftDigest,challenge:reviewChallenge});
  end=now();
  if(!ms(end)||end<reviewStart||end-reviewStart>5000||end>=expiry||!signed(decision,reviewer,APPROVAL))return hold('CURRENT_SIGNED_REVIEW_REQUIRED');
  const a=decision.payload;
  if(a.schema!=='rosevear.comms.ql543.human-review.v1'||!SCOPE.every(k=>a[k]===scope[k])||a.draftDigest!==draftDigest||a.challenge!==reviewChallenge||!privacy(a)||!fresh(a,reviewStart,end)||!['APPROVE_DRAFT','REJECT_DRAFT'].includes(a.decision))return hold('REVIEW_SCOPE_DENIED');
  return {...result,state:a.decision==='APPROVE_DRAFT'?'HUMAN_REVIEWED_DRAFT_ONLY':'DRAFT_REJECTED',humanApprovalVerified:a.decision==='APPROVE_DRAFT',reviewEvidenceDigest:digest(decision),expiresAtMs:Math.min(expiry,a.expiresAtMs)};
 }catch{return hold('PRIVATE_DRAFTING_UNAVAILABLE')}
}
