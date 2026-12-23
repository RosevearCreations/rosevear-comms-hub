/** QL549 — private read-only financial communication review.
 * No amounts, bank/card details, collection, refund, ledger write or send.
 * Owning source must attest actual financial state and notice custody.
 */
import {reviewSourceNotice,exactNotice,msNotice,hexNotice} from './ql546-source-notice-review.mjs';
const work={icamp:['BOOKING','STAY','SERVICE_REQUEST'],yw:['QUOTE','WORK_ORDER','SERVICE_REQUEST'],rosiedazzlers:['BOOKING','DETAIL_JOB','QUOTE'],devilndove:['ORDER','CUSTOM_ORDER','REPAIR']};
const fields=['kind','financialRef','noticeFinancialVersion','currentFinancialVersion','financialState','disputeState','lineScope','sourceApproved','eventRef','eventState','noticeCustody'];
const valid=d=>exactNotice(d,fields)&&
 ['INVOICE_REMINDER','DEPOSIT_REMINDER','PAYMENT_NOTICE','REFUND_NOTICE','DISPUTE_UPDATE'].includes(d.kind)&&
 hexNotice(d.financialRef)&&msNotice(d.noticeFinancialVersion)&&msNotice(d.currentFinancialVersion)&&d.currentFinancialVersion>=d.noticeFinancialVersion&&
 ['DUE','PARTIALLY_PAID','PAID','REFUND_PENDING','REFUNDED','VOID','UNKNOWN'].includes(d.financialState)&&
 ['UNDISPUTED','DISPUTED','UNKNOWN'].includes(d.disputeState)&&
 ['APPROVED_UNDISPUTED_ONLY','ALL_LINES_UNDISPUTED','INCLUDES_DISPUTED','UNKNOWN'].includes(d.lineScope)&&
 typeof d.sourceApproved==='boolean'&&(d.eventRef===null||hexNotice(d.eventRef))&&
 ['NONE','PENDING','SOURCE_COMMITTED','UNKNOWN'].includes(d.eventState)&&
 ['NOT_RECORDED','ALREADY_NOTIFIED','IN_FLIGHT','CONFLICT','UNKNOWN'].includes(d.noticeCustody);
function classify(d){
 if(d.currentFinancialVersion>d.noticeFinancialVersion||d.financialState==='VOID')return 'OBSOLETE_FINANCIAL_NOTICE_REVIEW';
 if(d.noticeCustody==='ALREADY_NOTIFIED')return 'DUPLICATE_NOTICE_SUPPRESSED_REVIEW';
 if(d.noticeCustody!=='NOT_RECORDED')return 'NOTICE_CUSTODY_RECONCILIATION_REQUIRED';
 if(!d.sourceApproved||d.financialState==='UNKNOWN'||d.disputeState==='UNKNOWN'||d.lineScope==='UNKNOWN')return 'FINANCIAL_SOURCE_REVIEW_REQUIRED';
 if(d.kind==='DISPUTE_UPDATE')return 'DISPUTE_STATUS_REVIEW_ONLY';
 if(d.disputeState==='DISPUTED'||d.lineScope==='INCLUDES_DISPUTED')return 'DISPUTED_FINANCIAL_NOTICE_HOLD';
 if(d.kind==='INVOICE_REMINDER'||d.kind==='DEPOSIT_REMINDER'){
  if(!['DUE','PARTIALLY_PAID'].includes(d.financialState))return 'NO_CURRENT_BALANCE_REMINDER_REVIEW';
  if(!['APPROVED_UNDISPUTED_ONLY','ALL_LINES_UNDISPUTED'].includes(d.lineScope))return 'DISPUTED_FINANCIAL_NOTICE_HOLD';
  return 'UNDISPUTED_REMINDER_REVIEW_ONLY';
 }
 if(!d.eventRef||d.eventState!=='SOURCE_COMMITTED')return 'COMMITTED_FINANCIAL_EVENT_REQUIRED';
 if(d.kind==='PAYMENT_NOTICE'&&!['PAID','PARTIALLY_PAID'].includes(d.financialState)||d.kind==='REFUND_NOTICE'&&d.financialState!=='REFUNDED')return 'FINANCIAL_EVENT_STATUS_CONFLICT';
 return 'SOURCE_FINANCIAL_EVENT_NOTICE_REVIEW_ONLY';
}
export async function ql549ReviewFinancialNotice(args){
 const app=args?.scope?.sourceApp;
 if(typeof app!=='string'||!Object.hasOwn(work,app))return {state:'HOLD',reason:'EXACT_FINANCIAL_SOURCE_REQUIRED',canSend:false,customerWrites:false,financialWrites:false,fieldCertified:false,dispatchAuthorized:false,durableDedupVerified:false};
 const result=await reviewSourceNotice(args,{app,schema:'rosevear.comms.ql549.financial-notice.v1',workKinds:work[app],validate:valid,classify});
 return {...result,durableDedupVerified:false,independentPaymentVerification:false};
}

