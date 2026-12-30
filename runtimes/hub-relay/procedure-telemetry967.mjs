import {SOURCES} from '../master-discovery/manifest.mjs';

// The private host supplies its read-only transaction and attested workload.
// No browser credentials, connection defaults, job contents or shell IDs on wire.
const unavailable=Object.freeze({jobsCompleted:null,jobsFailed:null,queueDepth:null});
const count=value=>{
 if(!/^(0|[1-9][0-9]{0,9})$/.test(String(value))||Number(value)>2147483647)
  throw Error('Invalid count');
 return Number(value);
};

// Terminal outcomes in (start,end]. Queue depth is an instantaneous backlog,
// including scheduled retries but excluding claimed, held and cancelled jobs.
export function procedureReader({transaction,workload,shells}={}){
 if(typeof transaction!=='function'||!Array.isArray(shells)||!shells.length||
    shells.length>Object.keys(SOURCES).length||new Set(shells).size!==shells.length||
    !shells.every(s=>typeof s==='string'&&Object.hasOwn(SOURCES,s))||
    workload?.state!=='VERIFIED'||workload.subjectAttested!==true||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(workload.id)||
    !/^[0-9a-f]{64}$/.test(workload.attestationSha256)||!Number.isSafeInteger(workload.expiresAtMs))
   return async()=>unavailable;
 const {id,attestationSha256,expiresAtMs}=workload;
 const scope=[...shells];
 const sql=`SELECT count(DISTINCT s.shell_id) AS coverage,
   count(*) FILTER (WHERE j.state='COMPLETED' AND j.updated_at>$1 AND j.updated_at<=$2) AS completed,
   count(*) FILTER (WHERE j.state='DEAD_LETTER' AND j.updated_at>$1 AND j.updated_at<=$2) AS failed,
   count(*) FILTER (WHERE j.state IN ('QUEUED','RETRY')) AS depth,
   count(DISTINCT b.shell_id) FILTER (WHERE b.state='OPEN' AND b.opened_at>$1 AND b.opened_at<=$2) AS incidents
 FROM public.master_procedure_schedules s
 JOIN public.master_workload_identities w ON w.workload_id=s.verified_workload_id
 LEFT JOIN public.master_procedure_breakers b ON b.shell_id=s.shell_id
 LEFT JOIN public.master_procedure_jobs j ON j.shell_id=s.shell_id
 WHERE s.enabled AND w.state='VERIFIED' AND w.workload_id=$3 AND w.attestation_sha256=$4
   AND w.independently_verified_at<=$2 AND w.expires_at>$5
   AND s.shell_id IN (${scope.map((_,i)=>'$'+(i+6)).join(',')})`;
 let busy=false;
 return async(now,end=now())=>{
  const deadline=end+1500;
  if(busy||!Number.isSafeInteger(end)||end<60000||expiresAtMs<=deadline)return unavailable;
  let timer;
  try{
   const params=[new Date(end-60000).toISOString(),new Date(end).toISOString(),id,
    attestationSha256,new Date(deadline).toISOString(),...scope];
   busy=true;
   // A stalled adapter cannot accumulate concurrent reads even after timeout.
   const read=Promise.resolve().then(()=>transaction(async tx=>{
    const {rows}=await tx.query(sql,params);
    if(rows.length!==1||count(rows[0].coverage)!==scope.length)return unavailable;
    const {completed,failed,depth,incidents}=rows[0];
    const opened=count(incidents);
    if(opened>scope.length)return unavailable;
    return {jobsCompleted:count(completed),jobsFailed:count(failed),queueDepth:count(depth),incidentObserved:opened>0};
   })).finally(()=>{busy=false});
   const result=await Promise.race([read,new Promise(resolve=>{
    timer=setTimeout(()=>resolve(unavailable),1500);
   })]);
   const checked=now();
   return Number.isSafeInteger(checked)&&checked>=end&&checked<deadline?result:unavailable;
  }catch{ return unavailable }
  finally{clearTimeout(timer)}
 };
}
