/** QL561 — isolated private metadata outbox, deliberately no dispatcher.
 * Trusted supervisor supplies an existing protected directory and independently
 * enrolled public pins. No real customer message body, recipient or credentials.
 * SQLite commits are verified via a separate connection. No automatic retry.
 */
import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,realpathSync,openSync,closeSync,constants} from 'node:fs';
import {isAbsolute,resolve,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];
const GR=['schema',...SC,'grantRef','permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const INT=['schema',...SC,'grantDigest','eventRef','version','idempotencyDigest','contentDigest','channel','purpose','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const flags={canSend:false,dispatchEnabled:false,providerAuthorized:false,fieldCertified:false,customerWrites:false};
const hold=reason=>({...flags,state:'HOLD',reason});
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=60000;
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
const SQL=`
CREATE TABLE IF NOT EXISTS identity (id INTEGER PRIMARY KEY CHECK(id=1), scope_digest TEXT NOT NULL, access_pin TEXT NOT NULL, source_pin TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS outbox (
 event_ref TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
 idempotency_digest TEXT NOT NULL UNIQUE, content_digest TEXT NOT NULL,
 channel TEXT NOT NULL CHECK(channel IN ('email','sms')),
 purpose TEXT NOT NULL CHECK(purpose='CONTROLLED_TEST'),
 record_digest TEXT NOT NULL UNIQUE, source_evidence_digest TEXT NOT NULL,
 grant_evidence_digest TEXT NOT NULL, queued_at_ms INTEGER NOT NULL CHECK(queued_at_ms>0),
 state TEXT NOT NULL CHECK(state='HELD_NO_DISPATCH'),
 PRIMARY KEY(event_ref,version)
) STRICT;
`;
function safeFile(root){
 if(typeof root!=='string'||!isAbsolute(root))throw Error('PRIVATE_ROOT');
 const resolved=resolve(root),st=lstatSync(resolved);
 if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(resolved)!==resolved||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw Error('PRIVATE_ROOT');
 // Windows ACL custody is a trusted supervisor prerequisite, not inferred from mode.
 const path=join(resolved,'ql561-outbox.sqlite');
 if(!lstatSync(path,{throwIfNoEntry:false})){
  try{const fd=openSync(path,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY,0o600);closeSync(fd)}catch(e){if(e.code!=='EEXIST')throw e}
 }
 for(const name of [path,path+'-journal',path+'-wal',path+'-shm']){
  const s=lstatSync(name,{throwIfNoEntry:false});if(!s)continue;if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||(process.platform!=='win32'&&(s.mode&0o077)!==0))throw Error('PRIVATE_FILE');
 }
 return path;
}
function tx(db,fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}}
function identity(db,expected,accessPin,sourcePin){
 const row=db.prepare('SELECT scope_digest,access_pin,source_pin FROM identity WHERE id=1').get();
 if(!row||row.scope_digest!==expected||row.access_pin!==accessPin||row.source_pin!==sourcePin)throw Error('QUEUE_IDENTITY_MISMATCH');
}
function recordIdentity(p){return {eventRef:p.eventRef,version:p.version,idempotencyDigest:p.idempotencyDigest,contentDigest:p.contentDigest,channel:p.channel,purpose:p.purpose}}
function validateRow(row,scope){
 if(!row||!hex(row.event_ref)||!ms(row.version)||!hex(row.idempotency_digest)||!hex(row.content_digest)||!['email','sms'].includes(row.channel)||row.purpose!=='CONTROLLED_TEST'||!hex(row.source_evidence_digest)||!hex(row.grant_evidence_digest)||!ms(row.queued_at_ms)||row.state!=='HELD_NO_DISPATCH')throw Error('ROW_INTEGRITY');
 const d=dig({...scope,...recordIdentity({eventRef:row.event_ref,version:row.version,idempotencyDigest:row.idempotency_digest,contentDigest:row.content_digest,channel:row.channel,purpose:row.purpose})});
 if(d!==row.record_digest)throw Error('ROW_DIGEST');
 return row;
}
export function openQl561PrivateOutbox({root,scope,policy,supervised=false,now=()=>Date.now()}={}){
 if(supervised!==true||!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!SC.slice(1).every(k=>hex(scope[k]))||!same(policy,scope,SC)||policy.accessPin===policy.sourcePin||!ms(policy.capacity)||policy.capacity>1000)throw Error('QL561_SCOPED_PRIVATE_SUPERVISOR_REQUIRED');
 scope=Object.freeze({...scope});policy=Object.freeze({...policy});
 const access=pin(policy.accessPublicKeyPem,policy.accessPin),source=pin(policy.sourcePublicKeyPem,policy.sourcePin),scopeDigest=dig(scope),path=safeFile(root);
 const db=new DatabaseSync(path);
 let closed=false;
 try{
 db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
 tx(db,()=>{db.exec(SQL);const row=db.prepare('SELECT id FROM identity WHERE id=1').get();if(!row){if(db.prepare('SELECT count(*) AS n FROM outbox').get().n!==0)throw Error('ORPHAN_QUEUE');db.prepare('INSERT INTO identity VALUES(1,?,?,?)').run(scopeDigest,policy.accessPin,policy.sourcePin)}identity(db,scopeDigest,policy.accessPin,policy.sourcePin)});
 }catch(e){db.close();throw Error('QL561_QUEUE_OPEN_DENIED')}
 const readCommitted=fn=>{if(closed)throw Error('CLOSED');const reader=new DatabaseSync(path,{readOnly:true});try{reader.exec('PRAGMA busy_timeout=3000; PRAGMA query_only=ON; PRAGMA trusted_schema=OFF;');identity(reader,scopeDigest,policy.accessPin,policy.sourcePin);return fn(reader)}finally{reader.close()}};
 const rows=reader=>reader.prepare('SELECT * FROM outbox ORDER BY event_ref,version LIMIT 1001').all().map(r=>validateRow(r,scope));
 function grantValid(grant,t){
  if(!ms(t)||!signed(grant,access,GR))return false;
  const g=grant.payload;return g.schema==='rosevear.comms.ql561.queue-grant.v1'&&same(g,scope,SC)&&hex(g.grantRef)&&g.permission==='ENQUEUE_CONTROLLED_TEST_METADATA_ONLY'&&fresh(g,t)&&privacy(g);
 }
 function enqueue({grant,intent}={}){
  try{
   if(closed)return hold('QUEUE_CLOSED');
   const t=now();if(!grantValid(grant,t)||!signed(intent,source,INT))return hold('SIGNED_SCOPED_ENQUEUE_REQUIRED');
   const p=intent.payload;
   if(p.schema!=='rosevear.comms.ql561.source-intent.v1'||!same(p,scope,SC)||p.grantDigest!==dig(grant)||!hex(p.eventRef)||!ms(p.version)||!hex(p.idempotencyDigest)||!hex(p.contentDigest)||!['email','sms'].includes(p.channel)||p.purpose!=='CONTROLLED_TEST'||!fresh(p,t)||!privacy(p))return hold('SOURCE_INTENT_DENIED');
   const recordDigest=dig({...scope,...recordIdentity(p)});
   const disposition=tx(db,()=>{
    identity(db,scopeDigest,policy.accessPin,policy.sourcePin);
    const at=now();if(!ms(at)||at<t||!grantValid(grant,at)||!fresh(p,at))throw Error('EXPIRED');
    const prior= db.prepare('SELECT * FROM outbox WHERE (event_ref=? AND version=?) OR idempotency_digest=?').all(p.eventRef,p.version,p.idempotencyDigest);
    if(prior.length){if(prior.length!==1||validateRow(prior[0],scope).record_digest!==recordDigest)throw Error('DUPLICATE_CONFLICT');return 'DUPLICATE'}
    if(db.prepare('SELECT count(*) AS n FROM outbox').get().n>=policy.capacity)throw Error('CAPACITY');
    const latest=db.prepare('SELECT max(version) AS v FROM outbox WHERE event_ref=?').get(p.eventRef).v;
    if(latest!==null&&p.version<=latest)throw Error('STALE_VERSION');
    db.prepare('INSERT INTO outbox VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(p.eventRef,p.version,p.idempotencyDigest,p.contentDigest,p.channel,p.purpose,recordDigest,dig(intent),dig(grant),at,'HELD_NO_DISPATCH');
    return 'RECORDED';
   });
   const row=readCommitted(reader=>validateRow(reader.prepare('SELECT * FROM outbox WHERE event_ref=? AND version=?').get(p.eventRef,p.version),scope));
   if(row.record_digest!==recordDigest)return hold('COMMIT_READBACK_MISMATCH');
   return {...flags,state:disposition==='RECORDED'?'DURABLE_HELD_OUTBOX_COMMITTED':'DURABLE_HELD_OUTBOX_DUPLICATE',recordDigest,committedReadback:true,queueState:row.state};
  }catch{return hold('OUTBOX_TRANSACTION_OR_COMMIT_READBACK_DENIED')}
 }
 function recover({grant}={}){
  try{
   const started=now();
   if(!grantValid(grant,started))return hold('SIGNED_SCOPED_RECOVERY_REQUIRED');
   const all=readCommitted(reader=>{const integrity=reader.prepare('PRAGMA quick_check').all();if(integrity.length!==1||Object.values(integrity[0])[0]!=='ok')throw Error('INTEGRITY');return rows(reader)});
   const finished=now();
   if(!ms(finished)||finished<started||!grantValid(grant,finished))return hold('RECOVERY_AUTHORIZATION_EXPIRED_OR_CLOCK_CHANGED');
   if(all.length>policy.capacity)return hold('OUTBOX_CAPACITY_OR_POLICY_MISMATCH');
   return {...flags,state:'DURABLE_HELD_OUTBOX_RECOVERED',committedReadback:true,queuedCount:all.length,records:all.map(r=>({eventRef:r.event_ref,version:r.version,recordDigest:r.record_digest,state:r.state}))};
  }catch{return hold('OUTBOX_RECOVERY_DENIED')}
 }
 return Object.freeze({enqueue,recover,close(){if(!closed){closed=true;db.close()}}});
}

