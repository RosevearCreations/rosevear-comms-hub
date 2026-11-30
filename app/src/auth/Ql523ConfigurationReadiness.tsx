import {getOwnerPortalConfig} from '../supabase/ql367OwnerClient';
import {getSupabaseClientConfigStatus} from '../supabase/client';
import {ql523ConfigurationReadiness} from './ql523ConfigurationReadiness';

/** QL-523 is a nonsecret deployment-readiness view, NOT a setup wizard. */
export function Ql523ConfigurationReadiness({aal2}:{aal2:boolean}){
 const state=ql523ConfigurationReadiness({
   ownerPortal:getOwnerPortalConfig(),
   hostedData:getSupabaseClientConfigStatus(),
   aal2
 });
 return <section aria-label="QL-523 protected nonsecret settings readiness"
   className="ql374-truth" data-ql523="nonsecret-readonly">
   <h4>Build settings and protected integrations</h4>
   <p>Only variable names and readiness categories appear here. No secret values, credentials or browser data writes are read or displayed.</p>
   <ul>{state.rows.map(row=><li key={row.label}>
     <strong>{row.label} — {row.status.replaceAll('_',' ')}</strong>
     {row.variableNames.length>0&&<p>Build variables: {row.variableNames.map((name,i)=>
       <span key={name}>{i>0?', ':''}<code>{name}</code></span>)}</p>}
     <p>{row.detail}</p>
   </li>)}</ul>
   <p><strong>Owner login configured:</strong> {state.readyForOwnerLogin?'YES — sign-in still requires AAL2 and server authorization':'NOT VERIFIED'}.</p>
   <p><strong>Customer operations:</strong> NOT AUTHORIZED. Private credentials, external providers, and Windows QL-340C remain outside this page.</p>
 </section>;
}
