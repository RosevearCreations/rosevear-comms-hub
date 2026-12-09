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
