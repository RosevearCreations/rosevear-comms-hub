/** QL529: private operator review of existing production readbacks.
 * Counts and admitted telemetry can establish blockers, not grant authority.
 * Never call this a signed operational ACK or an automated enrollment. */
export const QL529_APPS=Object.freeze(['ai-data-platform','rosevear-comms-hub','rosevear-ai-hub','icamp','yw','devilndove','rosiedazzlers']);
const COUNT_FIELDS=['active_owners','workloads','current_workloads','verified_issuers','grants','handshake_receipts','held_inbox','held_effects','activation_receipts'];
const SIGNATURE_FIELDS=['source_signature_verified','source_commit_verified','privacy_boundary_verified','anti_replay_verified','independent_signer_pin_verified','challenge_verified'];
const SHA=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const QL529_COMMS_READBACK_SQL=`select clock_timestamp() as observed_at,
 (select count(*) from public.master_organization_owner_memberships where active) as active_owners,
 (select count(*) from public.master_workload_identities) as workloads,
 (select count(*) from public.master_workload_identities where state='VERIFIED' and expires_at>now()) as current_workloads,
 (select count(*) from public.master_peer_issuers where state='VERIFIED' and revoked_at is null) as verified_issuers,
 (select count(*) from public.master_shell_grants) as grants,
 (select count(*) from public.master_shell_handshake_receipts) as handshake_receipts,
 (select count(*) from public.master_broker_event_inbox_ql337) as held_inbox,
 (select count(*) from public.master_broker_effect_receipts_ql337) as held_effects,
 (select count(*) from master_private.ql524_owner_mfa_activation_receipts) as activation_receipts`;
export const QL529_AIDP_READBACK_SQL=`select distinct on (app_id) app_id, source_commit, receipt_id, issued_at, expires_at, recorded_at, source_signature_verified, source_commit_verified, privacy_boundary_verified, anti_replay_verified, independent_signer_pin_verified, challenge_verified, transport_verified from app.master_build423_sysop_telemetry_receipts where app_id in ('ai-data-platform','rosevear-comms-hub','rosevear-ai-hub','icamp','yw','devilndove','rosiedazzlers') order by app_id, recorded_at desc, receipt_id desc`;
const count=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)?Number(x):x;
const safe=x=>Number.isSafeInteger(x)&&x>=0;
const time=x=>typeof x==='string'?Date.parse(x):NaN;
const hold=(reason)=>({state:'HOLD',reason,sourceRows:[],blockers:[reason],operationalCertified:false,authorityTransferred:false,canSend:false,canEnroll:false});
/** Caller supplies actual independent database readbacks and independently
 * verified deployed source revisions (Hub relay pin distinct from runtime).
 * This is an evidence census, NOT a cryptographic verifier or grant engine.
 * Even fully populated counts cannot prove a scoped operational exchange. */
export function ql529ReviewReadbacks({comms,telemetry,expectedSourceRevisions,now=Date.now()}={}){
 if(!Number.isSafeInteger(now)||now<=0||!comms||!Number.isFinite(time(comms.observed_at))||
  time(comms.observed_at)>now||now-time(comms.observed_at)>120000)
  return hold('CURRENT_PRIVATE_COMMS_READBACK_REQUIRED');
 const counts=Object.fromEntries(COUNT_FIELDS.map(k=>[k,count(comms[k])]));
 if(Object.values(counts).some(x=>!safe(x))||counts.current_workloads>counts.workloads||
  counts.active_owners>2)return hold('INVALID_PRIVATE_COMMS_COUNTS');
 if(!Array.isArray(telemetry)||telemetry.length!==7||telemetry.some(x=>!x||!QL529_APPS.includes(x.app_id))||
  new Set(telemetry.map(x=>x.app_id)).size!==7)return hold('EXACT_SEVEN_SOURCE_READBACK_REQUIRED');
 const ids=new Set();
 const sourceRows=QL529_APPS.map(app=>{
  const r=telemetry.find(x=>x.app_id===app);
  const expected=expectedSourceRevisions&&Object.hasOwn(expectedSourceRevisions,app)?expectedSourceRevisions[app]:null;
  const issued=time(r.issued_at),expires=time(r.expires_at),recorded=time(r.recorded_at);
  let status='SIGNED_READBACK_CURRENT';
  if(!UUID.test(r.receipt_id??'')||ids.has(r.receipt_id)||!SHA.test(r.source_commit??'')||
    SIGNATURE_FIELDS.some(k=>r[k]!==true)||!Number.isFinite(issued)||!Number.isFinite(expires)||!Number.isFinite(recorded)||
    expires<=issued||expires-issued>120000||recorded<issued||recorded>expires||recorded>now)
   status='INVALID_ADMITTED_RECEIPT';
  else if(!SHA.test(expected??''))status='INDEPENDENT_REVISION_REQUIRED';
  else if(r.source_commit!==expected)status='REVISION_DRIFT';
  else if(now>=expires)status='SIGNED_HISTORICAL_EXPIRED';
  ids.add(r.receipt_id);
  return {app,status,transportRecorded:r.transport_verified===true};
 });
 const blockers=[];
 if(counts.active_owners!==2)blockers.push('OWNER_ACTIVATION_EVIDENCE_MISSING');
 if(counts.current_workloads===0)blockers.push('NO_CURRENT_VERIFIED_BROKER_WORKLOAD');
 if(counts.verified_issuers<6)blockers.push('SIX_VERIFIED_PEER_ISSUERS_NOT_ESTABLISHED');
 if(counts.grants===0)blockers.push('NO_SCOPED_GRANT_RECORDS');
 if(counts.handshake_receipts===0)blockers.push('NO_HANDSHAKE_RECEIPTS');
 if(counts.held_inbox===0||counts.held_effects===0)blockers.push('NO_DURABLE_HELD_EFFECT_READBACK');
 if(sourceRows.some(r=>r.status!=='SIGNED_READBACK_CURRENT'))blockers.push('SEVEN_CURRENT_EXACT_SIGNED_READBACKS_NOT_ESTABLISHED');
 if(sourceRows.some(r=>!r.transportRecorded))blockers.push('SOURCE_TRANSPORT_EVIDENCE_MISSING');
 // Counts or historical/TEST-only metadata cannot establish a real consumer ACK.
 blockers.push('INDEPENDENT_TENANT_SCOPED_OPERATIONAL_ACK_AND_NEGATIVE_TEST_REQUIRED');
 return {state:'HOLD',reason:'OPERATIONAL_EVIDENCE_REVIEW_ONLY',sourceRows,blockers,counts,
  operationalCertified:false,authorityTransferred:false,canSend:false,canEnroll:false};
}
