/** QL556 — signed, read-only continuity reconciliation. Never restores or sends.
 * Trusted private adapters supply separately enrolled evidence. Unknown receipt
 * state is not permission to retry. Even a reviewed candidate requires a new
 * source consent/version check and atomic provider idempotency at actual dispatch.
 */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];
const REQ=['schema',...SC,'drillRef','mode','backupDigest','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const BACK=['schema',...SC,'backupRef','sourceRevision','capturedAtMs','checkpoint','rows','customerDataIncluded','authorityTransfer'];
const LEDGER=['schema',...SC,'drillRef','backupDigest','challenge','sourceRevision','checkpoint','coverage','rows','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const WIT=['schema',...SC,'drillRef','challenge','planDigest','mode','decision','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const ROW=['eventRef','version','contentDigest','idempotencyDigest','state','receiptDigest','sequence'];
const STATES=['UNSENT','IN_FLIGHT','DELIVERED','CANCELLED','FAILED','UNKNOWN'];
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const ms=x=>nat(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
const flags={canSend:false,canRestore:false,canReplay:false,customerWrites:false,fieldCertified:false,actualRtoMs:null,actualRpoMs:null};
const hold=reason=>({...flags,state:'HOLD',reason,plan:null});
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
async function bounded(fn,input){let timer;return await Promise.race([Promise.resolve().then(()=>fn(input)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer))}
function validRows(rows,checkpoint){
 if(!Array.isArray(rows)||rows.length>1000||!nat(checkpoint))return false;
 const refs=new Set(),keys=new Set(),receipts=new Set(),seq=new Set();
 for(const r of rows){
  if(!exact(r,ROW)||!hex(r.eventRef)||!ms(r.version)||!hex(r.contentDigest)||!hex(r.idempotencyDigest)||!STATES.includes(r.state)||!ms(r.sequence)||r.sequence>checkpoint||refs.has(r.eventRef)||keys.has(r.idempotencyDigest)||seq.has(r.sequence))return false;
  if(r.state==='DELIVERED'){if(!hex(r.receiptDigest)||receipts.has(r.receiptDigest))return false;receipts.add(r.receiptDigest)}
  else if(r.receiptDigest!==null)return false;
  refs.add(r.eventRef);keys.add(r.idempotencyDigest);seq.add(r.sequence);
 }
 return true;
}
function reconcile(b,l){
 const before=new Map(b.rows.map(r=>[r.eventRef,r])),after=new Map(l.rows.map(r=>[r.eventRef,r]));
 const priorKeys=new Map(b.rows.map(r=>[r.idempotencyDigest,r.eventRef])),priorReceipts=new Map(b.rows.filter(r=>r.receiptDigest!==null).map(r=>[r.receiptDigest,r.eventRef]));
 for(const r of l.rows)if((priorKeys.has(r.idempotencyDigest)&&priorKeys.get(r.idempotencyDigest)!==r.eventRef)||(r.receiptDigest!==null&&priorReceipts.has(r.receiptDigest)&&priorReceipts.get(r.receiptDigest)!==r.eventRef))throw Error('CROSS_EVENT_RECEIPT_OR_KEY_CONFLICT');
 const plan=[];
 for(const old of b.rows){
  const current=after.get(old.eventRef);
  if(!current){plan.push({eventRef:old.eventRef,action:'HOLD_MISSING_COMMITTED_READBACK'});continue}
  if(current.version<old.version||current.sequence<old.sequence||(current.version===old.version&&!same(current,old,['contentDigest','idempotencyDigest']))||(current.version>old.version&&current.idempotencyDigest===old.idempotencyDigest)||(old.state==='DELIVERED'&&(!same(current,old,['version','contentDigest','idempotencyDigest','receiptDigest','state'])))||(old.state==='CANCELLED'&&current.state!=='CANCELLED'))throw Error('IMMUTABLE_CONFLICT');
  const action=current.state==='DELIVERED'?'PRESERVE_RECEIPT_NO_RESEND':current.state==='CANCELLED'?'SUPPRESS_CANCELLED':current.version>old.version?'HOLD_SUPERSEDED_BACKUP':current.state==='UNSENT'&&old.state==='UNSENT'?'REVIEW_UNSENT_NO_DISPATCH':'HOLD_UNCERTAIN_PROVIDER_STATE';
  plan.push({eventRef:old.eventRef,action});
 }
 for(const current of l.rows)if(!before.has(current.eventRef))plan.push({eventRef:current.eventRef,action:current.state==='DELIVERED'?'PRESERVE_RECEIPT_NO_RESEND':current.state==='CANCELLED'?'SUPPRESS_CANCELLED':'HOLD_POST_BACKUP_RECORD'});
 return plan.sort((a,b)=>a.eventRef.localeCompare(b.eventRef));
}
export async function ql556ReviewContinuity({scope,policy,authorization,backup,readCommitted,reviewPlan,now=()=>Date.now()}={}){
 try{
  if(!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!SC.slice(1).every(k=>hex(scope[k]))||!same(policy,scope,SC)||! /^[a-f0-9]{40}$/.test(policy.sourceRevision??'')||!ms(policy.maximumBackupAgeMs)||policy.maximumBackupAgeMs>86400000||typeof readCommitted!=='function'||typeof reviewPlan!=='function')return hold('EXACT_RECOVERY_SCOPE_REQUIRED');
  const roles=['access','backup','ledger','witness'];if(new Set(roles.map(k=>policy[k+'Pin'])).size!==roles.length)return hold('INDEPENDENT_RECOVERY_AUTHORITIES_REQUIRED');
  const keys=Object.fromEntries(roles.map(k=>[k,pin(policy[k+'PublicKeyPem'],policy[k+'Pin'])])),start=now();
  if(!ms(start)||!signed(authorization,keys.access,REQ)||!signed(backup,keys.backup,BACK))return hold('SIGNED_BACKUP_AND_AUTHORIZATION_REQUIRED');
  const g=authorization.payload,b=backup.payload,backupDigest=dig(backup);
  if(g.schema!=='rosevear.comms.ql556.drill-grant.v1'||!same(g,scope,SC)||!hex(g.drillRef)||g.mode!=='ISOLATED_READ_ONLY_DRILL'||g.backupDigest!==backupDigest||!fresh(g,start)||!privacy(g)||b.schema!=='rosevear.comms.ql556.backup.v1'||!same(b,scope,SC)||!privacy(b)||!hex(b.backupRef)||b.sourceRevision!==policy.sourceRevision||!ms(b.capturedAtMs)||b.capturedAtMs>start||start-b.capturedAtMs>policy.maximumBackupAgeMs||!validRows(b.rows,b.checkpoint))return hold('BACKUP_SCOPE_OR_FRESHNESS_DENIED');
  const challenge=randomBytes(32).toString('hex'),packet=await bounded(readCommitted,{...scope,drillRef:g.drillRef,backupDigest,challenge}),end=now(),l=packet?.payload;
  if(!ms(end)||end<start||end-start>5000||!fresh(g,end)||!signed(packet,keys.ledger,LEDGER)||l.schema!=='rosevear.comms.ql556.committed-ledger.v1'||!same(l,scope,SC)||l.drillRef!==g.drillRef||l.backupDigest!==backupDigest||l.challenge!==challenge||l.sourceRevision!==policy.sourceRevision||!fresh(l,end)||l.issuedAtMs<start||!privacy(l)||l.coverage!=='COMPLETE_SCOPED_LEDGER'||!nat(l.checkpoint)||l.checkpoint<b.checkpoint||!validRows(l.rows,l.checkpoint))return hold('COMPLETE_FRESH_COMMITTED_LEDGER_REQUIRED');
  const plan=reconcile(b,l),expiry=Math.min(g.expiresAtMs,l.expiresAtMs),planDigest=dig({...scope,drillRef:g.drillRef,backupDigest,ledgerDigest:dig(packet),plan});
  const reviewStart=now(),reviewChallenge=randomBytes(32).toString('hex');if(reviewStart>=expiry)return hold('PLAN_EXPIRED');
  const receipt=await bounded(reviewPlan,{...scope,drillRef:g.drillRef,plan:structuredClone(plan),planDigest,challenge:reviewChallenge}),last=now(),w=receipt?.payload;
  if(!ms(last)||last<reviewStart||last-reviewStart>5000||last>=expiry||!signed(receipt,keys.witness,WIT)||w.schema!=='rosevear.comms.ql556.plan-review.v1'||!same(w,scope,SC)||w.drillRef!==g.drillRef||w.challenge!==reviewChallenge||w.planDigest!==planDigest||w.mode!==g.mode||w.decision!=='REVIEWED_PLAN_ONLY'||!fresh(w,last)||w.issuedAtMs<reviewStart||!privacy(w))return hold('INDEPENDENT_PLAN_REVIEW_REQUIRED');
  return {...flags,state:'CONTINUITY_PLAN_REVIEW_ONLY',plan,planDigest,backupAgeMsAtReview:last-b.capturedAtMs,checkpointGap:l.checkpoint-b.checkpoint,unresolved:plan.filter(x=>x.action.startsWith('HOLD_')).length,reviewRequired:plan.filter(x=>x.action==='REVIEW_UNSENT_NO_DISPATCH').length,backupEvidenceDigest:backupDigest,ledgerEvidenceDigest:dig(packet),witnessEvidenceDigest:dig(receipt),expiresAtMs:Math.min(expiry,w.expiresAtMs)};
 }catch{return hold('RECOVERY_EVIDENCE_CONFLICT_OR_UNAVAILABLE')}
}

import {DatabaseSync} from 'node:sqlite';
import {performance} from 'node:perf_hooks';

// Reconstruct only the non-sensitive, verified metadata in a fresh memory
// database. There is deliberately no disk destination or dispatch adapter.
export async function ql580RestoreDrill({scope,policy,authorization,backup,readCommitted,reviewPlan,now=Date.now}={}){
 const started=performance.now();
 let db,ledger,witness;
 try{
  ({scope,policy,authorization,backup}=structuredClone({scope,policy,authorization,backup}));
  const start=now();
  const reviewed=await ql556ReviewContinuity({scope,policy,authorization,backup,now,
   readCommitted:async x=>ledger=structuredClone(await readCommitted(structuredClone(x))),
   reviewPlan:async x=>witness=structuredClone(await reviewPlan(structuredClone(x)))});
  if(reviewed.state!=='CONTINUITY_PLAN_REVIEW_ONLY')return reviewed;
  const b=backup.payload,l=ledger.payload;
  db=new DatabaseSync(':memory:');
  db.exec(`PRAGMA trusted_schema=OFF;
   CREATE TABLE restored(eventRef TEXT PRIMARY KEY,version INTEGER NOT NULL,contentDigest TEXT NOT NULL,
    idempotencyDigest TEXT UNIQUE NOT NULL,state TEXT NOT NULL,receiptDigest TEXT UNIQUE,
    sequence INTEGER UNIQUE NOT NULL) STRICT;
   CREATE TABLE attempts(idempotencyDigest TEXT PRIMARY KEY, disposition TEXT NOT NULL) STRICT;
   BEGIN;`);
  const insert=db.prepare('INSERT INTO restored VALUES(?,?,?,?,?,?,?)');
  for(const row of b.rows)insert.run(...ROW.map(k=>row[k]));
  const restoreMs=performance.now()-started;
  const restored=db.prepare('SELECT * FROM restored ORDER BY sequence').all().map(r=>({...r}));
  if(dig(restored)!==dig([...b.rows].sort((x,y)=>x.sequence-y.sequence)))throw Error('restore');
  const plan=reconcile({...b,rows:restored},l);
  if(dig(plan)!==dig(reviewed.plan))throw Error('plan');
  const decisions=new Map(plan.map(x=>[x.eventRef,x.action]));
  const write=db.prepare('INSERT INTO attempts VALUES(?,?) ON CONFLICT DO NOTHING');
  const rows=new Map([...restored,...l.rows].map(r=>[r.eventRef,r]));
  for(const r of rows.values())if(write.run(r.idempotencyDigest,decisions.get(r.eventRef)).changes!==1)throw Error('collision');
  db.exec('COMMIT');
  for(const r of rows.values())if(write.run(r.idempotencyDigest,decisions.get(r.eventRef)).changes)throw Error('duplicate');
  db.exec('PRAGMA query_only=ON');
  const end=now();
  if(!ms(start)||!ms(end)||end<start||end>=Math.min(authorization.payload.expiresAtMs,
    l.expiresAtMs,witness.payload.expiresAtMs)||b.capturedAtMs>start)throw Error('expired');
  return {...reviewed,state:'ISOLATED_RESTORE_RECONCILED',restoredCount:restored.length,
    reconciledCount:rows.size,duplicateClaimsBlocked:rows.size,dispatchCount:0,
    drillElapsedMs:performance.now()-started,restoreThroughInsertMs:restoreMs,
    snapshotAgeAtStartMs:start-b.capturedAtMs};
 }catch{return hold('ISOLATED_RESTORE_FAILED')}
 finally{db?.close()}
}
