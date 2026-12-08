/** QL544: private read-only correlation of explicit customer decisions to immutable source offers. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql540ReadCustomerContext} from './ql540-customer-context.mjs';
const SCOPE=['sourceApp','tenantDigest','contactRef','operatorDigest'];
const REQ=['threadRef','workRef','workVersion','offerRef','offerVersion'];
const COMMON=['sourceApp','tenantDigest','contactRef',...REQ,'offerDigest'];
const SNAP=['schema',...SCOPE,...REQ,'offerDigest','offerKind','offerState','offerIssuedAtMs','offerExpiresAtMs','contextDigest','contextVersion','sourceRevision','challenge','decisionPacket','sourceDisposition','committedDecisionDigest','committedReceiptRef','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const DEC=['schema',...COMMON,'decisionRef','decision','authentication','decidedAtMs','customerDataIncluded','authorityTransfer'];
const H=/^[a-f0-9]{64}$/;
const hex=x=>typeof x==='string'&&H.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const exact=(x,ks)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const hash=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>hash(canonicalize(x));
const privacy=x=>x.customerDataIncluded===false&&x.authorityTransfer===false;
const flags={canSend:false,customerWrites:false,financialWrites:false,dispatchAuthorized:false,fieldCertified:false,customerIdentityIndependentlyVerified:false,durableReplayVerified:false};
const hold=reason=>({...flags,state:'HOLD',reason,sourceDecisionClaim:null});
const allowed={icamp:['STAY_CHANGE','ADD_ON','SERVICE_CHANGE'],yw:['QUOTE','SERVICE_CHANGE','ADD_ON'],rosiedazzlers:['QUOTE','PACKAGE_CHANGE','ADD_ON'],devilndove:['QUOTE','DESIGN_PROOF','ORDER_CHANGE']};
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){
 if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;
 const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s);
}
/** Trust policies and adapters are provisioned privately, never from operator UI.
 * Decision signer attests an authenticated customer action, not a provider delivery.
 * The source must resolve the exact thread/work/offer association and current
 * disposition; a signed source claim alone is not a live transaction witness.
 */
