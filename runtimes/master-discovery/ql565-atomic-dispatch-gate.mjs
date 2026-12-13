/** QL565 — private local transactional pre-dispatch reservation, NOT a send.
 * Reuses QL536 through QL554 and QL537 with a durable SQLite veto ledger.
 * Cross-system atomic dispatch requires an owning-source fencing protocol and
 * provider idempotency. This module cannot dispatch or release a reservation.
 */
import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,realpathSync} from 'node:fs';
import {isAbsolute,resolve,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
import {ql554ReviewSendPreference} from './ql554-self-service-preferences.mjs';
import {ql537ReviewQueuedNotice} from './ql537-notice-suppression.mjs';
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];
const G=['schema',...SC,'recordDigest','subjectDigest','businessObjectDigest','phase','permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const flags={canSend:false,dispatchEnabled:false,providerAttempted:false,fieldCertified:false,customerWrites:false};
const hold=reason=>({...flags,state:'HOLD',reason});
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k){if(!exact(p,['payload','signature'])||!exact(p.payload,G)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
const fresh=(p,t)=>ms(t)&&ms(p?.issuedAtMs)&&ms(p?.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
function safeFile(root){
 if(typeof root!=='string'||!isAbsolute(root))throw Error('ROOT');
 const r=resolve(root),st=lstatSync(r);
 if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(r)!==r||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw Error('ROOT');
 const path=join(r,'ql561-outbox.sqlite');
 for(const n of [path,path+'-journal',path+'-wal',path+'-shm']){
  const f=lstatSync(n,{throwIfNoEntry:false});if(!f){if(n===path)throw Error('MISSING_OUTBOX');continue}
  if(!f.isFile()||f.isSymbolicLink()||f.nlink!==1||(process.platform!=='win32'&&(f.mode&0o077)!==0))throw Error('FILE');
 }
 return path;
}
function tx(db,fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}}
function quietNow(q,t){if(q===null)return false;const parts=new Intl.DateTimeFormat('en-CA',{timeZone:q.timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(t));const n=Number(parts.find(x=>x.type==='hour').value)*60+Number(parts.find(x=>x.type==='minute').value);return q.startMinute<q.endMinute?n>=q.startMinute&&n<q.endMinute:n>=q.startMinute||n<q.endMinute}
const SQL=`CREATE TABLE IF NOT EXISTS ql565_suppression (
 id TEXT PRIMARY KEY,reason TEXT NOT NULL CHECK(reason IN ('CANCELLED','WITHDRAWN','FILLED','SUPERSEDED')),
 evidence_digest TEXT NOT NULL, recorded_at_ms INTEGER NOT NULL, digest TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS ql565_record_binding (
 record_digest TEXT PRIMARY KEY REFERENCES outbox(record_digest), subject_digest TEXT NOT NULL,business_digest TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS ql565_reservations (
 record_digest TEXT PRIMARY KEY REFERENCES outbox(record_digest),
 subject_digest TEXT NOT NULL,business_digest TEXT NOT NULL,consent_digest TEXT NOT NULL,
 preference_digest TEXT NOT NULL,notice_digest TEXT NOT NULL,grant_digest TEXT NOT NULL,
 recorded_at_ms INTEGER NOT NULL,expires_at_ms INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state='REVIEW_RESERVED_NO_DISPATCH')
) STRICT;`;
export function openQl565DispatchGate({root,scope,policy,consentPolicy,supervised=false,now=()=>Date.now()}={}){
 if(supervised!==true||!exact(scope,SC)||!['icamp','yw','devilndove','rosiedazzlers'].includes(scope.sourceApp)||!SC.slice(1).every(k=>hex(scope[k]))||!same(policy,scope,SC)||!same(consentPolicy,scope,['sourceApp','tenantDigest'])||policy.accessPin===policy.sourcePin||consentPolicy.sourcePin!==policy.sourcePin||consentPolicy.sourceRevision!==policy.sourceRevision)throw Error('QL565_SCOPE_REQUIRED');
 scope=Object.freeze({...scope});policy=Object.freeze({...policy});consentPolicy=Object.freeze({...consentPolicy});
 const access=pin(policy.accessPublicKeyPem,policy.accessPin);pin(policy.sourcePublicKeyPem,policy.sourcePin);
 const path=safeFile(root),scopeDigest=dig(scope),db=new DatabaseSync(path);let closed=false;
 function identity(c){
  const r=c.prepare('SELECT * FROM identity WHERE id=1').get();
  if(!r||r.scope_digest!==scopeDigest||r.access_pin!==policy.accessPin||r.source_pin!==policy.sourcePin)throw Error('QUEUE_SCOPE');
 }
 try{
  db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
  tx(db,()=>{identity(db);db.prepare('SELECT record_digest FROM ql562_receipts LIMIT 0').all();db.exec(SQL)});
 }catch{db.close();throw Error('QL565_OPEN_DENIED')}
 function read(fn){const c=new DatabaseSync(path,{readOnly:true});try{c.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF;');identity(c);return fn(c)}finally{c.close()}}
 function held(c,d){
  const r=c.prepare('SELECT * FROM outbox WHERE record_digest=?').get(d);
  if(!r||r.state!=='HELD_NO_DISPATCH'||r.purpose!=='CONTROLLED_TEST'||!hex(r.event_ref)||!ms(r.version)||!hex(r.content_digest)||!hex(r.idempotency_digest)||!['email','sms'].includes(r.channel)||dig({...scope,eventRef:r.event_ref,version:r.version,idempotencyDigest:r.idempotency_digest,contentDigest:r.content_digest,channel:r.channel,purpose:r.purpose})!==d)throw Error('HELD_RECORD_REQUIRED');
  return r;
 }
 function suppression(c,id){
  const r=c.prepare('SELECT * FROM ql565_suppression WHERE id=?').get(id);if(!r)return null;
  const row={id:r.id,reason:r.reason,evidenceDigest:r.evidence_digest,recordedAtMs:r.recorded_at_ms};
  if(!hex(row.evidenceDigest)||!ms(row.recordedAtMs)||r.digest!==dig(row))throw Error('SUPPRESSION_INTEGRITY');
  return {...row,digest:r.digest};
 }
 const ledger={read:id=>read(c=>suppression(c,id)),recordOnce:(id,reason,evidenceDigest,recordedAtMs)=>tx(db,()=>{
  identity(db);const prior=suppression(db,id);if(prior)return prior;
  const row={id,reason,evidenceDigest,recordedAtMs},digest=dig(row);
  db.prepare('INSERT INTO ql565_suppression VALUES(?,?,?,?,?)').run(id,reason,evidenceDigest,recordedAtMs,digest);return {...row,digest};
 })};
 function grantOK(g,t){return g.schema==='rosevear.comms.ql565.review-grant.v1'&&same(g,scope,SC)&&['recordDigest','subjectDigest','businessObjectDigest'].every(k=>hex(g[k]))&&['BEFORE_SEND','RETRY'].includes(g.phase)&&g.permission==='RESERVE_CONTROLLED_REVIEW_ONLY'&&g.customerDataIncluded===false&&g.authorityTransfer===false&&fresh(g,t)}
 async function review({grant,readCurrent,readPreferences,readNotice}={}){
  try{
   if(closed||!signed(grant,access)||!grantOK(grant.payload,now())||[readCurrent,readPreferences,readNotice].some(x=>typeof x!=='function'))return hold('SCOPED_REVIEW_GRANT_REQUIRED');
   grant=structuredClone(grant);
   const g=grant.payload,start=now();
   const row=tx(db,()=>{
    identity(db);if(!grantOK(g,start))throw Error('EXPIRED');
    const r=held(db,g.recordDigest),binding=db.prepare('SELECT * FROM ql565_record_binding WHERE record_digest=?').get(g.recordDigest);
    if(binding){if(binding.subject_digest!==g.subjectDigest||binding.business_digest!==g.businessObjectDigest)throw Error('IMMUTABLE_RECORD_BINDING')}
    else db.prepare('INSERT INTO ql565_record_binding VALUES(?,?,?)').run(g.recordDigest,g.subjectDigest,g.businessObjectDigest);
    return r;
   });
   const request={sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,subjectDigest:g.subjectDigest,channel:row.channel,purpose:'SERVICE',messageId:row.event_ref,messageVersion:row.version,contentDigest:row.content_digest};
   const job={sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,businessObjectDigest:g.businessObjectDigest,noticeId:row.event_ref,noticeVersion:row.version,contentDigest:row.content_digest};
   const noticeKey=dig([job.sourceApp,job.tenantDigest,job.businessObjectDigest,job.noticeId,job.noticeVersion]);
   let notice,consent,pref;
   const capture=(fn,save)=>async input=>{const p=structuredClone(await fn(input));save(p);return p};
   const n=await ql537ReviewQueuedNotice({job,policy,sourcePublicKeyPem:policy.sourcePublicKeyPem,ledger,readCurrent:capture(readNotice,p=>notice=p),now});
   if(n.state!=='CURRENT_NOTICE_REVIEW_ONLY')return hold(n.reason??'NOTICE_SUPPRESSED');
   const result=await ql554ReviewSendPreference({scope:{sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,brandDigest:scope.brandDigest,subjectDigest:g.subjectDigest},policy,request,phase:g.phase,consentPolicy,readCurrent:capture(readCurrent,p=>consent=p),readPreferences:capture(readPreferences,p=>pref=p),now});
   if(result.state!=='SOURCE_PREFERENCE_PRECHECK_ONLY')return hold(result.reason??'CONSENT_OR_PREFERENCE_DENIED');
   const expires=Math.min(g.expiresAtMs,notice.payload.expiresAtMs,consent.payload.expiresAtMs,consent.payload.consentExpiresAtMs,pref.payload.expiresAtMs);
   if(dig(consent)!==result.consentEvidenceDigest||dig(pref)!==result.evidenceDigest)return hold('EVIDENCE_MISMATCH');
   tx(db,()=>{
    const t=now();identity(db);held(db,g.recordDigest);
    if(t<start||!grantOK(g,t)||![notice.payload,consent.payload,pref.payload].every(p=>fresh(p,t))||!ms(expires)||expires<=t||quietNow(pref.payload.quiet,t)||suppression(db,noticeKey))throw Error('EXPIRED_OR_SUPPRESSED');
    if(db.prepare('SELECT 1 FROM outbox WHERE event_ref=? AND version>?').get(row.event_ref,row.version))throw Error('SUPERSEDED');
    if(db.prepare('SELECT 1 FROM ql562_receipts WHERE record_digest=?').get(g.recordDigest))throw Error('PRIOR_RECEIPT');
    if(db.prepare('SELECT 1 FROM ql565_reservations WHERE record_digest=?').get(g.recordDigest))throw Error('PRIOR_RESERVATION_RECONCILE');
    // A retry must have a separately verified definitive not-accepted outcome.
    // QL566 will provide that ledger; no retry reservation is issued here.
    if(g.phase!=='BEFORE_SEND')throw Error('RETRY_RECONCILIATION_REQUIRED');
    db.prepare('INSERT INTO ql565_reservations VALUES(?,?,?,?,?,?,?,?,?,?)').run(g.recordDigest,g.subjectDigest,g.businessObjectDigest,dig(consent),dig(pref),dig(notice),dig(grant),t,expires,'REVIEW_RESERVED_NO_DISPATCH');
   });
   const committed=read(c=>c.prepare('SELECT * FROM ql565_reservations WHERE record_digest=?').get(g.recordDigest));
   if(!committed||committed.grant_digest!==dig(grant)||committed.consent_digest!==dig(consent)||committed.preference_digest!==dig(pref)||committed.notice_digest!==dig(notice)||committed.state!=='REVIEW_RESERVED_NO_DISPATCH')return hold('COMMIT_READBACK_DENIED');
   return {...flags,state:'DURABLE_REVIEW_RESERVED_NO_DISPATCH',recordDigest:g.recordDigest,committedReadback:true,expiresAtMs:expires};
  }catch{return hold('TRANSACTION_VETO_OR_RECONCILIATION_REQUIRED')}
 }
 return Object.freeze({review,close(){if(!closed){closed=true;db.close()}}});
}
