/** QL551 private attachment handoff review. No URLs, file bytes, download or send authority. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','rosiedazzlers','devilndove','rosevear-ai-hub'];
const SCOPE=['sourceApp','scopeClass','tenantDigest','operatorDigest','caseRef','fileRef','fileVersion','contentDigest'];
const GRANT=['schema',...SCOPE,'grantRef','purpose','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const SOURCE=['schema',...SCOPE,'grantRef','challenge','sourceRevision','currentFileVersion','currentContentDigest','referenceState','disclosure','mime','byteLength','referenceExpiresAtMs','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const SCAN=['schema',...SCOPE,'grantRef','challenge','sourceEvidenceDigest','scannerRevision','detectedMime','byteLength','verdict','scannedAtMs','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const ALLOWED=new Set(['image/jpeg','image/png','application/pdf','text/plain']);
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const mime=x=>typeof x==='string'&&x.length<=100&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const flags={canSend:false,canDownload:false,canForward:false,canPublish:false,customerWrites:false,bytesTransferred:false,quarantinePersisted:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason,reference:null});
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(packet,k,fields){if(!exact(packet,['payload','signature'])||!exact(packet.payload,fields)||typeof packet.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(packet.signature))return false;const s=Buffer.from(packet.signature,'base64url');return s.length===64&&s.toString('base64url')===packet.signature&&verify(null,Buffer.from(canonicalize(packet.payload)),k,s)}
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
const scoped=(p,s)=>SCOPE.every(k=>p[k]===s[k]);
async function bounded(fn,args){let timer;return await Promise.race([Promise.resolve().then(()=>fn(args)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer))}
function scopeOK(s){return exact(s,SCOPE)&&APPS.includes(s.sourceApp)&&['operatorDigest','caseRef','fileRef','contentDigest'].every(k=>hex(s[k]))&&ms(s.fileVersion)&&(s.sourceApp==='rosevear-ai-hub'?s.scopeClass==='INTERNAL_HUB_EVIDENCE'&&s.tenantDigest===null:s.scopeClass==='BUSINESS_TENANT_ATTACHMENT'&&hex(s.tenantDigest))}
function sourceOK(p,s,g,policy,challenge,start,end){return p.schema==='rosevear.comms.ql551.source-reference.v1'&&scoped(p,s)&&p.grantRef===g.grantRef&&p.challenge===challenge&&p.sourceRevision===policy.sourceRevision&&ms(p.currentFileVersion)&&p.currentFileVersion>=s.fileVersion&&hex(p.currentContentDigest)&&['ACTIVE','REVOKED','EXPIRED','QUARANTINED','UNKNOWN'].includes(p.referenceState)&&['PRIVATE_REVIEW_APPROVED','DENIED','UNKNOWN'].includes(p.disclosure)&&mime(p.mime)&&ms(p.byteLength)&&ms(p.referenceExpiresAtMs)&&fresh(p,end)&&p.issuedAtMs>=start&&privacy(p)}
/** Private policy must originate from independent trusted custody, never UI.
 * Source read resolves case/file association and active grant at each invocation.
 * Scanner independently attests scan of exact immutable bytes, not extension.
 * No byte inspection or actual quarantine persistence is claimed by this module.
 * A final fresh source read detects revocation/change during the scan read.
 * No returned value is a bearer link, delivery grant or reusable download grant.
 */
