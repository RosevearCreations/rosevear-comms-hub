/** QL550 private role-scoped support worklist, no writes, sending or automatic escalation. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','rosiedazzlers','devilndove'];
const QUEUES=['BOOKING','SERVICE','ORDER','FINANCE','TECHNICAL','GENERAL'];
const ROLES=['AGENT','SUPERVISOR','AUDITOR'];
const SC=['sourceApp','tenantDigest','operatorDigest'];
const G=['schema',...SC,'role','queueIds','grantRef','permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const S=['schema',...SC,'role','queueIds','grantRef','challenge','sourceRevision','snapshotVersion','cases','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const C=['caseRef','sourceApp','tenantDigest','queueId','version','state','priority','openedAtMs','responseDueAtMs','firstResponseAtMs','responseEvidenceRef','assigneeDigest','assignedAtMs','assignmentEvidenceRef','escalationState','escalatedAtMs','escalationEvidenceRef','closedAtMs'];
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const flags={canSend:false,canAssign:false,canEscalate:false,customerWrites:false,financialWrites:false,fieldCertified:false,completeQueueVerified:false};
const deny=reason=>({...flags,state:'HOLD',reason,cases:[],counts:null});
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
const queueList=q=>Array.isArray(q)&&q.length>0&&q.length<=QUEUES.length&&q.every(x=>QUEUES.includes(x))&&new Set(q).size===q.length;
const sameList=(a,b)=>queueList(a)&&queueList(b)&&a.length===b.length&&a.every(x=>b.includes(x));
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
const evidence=(ref,at,opened,end)=>ref===null&&at===null||hex(ref)&&ms(at)&&at>=opened&&at<=end;
function caseValid(c,p,g){
 if(!exact(c,C)||!hex(c.caseRef)||c.sourceApp!==p.sourceApp||c.tenantDigest!==p.tenantDigest||!g.queueIds.includes(c.queueId)||!ms(c.version)||!['OPEN','WAITING_CUSTOMER','WAITING_STAFF','CLOSED'].includes(c.state)||!['URGENT','NORMAL','LOW'].includes(c.priority)||!ms(c.openedAtMs)||c.openedAtMs>p.issuedAtMs||!ms(c.responseDueAtMs)||c.responseDueAtMs<c.openedAtMs||
 !evidence(c.responseEvidenceRef,c.firstResponseAtMs,c.openedAtMs,p.issuedAtMs)||!evidence(c.assignmentEvidenceRef,c.assignedAtMs,c.openedAtMs,p.issuedAtMs)||!(c.assigneeDigest===null&&c.assignedAtMs===null||hex(c.assigneeDigest)&&ms(c.assignedAtMs))||
 !['NONE','ESCALATED'].includes(c.escalationState)||!evidence(c.escalationEvidenceRef,c.escalatedAtMs,c.openedAtMs,p.issuedAtMs)||((c.escalationState==='NONE')!==(c.escalatedAtMs===null))||
 !(c.state==='CLOSED'?ms(c.closedAtMs)&&c.closedAtMs>=c.openedAtMs&&c.closedAtMs<=p.issuedAtMs:c.closedAtMs===null))return false;
 if(c.closedAtMs!==null&&[c.firstResponseAtMs,c.assignedAtMs,c.escalatedAtMs].some(t=>t!==null&&t>c.closedAtMs))return false;
 // Agent views contain only cases assigned to that exact operator, not the whole department.
 return g.role!=='AGENT'||c.assigneeDigest===g.operatorDigest;
}
/** Independently pinned access issuer and case source. Both adapters/pins are
 * trusted private provisioning, not browser flags. Source verifies current
 * grant and staff membership, scope, case/assignment/response evidence and SLA
 * policy. The supplied deadline is source-owned wall-clock time, not a new
 * business-hours SLA or independent receipt verification.
 */
