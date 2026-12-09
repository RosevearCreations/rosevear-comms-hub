/** QL548 — private, source-owned custom order and workshop progress review.
 * AI Hub observations never establish manufacturing, fulfillment or customer approval.
 * No raw proof, token, tracking number, device data, customer message or write.
 */
import {reviewSourceNotice,exactNotice,msNotice} from './ql546-source-notice-review.mjs';
const fields=['kind','orderState','noticeProofVersion','currentProofVersion','proofState','internalApproval','progressStage','progressEvidence','customerVisibleApproved','noticeProgressVersion','currentProgressVersion','fulfillmentEvidence','repairState'];
const stages=['REQUEST_RECEIVED','DESIGN_REVIEW','QUOTE_IN_REVIEW','PRODUCTION_PLANNING','PRODUCTION_IN_PROGRESS','QUALITY_REVIEW','FULFILLMENT_PREPARATION','COMPLETION_REVIEW','UNKNOWN'];
const valid=d=>exactNotice(d,fields)&&
 ['DESIGN_PROOF','CUSTOMER_PROGRESS','SHIPPING_UPDATE','PICKUP_UPDATE','REPAIR_FOLLOW_UP'].includes(d.kind)&&
 ['OPEN','IN_PROGRESS','COMPLETE','CANCELLED','UNKNOWN'].includes(d.orderState)&&
 msNotice(d.noticeProofVersion)&&msNotice(d.currentProofVersion)&&d.currentProofVersion>=d.noticeProofVersion&&
 ['NOT_REQUIRED','PENDING','APPROVED','CHANGES_REQUESTED','SUPERSEDED','UNKNOWN'].includes(d.proofState)&&
 ['NOT_REQUIRED','PENDING','APPROVED','REJECTED','UNKNOWN'].includes(d.internalApproval)&&
 stages.includes(d.progressStage)&&
 ['NONE','EQUIPMENT_OBSERVATION_ONLY','SOURCE_APPROVED_WORKSHOP_RECORD'].includes(d.progressEvidence)&&
 typeof d.customerVisibleApproved==='boolean'&&msNotice(d.noticeProgressVersion)&&msNotice(d.currentProgressVersion)&&d.currentProgressVersion>=d.noticeProgressVersion&&
 ['NONE','PACKING_REVIEW','SOURCE_RECORDED_SHIPPING_RECEIPT','SOURCE_RECORDED_PICKUP_RECEIPT','DAMAGE_HOLD','RETURN_HOLD','UNKNOWN'].includes(d.fulfillmentEvidence)&&
 ['NONE','REQUESTED','IN_PROGRESS','SOURCE_CONFIRMED_COMPLETE','UNKNOWN'].includes(d.repairState);
function classify(d){
 if(d.orderState==='CANCELLED'||d.currentProofVersion>d.noticeProofVersion||d.currentProgressVersion>d.noticeProgressVersion||d.proofState==='SUPERSEDED')return 'OBSOLETE_WORKSHOP_NOTICE_REVIEW';
 if(d.orderState==='UNKNOWN'||!d.customerVisibleApproved)return 'SOURCE_CUSTOMER_DISCLOSURE_REVIEW_REQUIRED';
 if(d.kind==='DESIGN_PROOF'){
  if(d.proofState==='PENDING'||d.proofState==='CHANGES_REQUESTED')return 'DESIGN_PROOF_RESPONSE_REVIEW_ONLY';
  if(d.proofState==='APPROVED'&&['APPROVED','NOT_REQUIRED'].includes(d.internalApproval))return 'PROOF_APPROVAL_REVIEW_ONLY';
  return 'PROOF_STATUS_REVIEW_REQUIRED';
 }
 if(d.kind==='REPAIR_FOLLOW_UP'){
  if(d.repairState==='SOURCE_CONFIRMED_COMPLETE'&&d.progressEvidence!=='SOURCE_APPROVED_WORKSHOP_RECORD')return 'WORKSHOP_SOURCE_EVIDENCE_REQUIRED';
  return ['REQUESTED','IN_PROGRESS','SOURCE_CONFIRMED_COMPLETE'].includes(d.repairState)?'REPAIR_FOLLOW_UP_REVIEW_ONLY':'REPAIR_STATE_RECHECK';
 }
 if(['DAMAGE_HOLD','RETURN_HOLD'].includes(d.fulfillmentEvidence))return 'FULFILLMENT_EXCEPTION_REVIEW';
 if(d.kind==='SHIPPING_UPDATE'||d.kind==='PICKUP_UPDATE'){
  if(d.progressEvidence!=='SOURCE_APPROVED_WORKSHOP_RECORD'||!['APPROVED','NOT_REQUIRED'].includes(d.proofState)||!['APPROVED','NOT_REQUIRED'].includes(d.internalApproval))return 'WORKSHOP_SOURCE_EVIDENCE_REQUIRED';
  const needed=d.kind==='SHIPPING_UPDATE'?'SOURCE_RECORDED_SHIPPING_RECEIPT':'SOURCE_RECORDED_PICKUP_RECEIPT';
  return d.fulfillmentEvidence===needed?'SOURCE_FULFILLMENT_RECEIPT_REVIEW_ONLY':'FULFILLMENT_EVIDENCE_REQUIRED';
 }
 if(d.progressStage==='UNKNOWN')return 'WORKSHOP_STAGE_RECHECK';
 if(d.progressStage==='COMPLETION_REVIEW'&&d.orderState!=='COMPLETE')return 'SOURCE_COMPLETION_RECHECK';
 if(['PRODUCTION_PLANNING','PRODUCTION_IN_PROGRESS','QUALITY_REVIEW','FULFILLMENT_PREPARATION','COMPLETION_REVIEW'].includes(d.progressStage)){
  if(!['APPROVED','NOT_REQUIRED'].includes(d.proofState)||!['APPROVED','NOT_REQUIRED'].includes(d.internalApproval))return 'PROOF_STATUS_REVIEW_REQUIRED';
  if(d.progressEvidence!=='SOURCE_APPROVED_WORKSHOP_RECORD')return 'WORKSHOP_SOURCE_EVIDENCE_REQUIRED';
 }
 return 'CURRENT_WORKSHOP_PROGRESS_REVIEW_ONLY';
}
export const ql548ReviewWorkshopNotice=args=>reviewSourceNotice(args,{app:'devilndove',schema:'rosevear.comms.ql548.workshop-notice.v1',workKinds:['ORDER','CUSTOM_ORDER','REPAIR'],validate:valid,classify});
