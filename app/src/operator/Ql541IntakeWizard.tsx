import {useId,useState} from 'react';
import type {Ql503ReadResult} from './ql503DeliveryRead';
import {ql541Lanes,ql541Options,ql541Plan,ql541RecordKey} from './ql541IntakePlan';
import './ql530-support-desk.css';
export default function Ql541IntakeWizard({data}:{data:Ql503ReadResult}){
 const id=useId(),[record,setRecord]=useState(''),[lane,setLane]=useState(''),[answers,setAnswers]=useState<Record<string,string>>({}),[review,setReview]=useState(false);
 const options=ql541Options(data),lanes=ql541Lanes[data.sourceApp]??[],selected=lanes.find(l=>l.id===lane),plan=ql541Plan(data,record,lane,answers);
 const reset=()=>{setRecord('');setLane('');setAnswers({});setReview(false)};
 if(data.accessRole!=='operator'||data.state!=='READY'||!options.length)return <section aria-label="Inquiry intake"><h5>Inquiry and appointment intake</h5><p role="status">An authenticated operator and current scoped conversation are required. No customer inquiry is created.</p></section>;
 return <section className="ql530-desk" aria-labelledby={id+'-title'} data-ql541-intake="manual-handoff-only">
 <h5 id={id+'-title'}>Inquiry and appointment intake wizard</h5>
 <p>Prepare a temporary, brand-specific review plan. Confirm contact, dates, prices and availability in the owning application.</p>
 <div className="ql530-controls"><label htmlFor={id+'-record'}>1 · Current conversation</label><select id={id+'-record'} value={record} onChange={e=>{setRecord(e.target.value);setLane('');setAnswers({});setReview(false)}}><option value="">Choose a conversation</option>{options.map(m=><option key={ql541RecordKey(m)} value={ql541RecordKey(m)}>{m.message_key} · v{m.message_version}</option>)}</select></div>
 <div className="ql530-controls"><label htmlFor={id+'-lane'}>2 · Inquiry type</label><select id={id+'-lane'} disabled={!options.some(m=>ql541RecordKey(m)===record)} value={lane} onChange={e=>{setLane(e.target.value);setAnswers({});setReview(false)}}><option value="">Choose an inquiry</option>{lanes.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select></div>
 {selected&&options.some(m=>ql541RecordKey(m)===record)&&<div><h6>3 · Clarify missing details</h6>{selected.questions.map(f=><div key={f.id} className="ql530-controls"><label htmlFor={id+f.id}>{f.label}</label><select id={id+f.id} value={answers[f.id]??''} onChange={e=>{const value=e.target.value;setAnswers(prev=>{const next={...prev};if(value)next[f.id]=value;else delete next[f.id];return next});setReview(false)}}><option value="">Not yet provided</option>{f.choices.map(c=><option key={c}>{c}</option>)}</select></div>)}
 <p role="status">{plan.missing.length?plan.missing.length+' missing: '+plan.missing.join(', '):plan.reason}</p></div>}
 <div className="ql530-controls"><button type="button" disabled={plan.state!=='MANUAL_HANDOFF_READY'} onClick={()=>setReview(true)}>Review owning-app handoff</button><button type="button" onClick={reset}>Clear intake</button></div>
 {review&&plan.state==='MANUAL_HANDOFF_READY'&&<section aria-label="Unsent handoff plan"><h6>4 · {plan.destination}</h6><ul>{plan.summary.map(s=><li key={s}>{s}</li>)}</ul><p role="status">Manual handoff only. Open the owning application using your existing authorized session; recheck all details before proceeding.</p></section>}
 <p>No free-text customer information, quote, slot hold, appointment, payment, message or server write. Follow-up preference is not consent.</p>
 </section>;
}
