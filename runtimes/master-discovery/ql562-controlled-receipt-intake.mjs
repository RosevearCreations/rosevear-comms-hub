/** QL562 — durable controlled-test provider receipt intake on the QL561 outbox.
 * Trusted local supervisor supplies independent pins and protected directory.
 * No provider send, credential access, public listener or delivery assertion.
 */
import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,realpathSync} from 'node:fs';
import {isAbsolute,resolve,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];
const BIND=['recordDigest','eventRef','version','channel','recipientDigest','providerAccountDigest'];
const G=['schema',...SC,...BIND,'permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const C=['schema',...SC,...BIND,'decision','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const P=['schema',...SC,...BIND,'eventDigest','receiptDigest','precedingAcceptanceDigest','stage','observedAtMs','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const flags={dispatchEnabled:false,canSend:false,fieldCertified:false,actualProviderDeliveryVerified:false,customerWrites:false};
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
function safeExisting(root){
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
const SQL=`CREATE TABLE IF NOT EXISTS ql562_provider_identity (
 id INTEGER PRIMARY KEY CHECK(id=1), provider_pin TEXT NOT NULL, provider_account TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ql562_receipts (
 record_digest TEXT NOT NULL REFERENCES outbox(record_digest),
 stage TEXT NOT NULL CHECK(stage IN ('ACCEPTED','DELIVERED')),
 event_digest TEXT NOT NULL UNIQUE, receipt_digest TEXT NOT NULL UNIQUE,
 packet_digest TEXT NOT NULL UNIQUE, recipient_digest TEXT NOT NULL,
 observed_at_ms INTEGER NOT NULL CHECK(observed_at_ms>0),
 preceding_digest TEXT, consent_digest TEXT NOT NULL, grant_digest TEXT NOT NULL,
 PRIMARY KEY(record_digest,stage),
 CHECK((stage='ACCEPTED' AND preceding_digest IS NULL) OR (stage='DELIVERED' AND preceding_digest IS NOT NULL))
) STRICT;`;
export function openQl562ReceiptIntake({root,scope,policy,supervised=false,now=()=>Date.now()}={}){
 if(supervised!==true||!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!SC.slice(1).every(k=>hex(scope[k]))||!same(policy,scope,SC)||!hex(policy.providerAccountDigest)||new Set([policy.accessPin,policy.sourcePin,policy.providerPin]).size!==3)throw Error('QL562_PRIVATE_SCOPE_REQUIRED');
 scope=Object.freeze({...scope});policy=Object.freeze({...policy});
 const access=pin(policy.accessPublicKeyPem,policy.accessPin),source=pin(policy.sourcePublicKeyPem,policy.sourcePin),provider=pin(policy.providerPublicKeyPem,policy.providerPin),path=safeExisting(root),scopeDigest=dig(scope),db=new DatabaseSync(path);
 let closed=false;
 function identity(conn,providerRequired=true){
  const r=conn.prepare('SELECT * FROM identity WHERE id=1').get();
  if(!r||r.scope_digest!==scopeDigest||r.access_pin!==policy.accessPin||r.source_pin!==policy.sourcePin)throw Error('OUTBOX_SCOPE');
  if(providerRequired){const p=conn.prepare('SELECT * FROM ql562_provider_identity WHERE id=1').get();if(!p||p.provider_pin!==policy.providerPin||p.provider_account!==policy.providerAccountDigest)throw Error('PROVIDER_SCOPE')}
 }
 try{
  db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
  tx(db,()=>{identity(db,false);db.exec(SQL);if(!db.prepare('SELECT id FROM ql562_provider_identity WHERE id=1').get()){if(db.prepare('SELECT count(*) AS n FROM ql562_receipts').get().n!==0)throw Error('ORPHAN');db.prepare('INSERT INTO ql562_provider_identity VALUES(1,?,?)').run(policy.providerPin,policy.providerAccountDigest)}identity(db)});
 }catch{db.close();throw Error('QL562_INTAKE_OPEN_DENIED')}
 function held(conn,p){
  const r=conn.prepare('SELECT * FROM outbox WHERE record_digest=?').get(p.recordDigest);
  if(!r||r.event_ref!==p.eventRef||r.version!==p.version||r.channel!==p.channel||r.purpose!=='CONTROLLED_TEST'||r.state!=='HELD_NO_DISPATCH'||!ms(r.queued_at_ms)||!hex(r.content_digest)||!hex(r.idempotency_digest)||dig({...scope,eventRef:r.event_ref,version:r.version,idempotencyDigest:r.idempotency_digest,contentDigest:r.content_digest,channel:r.channel,purpose:r.purpose})!==p.recordDigest)throw Error('HELD_RECORD_REQUIRED');
  return r;
 }
 function intake({grant,consent,packet}={}){
  try{
   if(closed)return hold('INTAKE_CLOSED');
   const t=now();if(!ms(t)||!signed(grant,access,G)||!signed(consent,source,C)||!signed(packet,provider,P))return hold('INDEPENDENT_SIGNED_EVIDENCE_REQUIRED');
   const g=grant.payload,c=consent.payload,p=packet.payload;
   const valid=(at)=>g.schema==='rosevear.comms.ql562.receipt-grant.v1'&&c.schema==='rosevear.comms.ql562.test-recipient-consent.v1'&&p.schema==='rosevear.comms.ql562.provider-receipt.v1'&&[g,c,p].every(x=>same(x,scope,SC)&&privacy(x))&&same(g,p,BIND)&&same(c,p,BIND)&&['recordDigest','eventRef','recipientDigest','providerAccountDigest','eventDigest','receiptDigest'].every(k=>hex(p[k]))&&ms(p.version)&&['email','sms'].includes(p.channel)&&p.providerAccountDigest===policy.providerAccountDigest&&g.permission==='RECORD_CONTROLLED_TEST_RECEIPT_ONLY'&&c.decision==='CONTROLLED_TEST_RECIPIENT_CONSENTED'&&fresh(g,at)&&fresh(c,at,86400000)&&fresh(p,at,300000)&&ms(p.observedAtMs)&&p.observedAtMs>=c.issuedAtMs&&p.observedAtMs<=p.issuedAtMs&&((p.stage==='ACCEPTED'&&p.precedingAcceptanceDigest===null)||(p.stage==='DELIVERED'&&hex(p.precedingAcceptanceDigest)&&p.precedingAcceptanceDigest!==p.receiptDigest));
   if(!valid(t))return hold('SCOPE_CONSENT_OR_RECEIPT_DENIED');
   const packetDigest=dig(packet),result=tx(db,()=>{
    const at=now();if(at<t||!valid(at))throw Error('EXPIRED');identity(db);
    const row=held(db,p);if(p.observedAtMs<row.queued_at_ms)throw Error('PREQUEUE_RECEIPT');
    const existing=db.prepare('SELECT * FROM ql562_receipts WHERE (record_digest=? AND stage=?) OR event_digest=? OR receipt_digest=?').all(p.recordDigest,p.stage,p.eventDigest,p.receiptDigest);
    if(existing.length){if(existing.length!==1||existing[0].packet_digest!==packetDigest)throw Error('CONFLICT');return 'DUPLICATE'}
    if(p.stage==='DELIVERED'){
     const prior=db.prepare("SELECT * FROM ql562_receipts WHERE record_digest=? AND stage='ACCEPTED'").get(p.recordDigest);
     if(!prior||prior.receipt_digest!==p.precedingAcceptanceDigest||prior.recipient_digest!==p.recipientDigest||p.observedAtMs<prior.observed_at_ms)throw Error('PRIOR_ACCEPTANCE_REQUIRED');
    }
    db.prepare('INSERT INTO ql562_receipts VALUES(?,?,?,?,?,?,?,?,?,?)').run(p.recordDigest,p.stage,p.eventDigest,p.receiptDigest,packetDigest,p.recipientDigest,p.observedAtMs,p.precedingAcceptanceDigest,dig(consent),dig(grant));
    return 'RECORDED';
   });
   const reader=new DatabaseSync(path,{readOnly:true});
   try{
    reader.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF;');identity(reader);held(reader,p);
    const row=reader.prepare('SELECT * FROM ql562_receipts WHERE record_digest=? AND stage=?').get(p.recordDigest,p.stage);
    if(!row||row.packet_digest!==packetDigest||row.event_digest!==p.eventDigest||row.receipt_digest!==p.receiptDigest||row.recipient_digest!==p.recipientDigest||row.observed_at_ms!==p.observedAtMs||row.preceding_digest!==p.precedingAcceptanceDigest)throw Error('COMMIT_MISMATCH');
   }finally{reader.close()}
   return {...flags,state:result==='RECORDED'?'SIGNED_CONTROLLED_RECEIPT_COMMITTED':'SIGNED_CONTROLLED_RECEIPT_DUPLICATE',stage:p.stage,recordDigest:p.recordDigest,receiptDigest:p.receiptDigest,packetDigest,committedReadback:true};
  }catch{return hold('RECEIPT_TRANSACTION_OR_CORRELATION_DENIED')}
 }
 return Object.freeze({intake,close(){if(!closed){closed=true;db.close()}}});
}
