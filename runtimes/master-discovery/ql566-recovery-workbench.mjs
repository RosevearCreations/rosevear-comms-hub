/** QL566 — durable controlled recovery workbench, no sender or automatic retry.
 * Only independently enrolled private adapters may provide signed observations.
 * QL565 reservations are review-only: external attempt assertions are not proof
 * that a message was actually sent. Ambiguous outcomes never release a retry.
 */
import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,realpathSync} from 'node:fs';
import {resolve,isAbsolute,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
import {ql538ReviewFailover} from './ql538-provider-failover.mjs';
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];
const G=['schema',...SC,'recordDigest','recipientDigest','permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const O=['schema','intentDigest','providerId','channel','attempt','attemptDigest','outcome','receiptDigest','observedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const flags={canSend:false,dispatchEnabled:false,providerAttempted:false,fieldCertified:false,customerWrites:false};
const hold=reason=>({...flags,state:'HOLD',reason});
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
const fresh=(p,t,max=30000)=>ms(t)&&ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=max;
function safeFile(root){
 if(typeof root!=='string'||!isAbsolute(root))throw Error('ROOT');
 const r=resolve(root),st=lstatSync(r);
 if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(r)!==r||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw Error('ROOT');
 const p=join(r,'ql561-outbox.sqlite');
 for(const n of [p,p+'-journal',p+'-wal',p+'-shm']){const f=lstatSync(n,{throwIfNoEntry:false});if(!f){if(n===p)throw Error('MISSING_OUTBOX');continue}if(!f.isFile()||f.isSymbolicLink()||f.nlink!==1||(process.platform!=='win32'&&(f.mode&0o077)!==0))throw Error('FILE')}
 return p;
}
function tx(db,fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}}
const SQL=`CREATE TABLE IF NOT EXISTS ql566_policy (id INTEGER PRIMARY KEY CHECK(id=1),policy_digest TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ql566_outcomes (
 record_digest TEXT PRIMARY KEY REFERENCES outbox(record_digest), recipient_digest TEXT NOT NULL,
 intent_digest TEXT NOT NULL, attempt_digest TEXT NOT NULL UNIQUE, receipt_digest TEXT NOT NULL UNIQUE,
 packet_digest TEXT NOT NULL UNIQUE, packet_json TEXT NOT NULL, observed_at_ms INTEGER NOT NULL,
 retry_at_ms INTEGER, state TEXT NOT NULL CHECK(state IN ('RETRY_REVIEW_DUE','DEAD_LETTER_AMBIGUOUS','DEAD_LETTER_EXHAUSTED','RECEIPT_FOUND')),
 grant_digest TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS ql566_recovery_reviews (
 record_digest TEXT PRIMARY KEY REFERENCES ql566_outcomes(record_digest), outcome_digest TEXT NOT NULL,
 route_id TEXT NOT NULL, evidence_digest TEXT NOT NULL, grant_digest TEXT NOT NULL, reviewed_at_ms INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state='ALTERNATE_ROUTE_REVIEW_ONLY')
) STRICT;`;
export function openQl566RecoveryWorkbench({root,scope,policy,supervised=false,now=()=>Date.now()}={}){
 if(supervised!==true||!exact(scope,SC)||!['icamp','yw','devilndove','rosiedazzlers'].includes(scope.sourceApp)||!SC.slice(1).every(k=>hex(scope[k]))||!same(policy,scope,SC)||!Array.isArray(policy.routes)||policy.routes.length<1||policy.routes.length>3||!Number.isSafeInteger(policy.maxAttempts)||policy.maxAttempts<1||policy.maxAttempts>4)throw Error('QL566_SCOPE_REQUIRED');
 scope=Object.freeze({...scope});policy=Object.freeze({...policy,routes:Object.freeze(policy.routes.map(r=>Object.freeze({...r})))});
 if(policy.routes.some(r=>!exact(r,['id','channel','pin','publicKeyPem'])||typeof r.id!=='string'||!/^[A-Za-z0-9_-]{8,96}$/.test(r.id)||!['email','sms'].includes(r.channel))||new Set(policy.routes.map(r=>r.id)).size!==policy.routes.length||new Set([policy.accessPin,policy.sourcePin,...policy.routes.map(r=>r.pin)]).size!==policy.routes.length+2)throw Error('ROUTE_POLICY');
 const access=pin(policy.accessPublicKeyPem,policy.accessPin);pin(policy.sourcePublicKeyPem,policy.sourcePin);
 const keys=policy.routes.map(r=>pin(r.publicKeyPem,r.pin)),scopeDigest=dig(scope),pd=dig({accessPin:policy.accessPin,sourcePin:policy.sourcePin,maxAttempts:policy.maxAttempts,routes:policy.routes.map(({id,channel,pin})=>({id,channel,pin}))}),path=safeFile(root),db=new DatabaseSync(path);let closed=false;
 function identity(c,requirePolicy=true){const r=c.prepare('SELECT * FROM identity WHERE id=1').get();if(!r||r.scope_digest!==scopeDigest||r.access_pin!==policy.accessPin||r.source_pin!==policy.sourcePin)throw Error('QUEUE_SCOPE');if(c.prepare('SELECT provider_pin FROM ql562_provider_identity WHERE id=1').get()?.provider_pin!==policy.routes[0].pin)throw Error('ORIGINAL_PROVIDER_SCOPE');if(requirePolicy&&c.prepare('SELECT policy_digest FROM ql566_policy WHERE id=1').get()?.policy_digest!==pd)throw Error('POLICY_CHANGED')}
 try{db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');tx(db,()=>{identity(db,false);db.prepare('SELECT record_digest FROM ql565_reservations LIMIT 0').all();db.exec(SQL);if(!db.prepare('SELECT id FROM ql566_policy WHERE id=1').get()){if(db.prepare('SELECT count(*) AS n FROM ql566_outcomes').get().n||db.prepare('SELECT count(*) AS n FROM ql566_recovery_reviews').get().n)throw Error('ORPHAN');db.prepare('INSERT INTO ql566_policy VALUES(1,?)').run(pd)}identity(db)})}catch{db.close();throw Error('QL566_OPEN_DENIED')}
 function read(fn){if(closed)throw Error('CLOSED');const c=new DatabaseSync(path,{readOnly:true});try{c.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF;');identity(c);return fn(c)}finally{c.close()}}
 function grantOK(g,permission,t){return g.schema==='rosevear.comms.ql566.recovery-grant.v1'&&same(g,scope,SC)&&hex(g.recordDigest)&&hex(g.recipientDigest)&&g.permission===permission&&g.customerDataIncluded===false&&g.authorityTransfer===false&&fresh(g,t)}
 function context(c,g){
  const r=c.prepare('SELECT * FROM outbox WHERE record_digest=?').get(g.recordDigest),res=c.prepare('SELECT * FROM ql565_reservations WHERE record_digest=?').get(g.recordDigest);
  if(!r||!res||r.state!=='HELD_NO_DISPATCH'||r.purpose!=='CONTROLLED_TEST'||res.state!=='REVIEW_RESERVED_NO_DISPATCH'||!ms(res.recorded_at_ms)||!hex(res.grant_digest)||res.subject_digest!==g.recipientDigest||r.channel!==policy.routes[0].channel||dig({...scope,eventRef:r.event_ref,version:r.version,idempotencyDigest:r.idempotency_digest,contentDigest:r.content_digest,channel:r.channel,purpose:r.purpose})!==g.recordDigest)throw Error('RESERVATION_SCOPE');
  const job={sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,noticeDigest:g.recordDigest,recipientDigest:g.recipientDigest,version:r.version,contentDigest:r.content_digest};
  return {r,res,job,intentDigest:dig(job),attemptDigest:dig({recordDigest:g.recordDigest,reservationGrantDigest:res.grant_digest,providerId:policy.routes[0].id,attempt:1})};
 }
 function receiptExists(c,g){return !!c.prepare('SELECT 1 FROM ql562_receipts WHERE record_digest=?').get(g.recordDigest)}
 function validateOutcome(packet,x,t,requireFresh=true){
  const p=packet?.payload,route=policy.routes[0];
  if(!signed(packet,keys[0],O)||p.schema!=='rosevear.comms.ql538.provider-outcome.v1'||p.intentDigest!==x.intentDigest||p.providerId!==route.id||p.channel!==route.channel||p.attempt!==1||p.attemptDigest!==x.attemptDigest||!hex(p.receiptDigest)||!ms(p.observedAtMs)||p.observedAtMs<x.res.recorded_at_ms||p.observedAtMs>t||!ms(p.expiresAtMs)||p.expiresAtMs<=p.observedAtMs||p.expiresAtMs-p.observedAtMs>120000||(requireFresh&&p.expiresAtMs<=t)||!['DEFINITIVELY_NOT_ACCEPTED','AMBIGUOUS','ACCEPTED','DELIVERED'].includes(p.outcome)||p.customerDataIncluded!==false||p.authorityTransfer!==false)throw Error('OUTCOME_INVALID');
  return p;
 }
 function stored(c,g,t){
  const x=context(c,g),row=c.prepare('SELECT * FROM ql566_outcomes WHERE record_digest=?').get(g.recordDigest);
  if(!row||row.recipient_digest!==g.recipientDigest||row.intent_digest!==x.intentDigest||row.attempt_digest!==x.attemptDigest||row.packet_json.length>4096)throw Error('OUTCOME_MISSING');
  const packet=JSON.parse(row.packet_json),p=validateOutcome(packet,x,t,false);
  const state=p.outcome==='AMBIGUOUS'?'DEAD_LETTER_AMBIGUOUS':p.outcome==='ACCEPTED'||p.outcome==='DELIVERED'?'RECEIPT_FOUND':policy.maxAttempts<2||!policy.routes.slice(1).some(r=>r.channel===x.r.channel)?'DEAD_LETTER_EXHAUSTED':'RETRY_REVIEW_DUE';
  if(row.packet_digest!==dig(packet)||row.receipt_digest!==p.receiptDigest||row.observed_at_ms!==p.observedAtMs||row.state!==state||row.retry_at_ms!==(state==='RETRY_REVIEW_DUE'?p.observedAtMs+1000:null))throw Error('OUTCOME_INTEGRITY');
  return {x,row,packet,p};
 }
 function recordOutcome({grant,packet}={}){
  try{
   if(closed||!signed(grant,access,G)||!grantOK(grant.payload,'RECORD_PROVIDER_OUTCOME_ONLY',now()))return hold('SIGNED_OUTCOME_GRANT_REQUIRED');
   const g=grant.payload;
   const result=tx(db,()=>{const t=now();identity(db);if(!grantOK(g,'RECORD_PROVIDER_OUTCOME_ONLY',t))throw Error('EXPIRED');const x=context(db,g),p=validateOutcome(packet,x,t),d=dig(packet);
    const prior=db.prepare('SELECT packet_digest FROM ql566_outcomes WHERE record_digest=?').get(g.recordDigest);
    if(prior){if(prior.packet_digest!==d)throw Error('OUTCOME_CONFLICT');return 'DUPLICATE'}
    const state=p.outcome==='AMBIGUOUS'?'DEAD_LETTER_AMBIGUOUS':p.outcome==='ACCEPTED'||p.outcome==='DELIVERED'?'RECEIPT_FOUND':policy.maxAttempts<2||!policy.routes.slice(1).some(r=>r.channel===x.r.channel)?'DEAD_LETTER_EXHAUSTED':'RETRY_REVIEW_DUE';
    if(receiptExists(db,g)&&state!=='RECEIPT_FOUND')throw Error('RECEIPT_EXISTS');
    db.prepare('INSERT INTO ql566_outcomes VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(g.recordDigest,g.recipientDigest,x.intentDigest,x.attemptDigest,p.receiptDigest,d,canonicalize(packet),p.observedAtMs,state==='RETRY_REVIEW_DUE'?p.observedAtMs+1000:null,state,dig(grant));return 'RECORDED';
   });
   const s=read(c=>stored(c,g,now()));
   return {...flags,state:s.row.state,duplicate:result==='DUPLICATE',retryAtMs:s.row.retry_at_ms,committedReadback:true};
  }catch{return hold('OUTCOME_COMMIT_OR_RECONCILIATION_DENIED')}
 }
 function status({grant}={}){
  try{if(!signed(grant,access,G)||!grantOK(grant.payload,'READ_RECOVERY_STATUS_ONLY',now()))return hold('SIGNED_STATUS_REQUIRED');const g=grant.payload;
   return read(c=>{const s=stored(c,g,now()),review=c.prepare('SELECT * FROM ql566_recovery_reviews WHERE record_digest=?').get(g.recordDigest);
    return {...flags,state:receiptExists(c,g)?'RECEIPT_FOUND':s.row.state,retryAtMs:s.row.retry_at_ms,reviewRecorded:!!review,committedReadback:true}});
  }catch{return hold('STATUS_UNAVAILABLE')}
 }
 async function reviewRecovery({grant,readSource}={}){
  try{
   if(!signed(grant,access,G)||!grantOK(grant.payload,'REVIEW_ALTERNATE_ROUTE_ONLY',now())||typeof readSource!=='function')return hold('SIGNED_RECOVERY_GRANT_REQUIRED');
   grant=structuredClone(grant);const g=grant.payload,start=now();
   const s=read(c=>{if(receiptExists(c,g))throw Error('RECEIPT_EXISTS');return stored(c,g,start)});
   if(s.row.state!=='RETRY_REVIEW_DUE'||start<s.row.retry_at_ms||s.p.expiresAtMs<=start)return hold('NOT_DUE_OR_RECONCILIATION_REQUIRED');
   let evidence;
   const result=await ql538ReviewFailover({job:s.x.job,policy:{...policy,routes:policy.routes.filter(r=>r.channel===s.x.r.channel)},readAttempts:async()=>[{intentDigest:s.x.intentDigest,providerId:s.p.providerId,channel:s.p.channel,attempt:1,attemptDigest:s.x.attemptDigest,startedAtMs:s.x.res.recorded_at_ms,outcomePacket:s.packet}],readSource:async input=>{evidence=structuredClone(await readSource(input));return evidence},now});
   if(result.state!=='APPROVED_ROUTE_REVIEW_ONLY')return hold(result.reason??'ROUTE_REVIEW_DENIED');
   tx(db,()=>{const t=now();identity(db);const x=stored(db,g,t);
    if(t<start||!grantOK(g,'REVIEW_ALTERNATE_ROUTE_ONLY',t)||x.row.packet_digest!==s.row.packet_digest||x.p.expiresAtMs<=t||!fresh(evidence?.payload,t)||receiptExists(db,g)||db.prepare('SELECT 1 FROM outbox WHERE event_ref=? AND version>?').get(x.x.r.event_ref,x.x.r.version)||db.prepare('SELECT 1 FROM ql565_suppression WHERE id=?').get(dig([scope.sourceApp,scope.tenantDigest,x.x.res.business_digest,x.x.r.event_ref,x.x.r.version])))throw Error('VETO');
    db.prepare('INSERT INTO ql566_recovery_reviews VALUES(?,?,?,?,?,?,?)').run(g.recordDigest,x.row.packet_digest,result.providerId,dig(evidence),dig(grant),t,'ALTERNATE_ROUTE_REVIEW_ONLY');
   });
   const row=read(c=>c.prepare('SELECT * FROM ql566_recovery_reviews WHERE record_digest=?').get(g.recordDigest));
   if(!row||row.outcome_digest!==s.row.packet_digest||row.route_id!==result.providerId||row.evidence_digest!==dig(evidence)||row.grant_digest!==dig(grant))throw Error('READBACK');
   return {...flags,state:'DURABLE_ALTERNATE_ROUTE_REVIEW_ONLY',providerId:result.providerId,committedReadback:true};
  }catch{return hold('RECOVERY_REVIEW_TRANSACTION_DENIED')}
 }
 return Object.freeze({recordOutcome,status,reviewRecovery,close(){if(!closed){closed=true;db.close()}}});
}
