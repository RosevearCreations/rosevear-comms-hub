import type {OwnerProgress} from './ql370OwnerProgress';
import {ql521DualOwnerReadiness} from './ql521DualOwnerReadiness';
import type {OwnerEntryRole} from './ql374OwnerEntry';

/** Display-only: no password, authenticator, signing or network operations. */
export function Ql521DualOwnerPanel({role,aal2,enrolled,progress,nowMs}:{
 role:OwnerEntryRole;aal2:boolean;enrolled:boolean;progress:OwnerProgress|null;nowMs:number;
}){
 const result=ql521DualOwnerReadiness({role,aal2,enrolled,progress,nowMs});
 return <section aria-label="QL-521 dual-owner MFA and membership readiness"
   className="ql374-truth" data-ql521-state={result.state}>
   <h4>Dual-owner identity and MFA readiness</h4>
   <p>Personal accounts are separate. This read-only checklist uses this owner’s AAL2 session and the server’s protected, time-limited enrollment snapshot. It does not sign for the other owner.</p>
   {result.state==='STOP_REVIEW'&&<p role="alert">STOP — the protected readback disagrees with the expected role, membership, or six-source HOLD. Independent review required.</p>}
   <ol>{result.steps.map(step=><li key={step.label}><strong>{step.label}: {step.state}</strong>
     <p>{step.description}</p></li>)}</ol>
   <p><strong>Customer operations: NOT AUTHORIZED.</strong> Private connections and the original Windows receiver remain OFF / HOLD, including after membership activation.</p>
   {result.serverSnapshotAt&&<small>Protected readback: {new Date(result.serverSnapshotAt).toLocaleString()} · expires from view after 2 minutes.</small>}
 </section>;
}
