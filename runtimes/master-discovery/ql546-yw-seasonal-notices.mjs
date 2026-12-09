/** QL546 — seasonal dispatch communication: no field clearance, pricing or schedule authority. */
import {reviewSourceNotice,exactNotice,msNotice} from './ql546-source-notice-review.mjs';
const keys=['kind','dispatchState','weatherState','weatherObservedAtMs','zoneState','noticeZoneVersion','currentZoneVersion','offlineState'];
const valid=(d,now)=>exactNotice(d,keys)&&['WEATHER_DELAY','SNOW_ROUTE_STATUS','NO_WORK_ZONE_CHANGE','SERVICE_STATUS','OFFLINE_RECONNECT'].includes(d.kind)&&['PLANNED','DELAYED','IN_PROGRESS','COMPLETE','CANCELLED','UNKNOWN'].includes(d.dispatchState)&&['CURRENT_OBSERVATION','DELAY_REQUIRED','UNKNOWN'].includes(d.weatherState)&&(d.weatherObservedAtMs===null||msNotice(d.weatherObservedAtMs)&&d.weatherObservedAtMs<=now)&&['CLEAR','RESTRICTED','UNKNOWN'].includes(d.zoneState)&&msNotice(d.noticeZoneVersion)&&msNotice(d.currentZoneVersion)&&d.currentZoneVersion>=d.noticeZoneVersion&&['ONLINE','PENDING_RECONCILIATION','RECONCILED','UNKNOWN'].includes(d.offlineState);
function classify(d,now){
 if(d.dispatchState==='CANCELLED'||d.currentZoneVersion>d.noticeZoneVersion)return 'OBSOLETE_DISPATCH_REVIEW';
 if(d.offlineState==='PENDING_RECONCILIATION'||d.offlineState==='UNKNOWN')return 'OFFLINE_RECONCILIATION_REQUIRED';
 if(d.dispatchState==='UNKNOWN'||d.zoneState==='UNKNOWN')return 'SOURCE_STATUS_UNKNOWN_REVIEW';
 if(d.weatherState==='UNKNOWN'||d.weatherObservedAtMs===null||now-d.weatherObservedAtMs>6*60*60*1000)return 'WEATHER_EVIDENCE_REVIEW_REQUIRED';
 if(d.zoneState==='RESTRICTED')return 'NO_WORK_ZONE_NOTICE_REVIEW_ONLY';
 if(d.weatherState==='DELAY_REQUIRED'||d.dispatchState==='DELAYED')return 'DELAY_NOTICE_REVIEW_ONLY';
 return 'CURRENT_SEASONAL_NOTICE_REVIEW_ONLY';
}
export const ql546ReviewSeasonalNotice=args=>reviewSourceNotice(args,{app:'yw',schema:'rosevear.comms.ql546.seasonal-notice.v1',workKinds:['WORK_ORDER','SERVICE_REQUEST'],validate:valid,classify});