export async function ql550ReadSupportQueue({scope,policy,grant,readQueue,now=()=>Date.now()}={}){
 try{
  ({scope,policy,grant}=structuredClone({scope,policy,grant}));
  if(!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!hex(scope.tenantDigest)||!hex(scope.operatorDigest)||!policy||policy.sourceApp!==scope.sourceApp||policy.tenantDigest!==scope.tenantDigest||!(/^[a-f0-9]{40}$/.test(policy.sourceRevision??''))||policy.sourcePin===policy.accessPin||typeof readQueue!=='function')return deny('EXACT_QUEUE_SCOPE_REQUIRED');
  const source=pin(policy.sourcePublicKeyPem,policy.sourcePin),access=pin(policy.accessPublicKeyPem,policy.accessPin),start=now();
  if(!ms(start)||!signed(grant,access,G))return deny('INDEPENDENT_QUEUE_GRANT_REQUIRED');
  const g=grant.payload;
  if(g.schema!=='rosevear.comms.ql550.queue-grant.v1'||!SC.every(k=>g[k]===scope[k])||!ROLES.includes(g.role)||!queueList(g.queueIds)||!hex(g.grantRef)||g.permission!=='READ_SUPPORT_QUEUE_ONLY'||!privacy(g)||!fresh(g,start))return deny('FRESH_QUEUE_GRANT_REQUIRED');
  const challenge=randomBytes(32).toString('hex');let timer;
  const packet=structuredClone(await Promise.race([Promise.resolve().then(()=>readQueue({...scope,grant:structuredClone(grant),challenge})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer)));
  const end=now();
  if(!ms(end)||end<start||end-start>5000||!fresh(g,end)||!signed(packet,source,S))return deny('CURRENT_SIGNED_QUEUE_REQUIRED');
  const p=packet.payload;
  if(p.schema!=='rosevear.comms.ql550.queue-snapshot.v1'||!SC.every(k=>p[k]===scope[k])||p.role!==g.role||!sameList(p.queueIds,g.queueIds)||p.grantRef!==g.grantRef||p.challenge!==challenge||p.sourceRevision!==policy.sourceRevision||!ms(p.snapshotVersion)||!privacy(p)||!fresh(p,end)||p.issuedAtMs<start||!Array.isArray(p.cases)||p.cases.length>200)return deny('QUEUE_SCOPE_OR_SNAPSHOT_DENIED');
  const seen=new Set(),cases=[];
  for(const c of p.cases){
   if(!caseValid(c,p,g)||seen.has(c.caseRef))return deny('CASE_SCOPE_OR_EVIDENCE_DENIED');seen.add(c.caseRef);
   const isClosed=c.state==='CLOSED',evaluation=isClosed?c.closedAtMs:end;
   const responseState=c.firstResponseAtMs!==null?(c.firstResponseAtMs<=c.responseDueAtMs?'RESPONDED_IN_WINDOW':'RESPONDED_LATE'):isClosed?'CLOSED_WITHOUT_RESPONSE_EVIDENCE':end>=c.responseDueAtMs?'OVERDUE':'AWAITING_RESPONSE';
   const escalationReview=!isClosed&&(responseState==='OVERDUE'||c.assigneeDigest===null)&&c.escalationState==='NONE';
   cases.push({caseRef:c.caseRef,queueId:c.queueId,version:c.version,state:c.state,priority:c.priority,ageSeconds:Math.floor((evaluation-c.openedAtMs)/1000),responseDueAtMs:c.responseDueAtMs,responseState,overdueSeconds:responseState==='OVERDUE'?Math.floor((end-c.responseDueAtMs)/1000):0,assignmentState:c.assigneeDigest===null?'UNASSIGNED':'ASSIGNED',assigneeDigest:g.role==='SUPERVISOR'?c.assigneeDigest:g.role==='AGENT'?g.operatorDigest:null,escalationState:c.escalationState,escalationReview});
  }
  cases.sort((a,b)=>Number(b.escalationReview)-Number(a.escalationReview)||a.responseDueAtMs-b.responseDueAtMs||a.caseRef.localeCompare(b.caseRef));
  const counts={visible:cases.length,open:cases.filter(c=>c.state!=='CLOSED').length,overdue:cases.filter(c=>c.responseState==='OVERDUE').length,unassigned:cases.filter(c=>c.state!=='CLOSED'&&c.assignmentState==='UNASSIGNED').length,escalationReview:cases.filter(c=>c.escalationReview).length,respondedLate:cases.filter(c=>c.responseState==='RESPONDED_LATE').length,closedWithoutResponse:cases.filter(c=>c.responseState==='CLOSED_WITHOUT_RESPONSE_EVIDENCE').length};
  return {...flags,state:'ROLE_SCOPED_SUPPORT_QUEUE_REVIEW_ONLY',sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,role:g.role,queueIds:[...g.queueIds],sourceRevision:p.sourceRevision,snapshotVersion:p.snapshotVersion,evidenceDigest:hash(canonicalize(packet)),evaluatedAtMs:end,expiresAtMs:Math.min(g.expiresAtMs,p.expiresAtMs),cases,counts};
 }catch{return deny('PRIVATE_QUEUE_READ_UNAVAILABLE')}
}

// QL575: a queue-read grant is never an assignment grant. The source owns
// recipient eligibility, atomic case-version checks and the write transaction.
const ACTION=['schema',...SC,'grantRef','queueId','caseRef','expectedVersion','fromDigest',
 'toDigest','action','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];

export async function ql575Assignment({scope,policy,grant,action,readQueue,commitAssignment,now=Date.now}={}){
 let invoked=false;
 const uncertain=()=>({...deny('READ_BACK_BEFORE_RETRY'),reconcileBeforeRetry:true});
 try{
  ({scope,policy,grant,action}=structuredClone({scope,policy,grant,action}));
  const args={scope,policy,grant,readQueue,now};
  const before=await ql550ReadSupportQueue(args);
  if(before.role!=='SUPERVISOR'||typeof commitAssignment!=='function')return deny('SUPERVISOR_REQUIRED');
  const key=pin(policy.accessPublicKeyPem,policy.accessPin);
  if(!signed(action,key,ACTION))return deny('SIGNED_ASSIGNMENT_REQUIRED');
  const p=action.payload, start=now(),row=before.cases.find(c=>c.caseRef===p.caseRef);
  if(!ms(start)||start<before.evaluatedAtMs||start>=before.expiresAtMs||
    !row||row.state==='CLOSED'||!fresh(p,start)||!privacy(p)||
    p.schema!=='rosevear.comms.ql575.assignment.v1'||!SC.every(k=>p[k]===scope[k])||
    p.grantRef!==grant.payload.grantRef||p.queueId!==row.queueId||p.expectedVersion!==row.version||
    p.fromDigest!==row.assigneeDigest||!hex(p.toDigest)||p.fromDigest===p.toDigest||
    p.action!==(row.assigneeDigest===null?'ASSIGN':'HANDOVER'))return deny('STALE_OR_FOREIGN_ASSIGNMENT');
  const deadline=Math.min(start+5000,p.expiresAtMs,before.expiresAtMs);
  let timer;
  invoked=true;
  const receipt=await Promise.race([
   Promise.resolve(commitAssignment({action:structuredClone(action),grant:structuredClone(grant),
     expectedSnapshot:before.snapshotVersion,deadline})),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),deadline-start)})
  ]).finally(()=>clearTimeout(timer));
  if(!hex(receipt)||now()>=deadline)return uncertain();
  let snapshot;
  const after=await ql550ReadSupportQueue({...args,readQueue:async request=>{
   snapshot=structuredClone(await readQueue(request));
   return snapshot;
  }});
  const end=now();
  if(after.role!=='SUPERVISOR'||!ms(end)||end<start||end>=deadline||end>=after.expiresAtMs||
    after.snapshotVersion<=before.snapshotVersion)return uncertain();
  const committed=snapshot.payload.cases.find(c=>c.caseRef===p.caseRef);
  if(!committed||committed.queueId!==row.queueId||committed.version!==row.version+1||
    committed.assigneeDigest!==p.toDigest||committed.assignmentEvidenceRef!==receipt||
    committed.assignedAtMs<start||committed.responseDueAtMs!==row.responseDueAtMs)return uncertain();
  return {...flags,state:'SOURCE_ASSIGNMENT_VERIFIED',action:p.action,receipt,
   snapshotVersion:after.snapshotVersion,worklist:after};
 }catch{return invoked?uncertain():deny('INVALID_ASSIGNMENT')}
}

// Audience-filtered, private worklist. All state and priority labels come
// from QL550 allowlists. No names, contact details, or message bodies.
export async function ql575Inbox(args){
 const q=await ql550ReadSupportQueue(args);
 if(q.state!=='ROLE_SCOPED_SUPPORT_QUEUE_REVIEW_ONLY')return {...q,html:''};
 const rows=q.cases.map(c=>{
  const delta=Math.ceil(Math.abs(c.responseDueAtMs-q.evaluatedAtMs)/1000);
  const timing=c.responseState==='OVERDUE'?delta+' s overdue':
   c.responseState==='AWAITING_RESPONSE'?
   delta+' s remaining':c.responseState.replaceAll('_',' ');
  return '<tr><th scope="row">'+c.queueId+' '+c.caseRef.slice(0,12)+'</th><td>'+c.priority+
   '</td><td>'+c.assignmentState+'</td><td>'+timing+'</td></tr>';
 });
 return {...q,html:'<main><h1>Customer inbox</h1><table><caption>Response times at '+
  new Date(q.evaluatedAtMs).toISOString()+'</caption><thead><tr><th>Case</th><th>Priority</th>'+
  '<th>Assignment</th><th>Response</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></main>'};
}