export async function ql544ReviewDecision({scope,policy,grant,readCurrent,request,decisionPolicy,readDecision,now=()=>Date.now()}={}){
 try{
  if(!exact(request,REQ)||!['threadRef','workRef','offerRef'].every(k=>hex(request[k]))||!ms(request.workVersion)||!ms(request.offerVersion)||typeof readDecision!=='function')return hold('EXACT_OFFER_VERSION_REQUIRED');
  const ctx=await ql540ReadCustomerContext({scope,policy,grant,readCurrent,now});
  if(ctx.state!=='SOURCE_CONTEXT_READ_ONLY'||!ctx.conversations.some(t=>t.threadRef===request.threadRef)||!ctx.work.some(w=>w.workRef===request.workRef&&w.version===request.workVersion))return hold('CURRENT_SCOPED_CONTEXT_REQUIRED');
  if(!decisionPolicy||decisionPolicy.sourceApp!==scope.sourceApp||decisionPolicy.tenantDigest!==scope.tenantDigest||[policy.sourcePin,policy.accessPin].includes(decisionPolicy.pin))return hold('INDEPENDENT_DECISION_SIGNER_REQUIRED');
  const source=pin(policy.sourcePublicKeyPem,policy.sourcePin),decisionKey=pin(decisionPolicy.publicKeyPem,decisionPolicy.pin);
  const start=now(),challenge=randomBytes(32).toString('hex');let timer;
  if(!ms(start)||start>=ctx.expiresAtMs)return hold('CONTEXT_EXPIRED');
  const packet=await Promise.race([Promise.resolve().then(()=>readDecision({...scope,...request,grant,challenge,contextDigest:ctx.evidenceDigest,contextVersion:ctx.contextVersion})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now();
  if(!ms(end)||end<start||end-start>5000||end>=ctx.expiresAtMs||!signed(packet,source,SNAP))return hold('FRESH_SOURCE_DECISION_REQUIRED');
  const p=packet.payload;
  if(p.schema!=='rosevear.comms.ql544.source-decision.v1'||!SCOPE.every(k=>p[k]===scope[k])||!REQ.every(k=>p[k]===request[k])||p.challenge!==challenge||p.contextDigest!==ctx.evidenceDigest||p.contextVersion!==ctx.contextVersion||p.sourceRevision!==ctx.sourceRevision||!privacy(p)||!hex(p.offerDigest)||!allowed[scope.sourceApp].includes(p.offerKind)||!['OPEN','ACCEPTED','DECLINED','SUPERSEDED','CANCELLED','EXPIRED'].includes(p.offerState)||!ms(p.offerIssuedAtMs)||!ms(p.offerExpiresAtMs)||p.offerIssuedAtMs>p.issuedAtMs||p.offerExpiresAtMs<=p.offerIssuedAtMs||!ms(p.issuedAtMs)||!ms(p.expiresAtMs)||p.issuedAtMs<start||p.issuedAtMs>end||p.expiresAtMs<=end||p.expiresAtMs-p.issuedAtMs>30000||!['NONE','PENDING_REVIEW','COMMITTED_APPROVAL','COMMITTED_DECLINE'].includes(p.sourceDisposition))return hold('SOURCE_OFFER_SCOPE_DENIED');
  const result={...flags,offerRef:p.offerRef,offerVersion:p.offerVersion,offerKind:p.offerKind,offerState:p.offerState,sourceRevision:p.sourceRevision,sourceEvidenceDigest:digest(packet),expiresAtMs:Math.min(ctx.expiresAtMs,p.expiresAtMs),sourceDecisionClaim:null};
  if(p.decisionPacket===null){
   if(p.sourceDisposition!=='NONE'||p.committedDecisionDigest!==null||p.committedReceiptRef!==null||['ACCEPTED','DECLINED'].includes(p.offerState))return hold('DECISION_EVIDENCE_MISSING');
   return {...result,state:'NO_EXPLICIT_DECISION'};
  }
  if(!signed(p.decisionPacket,decisionKey,DEC))return hold('EXPLICIT_CUSTOMER_ACTION_REQUIRED');
  const d=p.decisionPacket.payload;
  if(d.schema!=='rosevear.comms.ql544.customer-action.v1'||!COMMON.every(k=>d[k]===p[k])||!privacy(d)||!hex(d.decisionRef)||!['APPROVE','DECLINE','REQUEST_CHANGE'].includes(d.decision)||d.authentication!=='AUTHENTICATED_CUSTOMER_ACTION'||!ms(d.decidedAtMs)||d.decidedAtMs<p.offerIssuedAtMs||d.decidedAtMs>=p.offerExpiresAtMs||d.decidedAtMs>p.issuedAtMs)return hold('CUSTOMER_DECISION_SCOPE_DENIED');
  const decisionDigest=digest(p.decisionPacket);
  const hasCommit=p.sourceDisposition==='COMMITTED_APPROVAL'||p.sourceDisposition==='COMMITTED_DECLINE';
  if(hasCommit){
   if(p.committedDecisionDigest!==decisionDigest||!hex(p.committedReceiptRef)||!(p.sourceDisposition==='COMMITTED_APPROVAL'&&d.decision==='APPROVE'&&p.offerState==='ACCEPTED'||p.sourceDisposition==='COMMITTED_DECLINE'&&d.decision==='DECLINE'&&p.offerState==='DECLINED'))return hold('COMMITTED_SOURCE_DECISION_CONFLICT');
   return {...result,state:'SOURCE_COMMITTED_DECISION_CLAIM',sourceDecisionClaim:d.decision,decisionDigest,receiptRef:p.committedReceiptRef};
  }
  if(p.committedDecisionDigest!==null||p.committedReceiptRef!==null||['ACCEPTED','DECLINED'].includes(p.offerState))return hold('UNEXPECTED_COMMIT_CLAIM');
  if(p.offerState!=='OPEN'||p.offerExpiresAtMs<=end)return {...result,state:'OBSOLETE_DECISION_REVIEW',decisionDigest};
  return {...result,state:'CUSTOMER_DECISION_PENDING_SOURCE_REVIEW',sourceDecisionClaim:d.decision,decisionDigest};
 }catch{return hold('PRIVATE_DECISION_READBACK_UNAVAILABLE')}
}