export async function ql551ReviewEvidence({scope,policy,grant,readReference,readScan,now=()=>Date.now()}={}){
 try{
  if(!scopeOK(scope)||!policy||policy.sourceApp!==scope.sourceApp||policy.scopeClass!==scope.scopeClass||policy.tenantDigest!==scope.tenantDigest||!sha(policy.sourceRevision)||!sha(policy.scannerRevision)||new Set([policy.accessPin,policy.sourcePin,policy.scannerPin]).size!==3||typeof readReference!=='function'||typeof readScan!=='function')return hold('EXACT_PRIVATE_EVIDENCE_POLICY_REQUIRED');
  const access=pin(policy.accessPublicKeyPem,policy.accessPin),source=pin(policy.sourcePublicKeyPem,policy.sourcePin),scanner=pin(policy.scannerPublicKeyPem,policy.scannerPin),start=now();
  if(!ms(start)||!signed(grant,access,GRANT))return hold('INDEPENDENT_ATTACHMENT_GRANT_REQUIRED');
  const g=grant.payload;
  if(g.schema!=='rosevear.comms.ql551.attachment-grant.v1'||!scoped(g,scope)||!hex(g.grantRef)||g.purpose!=='PRIVATE_EVIDENCE_REVIEW_ONLY'||!fresh(g,start)||!privacy(g))return hold('FRESH_SCOPED_ATTACHMENT_GRANT_REQUIRED');
  async function sourceRead(){
   const begin=now(),challenge=randomBytes(32).toString('hex');
   if(!ms(begin)||begin<start||!fresh(g,begin))throw Error('EXPIRED');
   const packet=await bounded(readReference,{...scope,grant,challenge});
   const end=now();
   if(!ms(end)||end<begin||end-begin>5000||!fresh(g,end)||!signed(packet,source,SOURCE)||!sourceOK(packet.payload,scope,g,policy,challenge,begin,end))throw Error('SOURCE_DENIED');
   return {p:packet.payload,digest:dig(packet),end};
  }
  function classify(r){
   const p=r.p;
   if(p.referenceState==='REVOKED'||p.referenceState==='EXPIRED'||p.referenceExpiresAtMs<=r.end||p.currentFileVersion!==scope.fileVersion)return 'REVOKED_EXPIRED_OR_SUPERSEDED_REFERENCE';
   if(p.currentContentDigest!==scope.contentDigest)return 'IMMUTABLE_FILE_DIGEST_CONFLICT';
   if(p.referenceState==='QUARANTINED')return 'SOURCE_QUARANTINE_REVIEW';
   if(p.referenceState!=='ACTIVE'||p.disclosure!=='PRIVATE_REVIEW_APPROVED')return 'SOURCE_DISCLOSURE_REQUIRED';
   if(!ALLOWED.has(p.mime)||p.byteLength>20*1024*1024)return 'UNSUPPORTED_FILE_QUARANTINE_REQUIRED';
   return null;
  }
  const first=await sourceRead(),firstReason=classify(first);
  if(firstReason)return hold(firstReason);
  const scanStart=now(),scanChallenge=randomBytes(32).toString('hex');
  if(scanStart<first.end||scanStart>=Math.min(g.expiresAtMs,first.p.expiresAtMs,first.p.referenceExpiresAtMs))return hold('SOURCE_REFERENCE_EXPIRED');
  const scan=await bounded(readScan,{...scope,grantRef:g.grantRef,challenge:scanChallenge,sourceEvidenceDigest:first.digest});
  const scanEnd=now();
  if(!ms(scanEnd)||scanEnd<scanStart||scanEnd-scanStart>5000||!fresh(g,scanEnd)||scanEnd>=Math.min(first.p.expiresAtMs,first.p.referenceExpiresAtMs)||!signed(scan,scanner,SCAN))return hold('INDEPENDENT_SCAN_REQUIRED');
  const q=scan.payload;
  if(q.schema!=='rosevear.comms.ql551.scan-attestation.v1'||!scoped(q,scope)||q.grantRef!==g.grantRef||q.challenge!==scanChallenge||q.sourceEvidenceDigest!==first.digest||q.scannerRevision!==policy.scannerRevision||!mime(q.detectedMime)||q.byteLength!==first.p.byteLength||!['CLEAN','MALICIOUS','UNSUPPORTED','ERROR'].includes(q.verdict)||!ms(q.scannedAtMs)||q.scannedAtMs>q.issuedAtMs||scanEnd-q.scannedAtMs>300000||!fresh(q,scanEnd)||q.issuedAtMs<scanStart||!privacy(q))return hold('SCAN_SCOPE_OR_FRESHNESS_DENIED');
  if(q.verdict!=='CLEAN'||q.detectedMime!==first.p.mime||!ALLOWED.has(q.detectedMime))return hold('SCAN_QUARANTINE_REQUIRED');
  const last=await sourceRead(),lastReason=classify(last);
  if(lastReason)return hold(lastReason);
  if(last.end<scanEnd||last.p.mime!==first.p.mime||last.p.byteLength!==first.p.byteLength)return hold('REFERENCE_CHANGED_DURING_SCAN');
  const expiresAtMs=Math.min(g.expiresAtMs,first.p.expiresAtMs,first.p.referenceExpiresAtMs,q.expiresAtMs,last.p.expiresAtMs,last.p.referenceExpiresAtMs);
  if(last.end>=expiresAtMs||last.end-q.scannedAtMs>300000)return hold('REVIEW_EVIDENCE_EXPIRED');
  return {...flags,state:'PRIVATE_EVIDENCE_REFERENCE_REVIEW_ONLY',reference:{sourceApp:scope.sourceApp,scopeClass:scope.scopeClass,tenantDigest:scope.tenantDigest,caseRef:scope.caseRef,fileRef:scope.fileRef,fileVersion:scope.fileVersion,contentDigest:scope.contentDigest,mime:last.p.mime,byteLength:last.p.byteLength,expiresAtMs},sourceEvidenceDigest:last.digest,scanEvidenceDigest:dig(scan),scannerAttestationVerified:true};
 }catch{return hold('PRIVATE_EVIDENCE_READ_UNAVAILABLE_OR_INVALID')}
}

import {DatabaseSync} from 'node:sqlite';
import {lstatSync,realpathSync} from 'node:fs';
import {isAbsolute} from 'node:path';

