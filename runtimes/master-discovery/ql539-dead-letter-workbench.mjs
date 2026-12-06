/** QL539 private metadata-only exception journal. No provider dispatch, grant or automatic recovery. */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {mkdirSync,lstatSync,openSync,closeSync,fstatSync,readFileSync,writeFileSync,fsyncSync,unlinkSync,constants} from 'node:fs';
import {isAbsolute,resolve,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
const H=/^[a-f0-9]{64}$/, ID=/^[A-Za-z0-9_-]{8,96}$/;
const F=['schema','tenantDigest','incidentDigest','caseId','intentDigest','sequence','previousDigest','action','actorId','assigneeId','retryBudget','evidenceKind','evidenceDigest','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const ROLES={OPEN:'incident',ASSIGN:'operator',RETRY_REVIEW:'operator',PROVIDER_ACCEPTED:'provider',PROVIDER_DELIVERED:'provider',CONSUMER_ACK:'consumer',HUMAN_REPLY:'reply',RESOLVE:'reviewer'};
const KINDS={OPEN:'INCIDENT',ASSIGN:'ASSIGNMENT',RETRY_REVIEW:'RETRY_REVIEW',PROVIDER_ACCEPTED:'PROVIDER_ACCEPTED',PROVIDER_DELIVERED:'PROVIDER_DELIVERED',CONSUMER_ACK:'CONSUMER_ACK',HUMAN_REPLY:'HUMAN_REPLY',RESOLVE:'INDEPENDENT_RESOLUTION'};
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hash=o=>createHash('sha256').update(canonicalize(o)).digest('hex');
const ms=n=>Number.isSafeInteger(n)&&n>0;
const hold=reason=>({state:'HOLD',reason,canSend:false,automaticRecovery:false,customerWrites:false,operationalCertified:false});
export function openQl539Workbench({directory,tenantDigest,trust,now=()=>Date.now()}={}){
 if(process.platform==='win32')throw Error('QL539_WINDOWS_ACL_REQUIRED');
 if(typeof directory!=='string'||!isAbsolute(directory)||!H.test(tenantDigest??'')||typeof now!=='function')throw Error('QL539_PRIVATE_SCOPE_REQUIRED');
 const keys={}; const roles=[...new Set(Object.values(ROLES))];
 if(!exact(trust,roles))throw Error('QL539_INDEPENDENT_ROLE_PINS_REQUIRED');
 for(const role of roles){const t=trust[role],k=createPublicKey(t.publicKeyPem);
  if(!ID.test(t.actorId??'')||k.asymmetricKeyType!=='ed25519'||createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex')!==t.pin)throw Error('QL539_INVALID_ROLE_PIN');
  keys[role]={k,actorId:t.actorId,pin:t.pin};
 }
 if(new Set(roles.map(r=>keys[r].pin)).size!==roles.length||new Set(roles.map(r=>keys[r].actorId)).size!==roles.length)throw Error('QL539_ROLE_ISOLATION_REQUIRED');
 const root=resolve(directory);mkdirSync(root,{recursive:true,mode:0o700});
 const st=lstatSync(root);if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077))throw Error('QL539_UNSAFE_PRIVATE_DIRECTORY');
 const path=join(root,tenantDigest+'.ndjson'),lock=path+'.lock';
 function validate(packet,at){
  const p=packet?.payload,role=ROLES[p?.action],t=keys[role];
  if(!exact(packet,['payload','signature'])||!exact(p,F)||!t||p.schema!=='rosevear.comms.ql539.exception.v1'||p.tenantDigest!==tenantDigest||
   ![p.incidentDigest,p.intentDigest,p.evidenceDigest].every(v=>H.test(v??''))||!ID.test(p.caseId??'')||p.actorId!==t.actorId||
   !(p.assigneeId===null||ID.test(p.assigneeId??''))||!Number.isSafeInteger(p.sequence)||p.sequence<1||
   !(p.previousDigest===null||H.test(p.previousDigest??''))||!Number.isSafeInteger(p.retryBudget)||p.retryBudget<0||p.retryBudget>4||
   p.evidenceKind!==KINDS[p.action]||!ms(at)||!ms(p.issuedAtMs)||p.issuedAtMs>at||!ms(p.expiresAtMs)||p.expiresAtMs<=at||
   p.expiresAtMs-p.issuedAtMs>120000||p.customerDataIncluded!==false||p.authorityTransfer!==false||!/^[A-Za-z0-9_-]{86}$/.test(packet.signature??''))throw Error('QL539_SIGNED_SCOPE_REQUIRED');
  const sig=Buffer.from(packet.signature,'base64url');
  if(sig.length!==64||sig.toString('base64url')!==packet.signature||!verify(null,Buffer.from(canonicalize(p)),t.k,sig))throw Error('QL539_SIGNATURE_DENIED');
  return p;
 }
 function transition(cases,packet,at){
  const p=validate(packet,at),prior=cases.get(p.caseId),digest=hash(packet);
  if(p.action==='OPEN'){
   if(prior||[...cases.values()].some(c=>c.incidentDigest===p.incidentDigest&&c.intentDigest===p.intentDigest)||p.sequence!==1||p.previousDigest!==null||p.assigneeId!==null)throw Error('QL539_DUPLICATE_OR_INVALID_INCIDENT');
   cases.set(p.caseId,{caseId:p.caseId,incidentDigest:p.incidentDigest,intentDigest:p.intentDigest,sequence:1,lastDigest:digest,assigneeId:null,retryBudget:p.retryBudget,retryReviews:0,providerAccepted:false,providerDelivered:false,consumerAck:false,humanReply:false,resolved:false,resolutionDigest:null});return;
  }
  if(!prior||prior.resolved||p.incidentDigest!==prior.incidentDigest||p.intentDigest!==prior.intentDigest||p.sequence!==prior.sequence+1||p.previousDigest!==prior.lastDigest||p.retryBudget!==prior.retryBudget)throw Error('QL539_STALE_OR_WRONG_CASE');
  const c={...prior,sequence:p.sequence,lastDigest:digest};
  if(p.action==='ASSIGN'){if(!p.assigneeId)throw Error('QL539_ASSIGNEE_REQUIRED');c.assigneeId=p.assigneeId;}
  else {
   if(!prior.assigneeId||p.assigneeId!==prior.assigneeId)throw Error('QL539_ASSIGNED_SCOPE_REQUIRED');
   if(p.action==='RETRY_REVIEW'){if(prior.retryReviews>=prior.retryBudget||prior.providerAccepted||prior.providerDelivered||prior.consumerAck||prior.humanReply)throw Error('QL539_RETRY_NOT_PERMITTED');c.retryReviews++;}
   if(p.action==='PROVIDER_ACCEPTED'){if(prior.providerAccepted)throw Error('QL539_DUPLICATE_EVIDENCE');c.providerAccepted=true;}
   if(p.action==='PROVIDER_DELIVERED'){if(!prior.providerAccepted||prior.providerDelivered)throw Error('QL539_PROVIDER_SEQUENCE_REQUIRED');c.providerDelivered=true;}
   if(p.action==='CONSUMER_ACK'){if(prior.consumerAck)throw Error('QL539_DUPLICATE_EVIDENCE');c.consumerAck=true;}
   if(p.action==='HUMAN_REPLY'){if(prior.humanReply)throw Error('QL539_DUPLICATE_EVIDENCE');c.humanReply=true;}
   if(p.action==='RESOLVE'){if(!prior.consumerAck||p.evidenceDigest===prior.lastDigest)throw Error('QL539_INDEPENDENT_ACK_RESOLUTION_REQUIRED');c.resolved=true;c.resolutionDigest=p.evidenceDigest;}
  }
  cases.set(p.caseId,c);
 }
 function read(){
  let fd;try{fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW)}catch(e){if(e.code==='ENOENT')return {rows:[],cases:new Map()};throw e}
  try{const s=fstatSync(fd);if(!s.isFile()||(s.mode&0o077)||s.size<1||s.size>2000000)throw Error('QL539_UNSAFE_JOURNAL');
   const raw=readFileSync(fd,'utf8');if(!raw.endsWith('\n'))throw Error('QL539_TRUNCATED_JOURNAL');
   const rows=raw.trimEnd().split('\n').map(JSON.parse),cases=new Map();if(rows.length>512)throw Error('QL539_CAPACITY');
   let last=null,at=0;for(const row of rows){if(!exact(row,['packet','recordedAtMs','previousDigest','digest'])||row.previousDigest!==last||row.recordedAtMs<at||row.digest!==hash({packet:row.packet,recordedAtMs:row.recordedAtMs,previousDigest:row.previousDigest}))throw Error('QL539_TAMPERED_JOURNAL');
    transition(cases,row.packet,row.recordedAtMs);last=row.digest;at=row.recordedAtMs;}
   return {rows,cases};
  }finally{closeSync(fd)}
 }
 function record(packet){
  let fd;try{fd=openSync(lock,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600)}catch{return hold('QL539_EXCLUSIVE_WRITER_REQUIRED')}
  try{const {rows,cases}=read(),at=now();if(rows.length>=512||!ms(at)||at<(rows.at(-1)?.recordedAtMs??0))return hold('QL539_CAPACITY_OR_CLOCK');
   const digest=hash(packet);if(rows.some(r=>hash(r.packet)===digest))return hold('QL539_REPLAY');
   transition(cases,packet,at);
   const base={packet,recordedAtMs:at,previousDigest:rows.at(-1)?.digest??null},row={...base,digest:hash(base)};
   const out=openSync(path,constants.O_WRONLY|constants.O_APPEND|constants.O_NOFOLLOW|(rows.length===0?constants.O_CREAT|constants.O_EXCL:0),0o600);
   try{writeFileSync(out,JSON.stringify(row)+'\n');fsyncSync(out)}finally{closeSync(out)}
   const dir=openSync(root,constants.O_RDONLY);try{fsyncSync(dir)}finally{closeSync(dir)}
   const saved=read();if(saved.rows.at(-1)?.digest!==row.digest)return hold('QL539_READBACK_MISMATCH');
   return {...hold('DURABLE_REVIEW_ONLY'),state:'RECORDED_REVIEW_ONLY',case:saved.cases.get(packet.payload.caseId)};
  }catch{return hold('QL539_INVALID_TRANSITION_OR_CUSTODY')}
  finally{closeSync(fd);try{unlinkSync(lock)}catch{}}
 }
 function list(){try{return {...hold('PRIVATE_WORKBENCH_READ_ONLY'),state:'PRIVATE_WORKBENCH_READ_ONLY',cases:[...read().cases.values()]}}catch{return hold('QL539_CUSTODY_UNAVAILABLE')}}
 return Object.freeze({record,list});
}
