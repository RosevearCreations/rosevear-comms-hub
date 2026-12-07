/** QL541: authenticated operator intake planning, never a booking or dispatch authority. */
import type {Ql503ReadResult,Ql503DeliveryMessage} from './ql503DeliveryRead';
import {ql519BuildOldInstructionReviewQueue} from './ql519OldInstructionResolution';
export type Question={id:string;label:string;choices:readonly string[]};
type Lane={id:string;label:string;destination:string;questions:readonly Question[]};
const q=(id:string,label:string,...choices:string[]):Question=>({id,label,choices});
const timing=q('timing','Preferred timing','Flexible','Specific date to confirm in owning app','Urgent review');
const contact=q('contact','Follow-up preference to verify','Email','Phone','SMS','Owning app only');
export const ql541Lanes:Readonly<Record<string,readonly Lane[]>>={
 icamp:[
  {id:'stay',label:'New campsite or stay inquiry',destination:'iCamp · availability and reservation wizard',questions:[q('stay','Stay type','Tent','RV / motorhome','Other accommodation'),q('party','Party needs','Individual / couple','Family / group','Accessibility review'),timing,contact]},
  {id:'guest',label:'Existing stay or service inquiry',destination:'iCamp · guest service request',questions:[q('request','Request category','Site issue','Facility issue','Add-on / stay change'),timing,contact]}],
 yw:[
  {id:'quote',label:'Property service quotation',destination:'Yard Workers · service / estimate wizard',questions:[q('service','Service family','Lawn care','Snow removal','Tree care','Septic','Other'),q('property','Property type','Residential','Commercial','Other'),q('frequency','Frequency','One-time','Recurring','To discuss'),timing,contact]},
  {id:'visit',label:'Service visit or appointment',destination:'Yard Workers · existing customer service request',questions:[q('request','Request category','New visit','Reschedule','Existing work concern'),timing,contact]}],
 rosiedazzlers:[
  {id:'detail',label:'Detailing quote or appointment',destination:'Rosie Dazzlers · vehicle and package booking wizard',questions:[q('vehicle','Vehicle size','Small car','SUV / crossover','Oversize'),q('package','Service interest','Interior','Exterior','Complete','Coating assessment'),q('utilities','Driveway water and power','Reported available','Needs verification','Unavailable / discuss'),timing,contact]},
  {id:'followup',label:'Existing detailing appointment',destination:'Rosie Dazzlers · appointment support',questions:[q('request','Request category','Reschedule','Package change','Service concern'),timing,contact]}],
 devilndove:[
  {id:'order',label:'Custom order or commission',destination:'Devil n Dove · custom order / feasibility workflow',questions:[q('process','Process interest','Engraving','Resin','Casting','Other'),q('design','Design readiness','Concept','Artwork pending','Dimensions pending'),timing,contact]},
  {id:'existing',label:'Existing order or repair',destination:'Devil n Dove · order support',questions:[q('request','Request category','Progress inquiry','Design change','Repair assessment'),timing,contact]}]
};
export const ql541RecordKey=(m:Ql503DeliveryMessage)=>[m.thread_digest,m.message_key,m.message_version,m.source_packet_digest].join(':');
export function ql541Options(data:Ql503ReadResult){
 if(data.accessRole!=='operator'||ql519BuildOldInstructionReviewQueue(data).state!=='READY')return [];
 // Never select a superseded version as the source for a new intake plan.
 return data.messages.filter(m=>!data.messages.some(n=>n.thread_digest===m.thread_digest&&n.message_key===m.message_key&&n.message_version>m.message_version));
}
export function ql541Plan(data:Ql503ReadResult,recordKey:string,laneId:string,answers:Readonly<Record<string,string>>){
 const boundary={canSend:false as const,canBook:false as const,canQuote:false as const,serverWrites:false as const,availabilityVerified:false as const};
 const held=(reason:string)=>({...boundary,state:'HOLD' as const,reason,missing:[] as string[],summary:[] as string[],destination:null});
 const record=ql541Options(data).find(m=>ql541RecordKey(m)===recordKey);
 const lane=ql541Lanes[data.sourceApp]?.find(l=>l.id===laneId);
 if(!record||!lane||!answers||typeof answers!=='object'||Array.isArray(answers))return held('Select an authorized current conversation and inquiry type.');
 if(Object.keys(answers).some(k=>!lane.questions.some(f=>f.id===k&&f.choices.includes(answers[k]))))return held('Invalid or unexpected intake selection.');
 const missing=lane.questions.filter(f=>!Object.hasOwn(answers,f.id)).map(f=>f.label);
 if(missing.length)return {...held('More information required.'),state:'INCOMPLETE' as const,missing};
 return {...boundary,state:'MANUAL_HANDOFF_READY' as const,reason:'Open the owning application in its authorized session and verify current details there.',missing:[],destination:lane.destination,summary:lane.questions.map(f=>f.label+': '+answers[f.id]),sourceApp:data.sourceApp,tenantDigest:data.tenantDigest,recordKey};
}