// QL574. The private host supplies a pre-created owner-only ledger in a
// protected directory. Never take paths, pins or adapters from the request.
function ledger(file,fn){
 const st=lstatSync(file);
 if(!isAbsolute(file)||realpathSync(file)!==file||!st.isFile()||st.nlink!==1||
    (process.platform!=='win32'&&(st.mode&0o077)))throw Error('Private ledger required');
 const db=new DatabaseSync(file);
 try{
  db.exec(`PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL;
   CREATE TABLE IF NOT EXISTS evidence_blocks(item TEXT PRIMARY KEY,reason TEXT NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS evidence_links(token TEXT PRIMARY KEY,grant_key TEXT UNIQUE NOT NULL,
    item TEXT NOT NULL,expires INTEGER NOT NULL,scan TEXT NOT NULL,used INTEGER NOT NULL) STRICT;`);
  return fn(db);
 }finally{db.close()}
}

export async function ql574PrivateAttachment({file,scope,policy,grant,permit,readReference,readScan,
 readBytes,token=null,now=Date.now}={}){
 try{
  ({scope,policy,grant,permit}=structuredClone({scope,policy,grant,permit}));
  const key=pin(policy.accessPublicKeyPem,policy.accessPin),start=now(),p=permit.payload;
  if(!ms(start)||!scopeOK(scope)||!signed(permit,key,GRANT)||!scoped(p,scope)||!fresh(p,start)||
     p.schema!=='rosevear.comms.ql574.retrieval.v1'||p.purpose!=='ONE_PRIVATE_RETRIEVAL'||
     !privacy(p)||!hex(p.grantRef)||p.grantRef!==grant.payload.grantRef||
     (token!==null&&!hex(token)))return hold('RETRIEVAL_PERMIT_REQUIRED');
  const {operatorDigest,...resource}=scope;
  const item=dig(resource), grantKey=dig({scope,ref:p.grantRef,access:policy.accessPin,
    source:policy.sourcePin,scanner:policy.scannerPin});
  const blocked=db=>db.prepare('SELECT reason FROM evidence_blocks WHERE item=?').get(item);
  function quarantine(reason){
   ledger(file,db=>db.prepare('INSERT OR IGNORE INTO evidence_blocks VALUES(?,?)').run(item,reason));
   return {...hold(reason),quarantinePersisted:!!ledger(file,blocked)};
  }
  if(ledger(file,blocked))return {...hold('QUARANTINED'),quarantinePersisted:true};
  const args={scope,policy,grant,readReference,readScan,now};
  const check=async()=>{
   const r=await ql551ReviewEvidence({...args,grant:structuredClone(grant)});
   if(r.reason?.includes('QUARANTINE'))return quarantine(r.reason);
   return r;
  };
  const r=await check();
  if(!r.reference)return r;
  const expiry=Math.min(p.expiresAtMs,r.reference.expiresAtMs);
  const valid=at=>ms(at)&&at>=start&&at<expiry;
  if(!valid(now()))return hold('EXPIRED');
  if(token===null){
   const secret=randomBytes(32).toString('hex');
   ledger(file,db=>db.prepare('INSERT INTO evidence_links VALUES(?,?,?,?,?,0)')
    .run(hash(secret),grantKey,item,expiry,r.scanEvidenceDigest));
   const row=ledger(file,db=>db.prepare('SELECT scan FROM evidence_links WHERE token=?').get(hash(secret)));
   if(row?.scan!==r.scanEvidenceDigest||!valid(now())||ledger(file,blocked))return hold('LINK_UNCONFIRMED');
   return {...flags,state:'PRIVATE_LINK_READY',token:secret,expiresAtMs:expiry};
  }
  // Claim before I/O. A failed read consumes the token and cannot be retried.
  const claimed=ledger(file,db=>db.prepare(`UPDATE evidence_links SET used=1
   WHERE token=? AND grant_key=? AND item=? AND used=0 AND expires>?
   AND NOT EXISTS(SELECT 1 FROM evidence_blocks WHERE item=?) RETURNING expires`)
   .get(hash(token),grantKey,item,now(),item));
  if(!claimed||!valid(now()))return hold('INVALID_OR_SPENT');
  const raw=await bounded(readBytes,{...scope,permit:structuredClone(permit),limit:r.reference.byteLength});
  if(!(raw instanceof Uint8Array)||raw.byteLength!==r.reference.byteLength)return hold('INVALID_LENGTH');
  const bytes=Buffer.from(raw);
  if(hash(bytes)!==scope.contentDigest)return quarantine('CONTENT_MISMATCH');
  const final=await check();
  if(!final.reference)return final;
  const end=now();
  if(!valid(end)||end>=claimed.expires||end>=final.reference.expiresAtMs||
     final.reference.mime!==r.reference.mime||final.reference.byteLength!==bytes.length||
     ledger(file,blocked))return hold('STALE_OR_BLOCKED');
  return {...flags,state:'PRIVATE_BYTES_VERIFIED',bytesTransferred:true,bytes,
   headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment',
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}};
 }catch{return hold('RETRIEVAL_UNAVAILABLE')}
}
