/**
 * QL-519 separately bundled read-only staff review projection.
 * Loaded only in the authenticated QL503 tenant data view so the existing
 * 3.5 MB JS release budget remains intact without raising the ceiling.
 */
import type {Ql503ReadResult} from './ql503DeliveryRead';
import {ql519BuildOldInstructionReviewQueue} from './ql519OldInstructionResolution';
export default function Ql519OldInstructionReviewSection({data}:{
 data:Ql503ReadResult
}){
 const queue=ql519BuildOldInstructionReviewQueue(data);
 return <section aria-label="QL-519 unresolved outdated instruction reply review"
  data-ql519-review="staff-only-read-only">
  {queue.state==='HOLD'?<p role="status" className="ql503-needs-review">
   Historical reply review unavailable: {queue.reason}. No automated correction.
  </p>:queue.unresolvedCount===0?<p role="status">
   No verified old-version reply metadata in this authenticated tenant view.
   This does not establish that no real customer replies exist.
  </p>:<>
   <h6>Old instructions · {queue.unresolvedCount} unresolved staff review {queue.unresolvedCount===1?'case':'cases'}</h6>
   <p>Signed inbound metadata is a claim, not proof of actual guest contact.
    These cases are not written into a durable staff work queue. No automatic reply.</p>
   <ol aria-label="Unresolved replies requiring current-instruction staff review">
    {queue.cases.map(c=><li key={c.caseId} data-ql519-case="UNRESOLVED_HUMAN_REVIEW_REQUIRED">
      <strong>{c.messageKey} · old v{c.replyToVersion} / latest v{c.currentVersion}</strong>
      <p>{c.staffAction}</p>
      <small>Evidence digest: <code>{c.replyEvidenceDigest.slice(0,16)}…</code>
       {' '}· Recorded: {c.occurredAt}</small>
     </li>)}
   </ol>
  </>}
 </section>;
}