// QL577. Keep individual billing lines inside the source boundary. The signed
// projection lists opaque line references only, with explicit inclusion and
// approval. Never silently edit a previously approved notice.
function lineProjection(d){
 if(!d||!Array.isArray(d.lines)||!d.lines.length||d.lines.length>250)return false;
 const {lines,approvalDigest,approvedContentDigest,approvedVersion,...base}=d;
 if(!valid(base)||!hexNotice(approvalDigest)||!hexNotice(approvedContentDigest)||
    approvedVersion!==d.noticeFinancialVersion||new Set(lines.map(x=>x.lineRef)).size!==lines.length)return false;
 return lines.every(x=>exactNotice(x,['lineRef','version','dispute','included'])&&hexNotice(x.lineRef)&&
   x.version===approvedVersion&&typeof x.included==='boolean'&&['CLEAR','DISPUTED','UNKNOWN'].includes(x.dispute));
}
export async function ql577ReviewLines(input={}){
 const denied={canSend:false,financialWrites:false,customerWrites:false,fieldCertified:false,state:'HOLD'};
 try{
  const {scope,policy,grant,request}=structuredClone({scope:input.scope,policy:input.policy,
    grant:input.grant,request:input.request});
  const app=scope.sourceApp;
  if(!Object.hasOwn(work,app))return denied;
  const {readCurrent,readNotice,now=Date.now}=input;
  const safe=fn=>async x=>structuredClone(await fn(structuredClone(x)));
  let summary;
  const result=await reviewSourceNotice({scope,policy,grant,request,now,
   readCurrent:safe(readCurrent),readNotice:safe(readNotice)},{
   app,workKinds:work[app],schema:'rosevear.comms.ql577.financial-lines.v1',validate:lineProjection,
   classify(d){
    if(d.approvedContentDigest!==request.contentDigest||!d.sourceApproved||
       d.currentFinancialVersion!==d.approvedVersion)return 'APPROVAL_STALE';
    const included=d.lines.filter(x=>x.included);
    const disputed=d.lines.filter(x=>x.dispute==='DISPUTED');
    if(d.lines.some(x=>x.dispute==='UNKNOWN')||d.disputeState!==(disputed.length?'DISPUTED':'UNDISPUTED')||
       d.lineScope!==(disputed.length?'APPROVED_UNDISPUTED_ONLY':'ALL_LINES_UNDISPUTED')||
       included.some(x=>x.dispute!=='CLEAR')||(!disputed.length&&included.length!==d.lines.length))
      return 'DISPUTED_FINANCIAL_NOTICE_HOLD';
    if(d.kind==='DISPUTE_UPDATE'){
     if(included.length||!disputed.length||d.noticeCustody!=='NOT_RECORDED'||d.financialState==='VOID'||
        d.financialState==='UNKNOWN')return 'DISPUTED_FINANCIAL_NOTICE_HOLD';
    }else if(!included.length||!['INVOICE_REMINDER','DEPOSIT_REMINDER'].includes(d.kind)||
      !['DUE','PARTIALLY_PAID'].includes(d.financialState)||d.noticeCustody!=='NOT_RECORDED'||
      d.eventState!=='NONE'||d.eventRef!==null)return 'REMINDER_SUPPRESSED';
    summary={included:included.length,disputedExcluded:disputed.length,approvalDigest:d.approvalDigest,
     financialVersion:d.approvedVersion};
    return 'APPROVED_LINE_SCOPE_REVIEW_ONLY';
   }
  });
  return {...denied,...result,...summary};
 }catch{return denied}
}
