import {useId,useState} from 'react';
import type {Ql503ReadResult,Ql503DeliveryMessage} from './ql503DeliveryRead';
import {ql503DescribeMessage} from './ql503DeliveryRead';
import {ql519BuildOldInstructionReviewQueue} from './ql519OldInstructionResolution';
import './ql530-support-desk.css';
const idOf=(m:Ql503DeliveryMessage)=>[m.thread_digest,m.message_key,m.message_version,m.source_packet_digest].join(':');
const drafts=['Verify current instructions in the owning application.','Confirm approved recipient, purpose and channel before follow-up.','Reconcile the original provider receipt.'] as const;
export default function Ql530SupportDesk({data}:{data:Ql503ReadResult}){
 const uid=useId(),[filter,setFilter]=useState('all'),[selected,setSelected]=useState('');
 const queue=ql519BuildOldInstructionReviewQueue(data);
 const rows=queue.state==='READY'?data.messages.map(m=>({m,id:idOf(m),desc:ql503DescribeMessage(m,data.messages,data.events)})):[];
 const visible=rows.filter(r=>filter==='all'||(filter==='review'&&r.desc.replyNeedsReview)||(filter==='saved'&&!r.desc.providerAccepted&&!r.desc.providerDeliveredClaim)||(filter==='claims'&&(r.desc.providerAccepted||r.desc.providerDeliveredClaim)));
 const current=visible.find(r=>r.id===selected);
 return <section className="ql530-desk" aria-labelledby={uid+'-heading'} data-ql530-desk="authenticated-metadata-only">
 <h5 id={uid+'-heading'}>Customer support desk</h5>
 <p>Authenticated tenant only · {data.sourceApp} · {data.accessRole}. No customer messages are sent here.</p>
 {queue.state!=='READY'?<p role="status">Support desk on HOLD: {queue.reason}. Automatic readback will recheck evidence and access.</p>:<>
 <div className="ql530-controls"><label htmlFor={uid+'-filter'}>Show records</label>
 <select id={uid+'-filter'} value={filter} onChange={e=>{setFilter(e.target.value);setSelected('')}}>
 <option value="all">All scoped versions</option><option value="review">Old replies needing review</option><option value="saved">No provider receipt</option><option value="claims">Provider claims</option></select>
 <button type="button" onClick={()=>{setFilter('all');setSelected('')}}>Reset support view</button></div>
 <p role="status">{visible.length} of {rows.length} scoped versions.</p>
 {!visible.length?<p>No matching recorded metadata. This does not prove no customer messages exist.</p>:
 <div className="ql530-layout"><div className="ql530-records" role="group" aria-label="Scoped support records">
 {visible.map(r=><button type="button" key={r.id} aria-pressed={current?.id===r.id} onClick={()=>setSelected(r.id)}><strong>{r.m.message_key} · v{r.m.message_version}</strong><span>{r.desc.label}</span></button>)}</div>
 <div>{current?<Review key={current.id} uid={uid} message={current.m} label={current.desc.label} operator={data.accessRole==='operator'}/>:<p>Select a record to review its status.</p>}</div></div>}
 </>}
 </section>;
}
function Review({uid,message,label,operator}:{uid:string;message:Ql503DeliveryMessage;label:string;operator:boolean}){
 const [choice,setChoice]=useState(0),[draft,setDraft]=useState<number|null>(null);
 return <section aria-label="Selected support record"><h6>{message.message_key} · v{message.message_version}</h6><p>{label}</p><p>Recorded: {message.recorded_at}</p>
 {operator?<><label htmlFor={uid+'-draft'}>Internal follow-up draft</label>
 <select id={uid+'-draft'} value={choice} onChange={e=>setChoice(Number(e.target.value))}>{drafts.map((v,i)=><option value={i} key={v}>{v}</option>)}</select>
 <div className="ql530-controls"><button type="button" onClick={()=>setDraft(choice)}>Prepare unsent draft</button><button type="button" disabled={draft===null} onClick={()=>setDraft(null)}>Discard draft</button></div>
 {draft!==null&&<p role="status"><strong>Unsent internal draft:</strong> {drafts[draft]}</p>}
 <p>Temporary, this view only. No server write, send or acknowledgment. Changing the record, filter or authorization clears the draft.</p></>:<p>Auditor access is read-only; draft actions are unavailable.</p>}</section>;
}
