/** QL547 — Rosie booking and detailing handover, private metadata only. */
import {reviewSourceNotice,exactNotice,msNotice,hexNotice} from './ql546-source-notice-review.mjs';
const fields=['kind','bookingState','water','power','driveway','noticeWindowVersion','currentWindowVersion','noticePriorityVersion','currentPriorityVersion','handoverState','noticeReportRef','currentReportRef','followUpState'];
const valid=d=>exactNotice(d,fields)&&['BOOKING_READINESS','TIME_WINDOW_CHANGE','PRIORITY_CHANGE','PRIVATE_HANDOVER','DEFERRED_FOLLOW_UP'].includes(d.kind)&&['PENDING','CONFIRMED','IN_PROGRESS','COMPLETE','CANCELLED','UNKNOWN'].includes(d.bookingState)&&['AVAILABLE','UNAVAILABLE','UNKNOWN'].includes(d.water)&&['AVAILABLE','UNAVAILABLE','UNKNOWN'].includes(d.power)&&['AVAILABLE','UNAVAILABLE','UNKNOWN'].includes(d.driveway)&&msNotice(d.noticeWindowVersion)&&msNotice(d.currentWindowVersion)&&d.currentWindowVersion>=d.noticeWindowVersion&&msNotice(d.noticePriorityVersion)&&msNotice(d.currentPriorityVersion)&&d.currentPriorityVersion>=d.noticePriorityVersion&&['NOT_PREPARED','CURRENT','WITHDRAWN','UNKNOWN'].includes(d.handoverState)&&(d.noticeReportRef===null||hexNotice(d.noticeReportRef))&&(d.currentReportRef===null||hexNotice(d.currentReportRef))&&['NONE','DEFERRED','REQUESTED','REVIEWED','UNKNOWN'].includes(d.followUpState);
function classify(d){
 if(d.bookingState==='CANCELLED'||d.currentWindowVersion>d.noticeWindowVersion||d.currentPriorityVersion>d.noticePriorityVersion)return 'OBSOLETE_BOOKING_NOTICE_REVIEW';
 if(d.bookingState==='UNKNOWN'||d.bookingState==='PENDING')return 'BOOKING_CONFIRMATION_REVIEW';
 if(d.kind==='PRIVATE_HANDOVER'){
  if(d.handoverState==='WITHDRAWN'||d.noticeReportRef!==d.currentReportRef)return 'OBSOLETE_HANDOVER_REVIEW';
  if(d.handoverState!=='CURRENT'||!d.currentReportRef||d.bookingState!=='COMPLETE')return 'PRIVATE_HANDOVER_NOT_READY';
  return 'PRIVATE_HANDOVER_SOURCE_LINK_REVIEW_ONLY';
 }
 if(d.kind==='DEFERRED_FOLLOW_UP')return ['DEFERRED','REQUESTED'].includes(d.followUpState)?'DEFERRED_FOLLOW_UP_REVIEW_ONLY':'FOLLOW_UP_STATE_RECHECK';
 if([d.water,d.power,d.driveway].some(x=>x!=='AVAILABLE'))return 'SITE_READINESS_REVIEW_REQUIRED';
 return 'CURRENT_BOOKING_NOTICE_REVIEW_ONLY';
}
export const ql547ReviewDetailingNotice=args=>reviewSourceNotice(args,{app:'rosiedazzlers',schema:'rosevear.comms.ql547.detailing-notice.v1',workKinds:['BOOKING','DETAIL_JOB'],validate:valid,classify});
