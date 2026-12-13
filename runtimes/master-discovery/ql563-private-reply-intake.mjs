/** QL563 — local private durable inbound reply and staff acknowledgment intake.
 * No listener, raw reply body, send, customer write or staff session issuance.
 * Existing independently enrolled source/provider/access/staff pins required.
 */
import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,realpathSync} from 'node:fs';
import {isAbsolute,resolve,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];
const B=['recordDigest','recipientDigest','providerAccountDigest','threadDigest','replyEventDigest','replyDigest','replyToVersion'];
const T=['issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const G=['schema',...SC,...B,'permission',...T];
const P=['schema',...SC,...B,'acceptedReceiptDigest','receivedAtMs',...T];
const S=['schema',...SC,...B,'currentVersion','decision',...T];
const A=['schema',...SC,...B,'replyPacketDigest','staffDigest','ackEventDigest','decision',...T];
const flags={canSend:false,dispatchEnabled:false,fieldCertified:false,actualInboundVerified:false,liveStaffSessionVerified:false,customerWrites:false};
const hold=reason=>({...flags,state:'HOLD',reason});
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t,max=60000)=>ms(t)&&ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=max;
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
function safeFile(root){
 if(typeof root!=='string'||!isAbsolute(root))throw Error('ROOT');
 const r=resolve(root),st=lstatSync(r);
 if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(r)!==r||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw Error('ROOT');
 const p=join(r,'ql561-outbox.sqlite');
 for(const path of [p,p+'-journal',p+'-wal',p+'-shm']){
  const f=lstatSync(path,{throwIfNoEntry:false});if(!f){if(path===p)throw Error('MISSING_OUTBOX');continue}
  if(!f.isFile()||f.isSymbolicLink()||f.nlink!==1||(process.platform!=='win32'&&(f.mode&0o077)!==0))throw Error('FILE');
 }
 return p;
}
function tx(db,fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}}
const SQL=`CREATE TABLE IF NOT EXISTS ql563_staff_identity (id INTEGER PRIMARY KEY CHECK(id=1),staff_pin TEXT NOT NULL,staff_digest TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ql563_replies (
 reply_event_digest TEXT PRIMARY KEY, record_digest TEXT NOT NULL REFERENCES outbox(record_digest),
 recipient_digest TEXT NOT NULL, thread_digest TEXT NOT NULL, reply_digest TEXT NOT NULL,
 reply_version INTEGER NOT NULL, current_version INTEGER NOT NULL CHECK(current_version>=reply_version),
 accepted_receipt_digest TEXT NOT NULL, received_at_ms INTEGER NOT NULL, packet_digest TEXT NOT NULL UNIQUE,
 source_digest TEXT NOT NULL, grant_digest TEXT NOT NULL,
 CHECK(reply_version>0 AND received_at_ms>0)
) STRICT;
CREATE TABLE IF NOT EXISTS ql563_acknowledgments (
 reply_event_digest TEXT PRIMARY KEY REFERENCES ql563_replies(reply_event_digest),
 ack_event_digest TEXT NOT NULL UNIQUE, packet_digest TEXT NOT NULL UNIQUE,
 staff_digest TEXT NOT NULL, acknowledged_at_ms INTEGER NOT NULL, grant_digest TEXT NOT NULL,
 CHECK(acknowledged_at_ms>0)
) STRICT;`;
export function openQl563ReplyIntake({root,scope,policy,supervised=false,now=()=>Date.now()}={}){
 if(supervised!==true||!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!SC.slice(1).every(k=>hex(scope[k]))||!same(policy,scope,SC)||!hex(policy.providerAccountDigest)||!hex(policy.staffDigest)||new Set([policy.accessPin,policy.sourcePin,policy.providerPin,policy.staffPin]).size!==4)throw Error('QL563_PRIVATE_SCOPE_REQUIRED');
 scope=Object.freeze({...scope});policy=Object.freeze({...policy});
 const access=pin(policy.accessPublicKeyPem,policy.accessPin),source=pin(policy.sourcePublicKeyPem,policy.sourcePin),provider=pin(policy.providerPublicKeyPem,policy.providerPin),staff=pin(policy.staffPublicKeyPem,policy.staffPin),path=safeFile(root),scopeDigest=dig(scope),db=new DatabaseSync(path);
 let closed=false;
 function identity(c,staffRequired=true){
  const r=c.prepare('SELECT * FROM identity WHERE id=1').get(),p=c.prepare('SELECT * FROM ql562_provider_identity WHERE id=1').get();
  if(!r||r.scope_digest!==scopeDigest||r.access_pin!==policy.accessPin||r.source_pin!==policy.sourcePin||!p||p.provider_pin!==policy.providerPin||p.provider_account!==policy.providerAccountDigest)throw Error('QUEUE_SCOPE');
  if(staffRequired){const s=c.prepare('SELECT * FROM ql563_staff_identity WHERE id=1').get();if(!s||s.staff_pin!==policy.staffPin||s.staff_digest!==policy.staffDigest)throw Error('STAFF_SCOPE')}
 }
 try{
  db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
  tx(db,()=>{identity(db,false);db.exec(SQL);if(!db.prepare('SELECT id FROM ql563_staff_identity WHERE id=1').get()){if(db.prepare('SELECT count(*) AS n FROM ql563_replies').get().n||db.prepare('SELECT count(*) AS n FROM ql563_acknowledgments').get().n)throw Error('ORPHAN');db.prepare('INSERT INTO ql563_staff_identity VALUES(1,?,?)').run(policy.staffPin,policy.staffDigest)}identity(db)});
 }catch{db.close();throw Error('QL563_OPEN_DENIED')}
 function read(fn){const c=new DatabaseSync(path,{readOnly:true});try{c.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF;');identity(c);return fn(c)}finally{c.close()}}
 function binding(p){return B.filter(k=>k!=='replyToVersion').every(k=>hex(p[k]))&&ms(p.replyToVersion)&&p.providerAccountDigest===policy.providerAccountDigest}
 function grantOK(g,p,permission,t){return g.schema==='rosevear.comms.ql563.reply-grant.v1'&&same(g,scope,SC)&&same(g,p,B)&&g.permission===permission&&privacy(g)&&fresh(g,t)}
 function original(c,p){
  const r=c.prepare('SELECT * FROM outbox WHERE record_digest=?').get(p.recordDigest);
  const a=c.prepare("SELECT * FROM ql562_receipts WHERE record_digest=? AND stage='ACCEPTED'").get(p.recordDigest);
  if(!r||r.version!==p.replyToVersion||r.state!=='HELD_NO_DISPATCH'||r.purpose!=='CONTROLLED_TEST'||dig({...scope,eventRef:r.event_ref,version:r.version,idempotencyDigest:r.idempotency_digest,contentDigest:r.content_digest,channel:r.channel,purpose:r.purpose})!==p.recordDigest||!a||a.recipient_digest!==p.recipientDigest||!hex(a.receipt_digest)||!ms(a.observed_at_ms))throw Error('ORIGINAL_ACCEPTANCE_REQUIRED');
  return a;
 }
 function reply({grant,inbound,current}={}){
  try{
   if(closed||!signed(grant,access,G)||!signed(inbound,provider,P)||!signed(current,source,S))return hold('INDEPENDENT_REPLY_SIGNATURES_REQUIRED');
   const g=grant.payload,p=inbound.payload,s=current.payload,t=now(),packetDigest=dig(inbound);
   const valid=at=>p.schema==='rosevear.comms.ql563.inbound-reply.v1'&&s.schema==='rosevear.comms.ql563.source-correlation.v1'&&binding(p)&&same(p,scope,SC)&&same(s,scope,SC)&&same(s,p,B)&&privacy(p)&&privacy(s)&&grantOK(g,p,'RECORD_CONTROLLED_REPLY_ONLY',at)&&fresh(p,at,300000)&&fresh(s,at)&&hex(p.acceptedReceiptDigest)&&ms(p.receivedAtMs)&&p.receivedAtMs<=p.issuedAtMs&&s.issuedAtMs>=p.receivedAtMs&&ms(s.currentVersion)&&s.currentVersion>=p.replyToVersion&&s.decision==='THREAD_AND_VERSION_CONFIRMED';
   if(!valid(t))return hold('REPLY_SCOPE_OR_VERSION_DENIED');
   const outcome=tx(db,()=>{
    const at=now();if(at<t||!valid(at))throw Error('EXPIRED');identity(db);
    const a=original(db,p);if(a.receipt_digest!==p.acceptedReceiptDigest||p.receivedAtMs<a.observed_at_ms)throw Error('ACCEPTANCE_MISMATCH');
    const prior=db.prepare('SELECT * FROM ql563_replies WHERE reply_event_digest=? OR packet_digest=?').all(p.replyEventDigest,packetDigest);
    if(prior.length){if(prior.length!==1||prior[0].packet_digest!==packetDigest)throw Error('REPLAY_CONFLICT');return 'DUPLICATE'}
    if(db.prepare('SELECT count(*) AS n FROM ql563_replies').get().n>=1000)throw Error('CAPACITY');
    db.prepare('INSERT INTO ql563_replies VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(p.replyEventDigest,p.recordDigest,p.recipientDigest,p.threadDigest,p.replyDigest,p.replyToVersion,s.currentVersion,p.acceptedReceiptDigest,p.receivedAtMs,packetDigest,dig(current),dig(grant));
    return 'RECORDED';
   });
   const row=read(c=>c.prepare('SELECT * FROM ql563_replies WHERE reply_event_digest=?').get(p.replyEventDigest));
   if(!row||row.packet_digest!==packetDigest||row.record_digest!==p.recordDigest||row.thread_digest!==p.threadDigest||row.reply_digest!==p.replyDigest)throw Error('READBACK');
   return {...flags,state:outcome==='RECORDED'?'SIGNED_REPLY_COMMITTED':'SIGNED_REPLY_DUPLICATE',replyEventDigest:p.replyEventDigest,packetDigest,committedReadback:true,staleVersionNeedsReview:row.current_version>row.reply_version};
  }catch{return hold('REPLY_TRANSACTION_DENIED')}
 }
 function acknowledge({grant,ack}={}){
  try{
   if(closed||!signed(grant,access,G)||!signed(ack,staff,A))return hold('INDEPENDENT_STAFF_SIGNATURE_REQUIRED');
   const g=grant.payload,p=ack.payload,t=now(),packetDigest=dig(ack);
   const valid=at=>p.schema==='rosevear.comms.ql563.staff-ack.v1'&&binding(p)&&same(p,scope,SC)&&privacy(p)&&grantOK(g,p,'ACKNOWLEDGE_CONTROLLED_REPLY_ONLY',at)&&fresh(p,at)&&p.staffDigest===policy.staffDigest&&hex(p.replyPacketDigest)&&hex(p.ackEventDigest)&&p.decision==='RECEIVED_FOR_STAFF_REVIEW';
   if(!valid(t))return hold('STAFF_SCOPE_DENIED');
   const outcome=tx(db,()=>{
    const at=now();if(at<t||!valid(at))throw Error('EXPIRED');identity(db);original(db,p);
    const row=db.prepare('SELECT * FROM ql563_replies WHERE reply_event_digest=?').get(p.replyEventDigest);
    if(!row||row.packet_digest!==p.replyPacketDigest||row.record_digest!==p.recordDigest||row.recipient_digest!==p.recipientDigest||row.thread_digest!==p.threadDigest||row.reply_digest!==p.replyDigest||row.reply_version!==p.replyToVersion||p.issuedAtMs<row.received_at_ms)throw Error('REPLY_MISMATCH');
    const prior=db.prepare('SELECT * FROM ql563_acknowledgments WHERE reply_event_digest=? OR ack_event_digest=? OR packet_digest=?').all(p.replyEventDigest,p.ackEventDigest,packetDigest);
    if(prior.length){if(prior.length!==1||prior[0].packet_digest!==packetDigest)throw Error('ACK_CONFLICT');return 'DUPLICATE'}
    db.prepare('INSERT INTO ql563_acknowledgments VALUES(?,?,?,?,?,?)').run(p.replyEventDigest,p.ackEventDigest,packetDigest,p.staffDigest,at,dig(grant));return 'RECORDED';
   });
   const row=read(c=>c.prepare('SELECT * FROM ql563_acknowledgments WHERE reply_event_digest=?').get(p.replyEventDigest));
   if(!row||row.packet_digest!==packetDigest||row.ack_event_digest!==p.ackEventDigest||row.staff_digest!==policy.staffDigest)throw Error('READBACK');
   return {...flags,state:outcome==='RECORDED'?'SIGNED_STAFF_ACK_COMMITTED':'SIGNED_STAFF_ACK_DUPLICATE',replyEventDigest:p.replyEventDigest,packetDigest,committedReadback:true};
  }catch{return hold('ACK_TRANSACTION_DENIED')}
 }
 function history({grant}={}){
  try{
   if(closed||!signed(grant,access,G))return hold('SIGNED_HISTORY_GRANT_REQUIRED');
   const g=grant.payload,t=now();if(!binding(g)||!grantOK(g,g,'READ_CONTROLLED_REPLY_HISTORY_ONLY',t))return hold('HISTORY_SCOPE_DENIED');
   const result=read(c=>{
    const a=original(c,g),row=c.prepare('SELECT * FROM ql563_replies WHERE reply_event_digest=?').get(g.replyEventDigest);
    if(!row||row.record_digest!==g.recordDigest||row.recipient_digest!==g.recipientDigest||row.thread_digest!==g.threadDigest||row.reply_digest!==g.replyDigest||row.reply_version!==g.replyToVersion||row.accepted_receipt_digest!==a.receipt_digest||!hex(row.packet_digest)||!ms(row.current_version)||row.current_version<row.reply_version||!ms(row.received_at_ms))throw Error('HISTORY_MISMATCH');
    const ack=c.prepare('SELECT * FROM ql563_acknowledgments WHERE reply_event_digest=?').get(g.replyEventDigest);
    if(ack&&(!hex(ack.packet_digest)||!hex(ack.ack_event_digest)||ack.staff_digest!==policy.staffDigest||!ms(ack.acknowledged_at_ms)||ack.acknowledged_at_ms<row.received_at_ms))throw Error('ACK_HISTORY_MISMATCH');
    return {replyEventDigest:row.reply_event_digest,recordDigest:row.record_digest,threadDigest:row.thread_digest,replyDigest:row.reply_digest,replyToVersion:row.reply_version,currentVersionAtIntake:row.current_version,receivedAtMs:row.received_at_ms,staffAcknowledgmentRecorded:!!ack,acknowledgedAtMs:ack?.acknowledged_at_ms??null,staleVersionNeedsReview:row.current_version>row.reply_version};
   });
   if(!grantOK(g,g,'READ_CONTROLLED_REPLY_HISTORY_ONLY',now()))return hold('HISTORY_GRANT_EXPIRED');
   return {...flags,state:'SCOPED_COMMITTED_REPLY_HISTORY',committedReadback:true,...result};
  }catch{return hold('HISTORY_READ_DENIED')}
 }
 return Object.freeze({reply,acknowledge,history,close(){if(!closed){closed=true;db.close()}}});
}
