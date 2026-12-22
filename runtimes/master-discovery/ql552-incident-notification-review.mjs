/** QL552 — private internal incident notification and acknowledgement review.
 * Source evidence, transport receipt, operator action and central recovery remain distinct.
 * No dispatch, recovery actuation, customer access, or durable queue mutation. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const APPS=['ai-data-platform','rosevear-ai-hub','rosevear-comms-hub'];
const SC=['sourceApp','operatorDigest','internalScopeRef'];
const GR=['schema',...SC,'grantRef','permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const SN=['schema',...SC,'grantRef','challenge','sourceRevision','incidents','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const ROW=['incidentRef','episodeRef','componentRef','category','severity','version','openedAtMs','observedAtMs','observationDigest','condition','ackDueAtMs','notificationDigest','notificationCustody','deliveryReceipt','ackReceipt','recoveryReceipt','escalationCustody'];
const RECEIPT=['schema',...SC,'incidentRef','episodeRef','version','notificationDigest','receiptRef','kind','occurredAtMs','customerDataIncluded','authorityTransfer'];
const RECOVERY=['schema',...SC,'incidentRef','episodeRef','version','observationDigest','receiptRef','kind','occurredAtMs','customerDataIncluded','authorityTransfer'];
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const same=(p,s,ks)=>ks.every(k=>p[k]===s[k]);
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
const flags={canSend:false,canEscalate:false,canRecover:false,canCloseIncident:false,customerWrites:false,durableDedupVerified:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason,incidents:[],counts:null});
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
const id=(s,r)=>dig(['QL552',s.sourceApp,s.internalScopeRef,r.componentRef,r.episodeRef]);
function receipt(packet,key,fields,kind,s,r,t){
 if(packet===null)return null;
 if(!signed(packet,key,fields))throw Error('RECEIPT_SIGNATURE');
 const p=packet.payload;
 if(p.schema!=='rosevear.comms.ql552.incident-receipt.v1'||!same(p,s,SC)||!same(p,r,['incidentRef','episodeRef','version'])||p.kind!==kind||!privacy(p)||!hex(p.receiptRef)||!ms(p.occurredAtMs)||p.occurredAtMs<r.openedAtMs||p.occurredAtMs>t)throw Error('RECEIPT_SCOPE');
 if(kind==='CENTRAL_RECOVERY_CONFIRMED'?p.observationDigest!==r.observationDigest||p.occurredAtMs<r.observedAtMs:p.notificationDigest!==r.notificationDigest)throw Error('RECEIPT_BINDING');
 return p;
}
/** Private access issuer and four separate authority keys must be enrolled
 * independently. The source adapter must resolve the current incident, recipient,
 * acknowledgment deadline, custody, actual live observations and revocation.
 * No public/browser flags, telemetry gaps alone, or CI results imply an outage.
 * Signed central confirmation is a claim, not independently observed field recovery.
 */
export async function ql552ReviewIncidents({scope,policy,grant,readIncidents,now=()=>Date.now()}={}){
 try{
  if(!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!hex(scope.operatorDigest)||!hex(scope.internalScopeRef)||!policy||!same(policy,scope,['sourceApp','internalScopeRef'])||!(/^[a-f0-9]{40}$/.test(policy.sourceRevision??''))||policy.centralAuthority!=='ai-data-platform'||typeof readIncidents!=='function')return hold('EXACT_INTERNAL_SCOPE_REQUIRED');
  const roles=['access','source','delivery','ack','central'];
  if(new Set(roles.map(r=>policy[r+'Pin'])).size!==roles.length)return hold('INDEPENDENT_AUTHORITY_PINS_REQUIRED');
  const keys=Object.fromEntries(roles.map(r=>[r,pin(policy[r+'PublicKeyPem'],policy[r+'Pin'])])),start=now();
  if(!ms(start)||!signed(grant,keys.access,GR))return hold('SIGNED_INTERNAL_GRANT_REQUIRED');
  const g=grant.payload;
  if(g.schema!=='rosevear.comms.ql552.incident-grant.v1'||!same(g,scope,SC)||!hex(g.grantRef)||g.permission!=='REVIEW_INTERNAL_INCIDENTS_ONLY'||!fresh(g,start)||!privacy(g))return hold('CURRENT_INTERNAL_GRANT_REQUIRED');
  const challenge=randomBytes(32).toString('hex');let timer;
  const packet=await Promise.race([Promise.resolve().then(()=>readIncidents({...scope,grant,challenge})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now();
  if(!ms(end)||end<start||end-start>5000||!fresh(g,end)||!signed(packet,keys.source,SN))return hold('CURRENT_SIGNED_INCIDENT_SNAPSHOT_REQUIRED');
  const p=packet.payload;
  if(p.schema!=='rosevear.comms.ql552.incident-snapshot.v1'||!same(p,scope,SC)||p.grantRef!==g.grantRef||p.challenge!==challenge||p.sourceRevision!==policy.sourceRevision||!fresh(p,end)||p.issuedAtMs<start||!privacy(p)||!Array.isArray(p.incidents)||p.incidents.length>200)return hold('INCIDENT_SCOPE_DENIED');
  const seen=new Map(),receipts=new Set(),incidents=[];let duplicates=0;
  for(const r of p.incidents){
   if(!exact(r,ROW)||!['incidentRef','episodeRef','componentRef','observationDigest','notificationDigest'].every(k=>hex(r[k]))||r.incidentRef!==id(scope,r)||!['PROVIDER','DEVICE','API'].includes(r.category)||!['CRITICAL','HIGH','NORMAL'].includes(r.severity)||!ms(r.version)||!ms(r.openedAtMs)||!ms(r.observedAtMs)||r.openedAtMs>r.observedAtMs||r.observedAtMs>p.issuedAtMs||!ms(r.ackDueAtMs)||r.ackDueAtMs<r.openedAtMs||!['OUTAGE_OBSERVED','RECOVERY_OBSERVED','UNKNOWN'].includes(r.condition)||!['NONE','PENDING','DELIVERED','UNKNOWN','CONFLICT'].includes(r.notificationCustody)||!['NONE','PENDING','RECORDED','UNKNOWN'].includes(r.escalationCustody))return hold('INCIDENT_ROW_DENIED');
   const fingerprint=dig(r);
   if(seen.has(r.incidentRef)){if(seen.get(r.incidentRef)!==fingerprint)return hold('CONFLICTING_INCIDENT_VERSIONS');duplicates++;continue}
   seen.set(r.incidentRef,fingerprint);
   const delivered=receipt(r.deliveryReceipt,keys.delivery,RECEIPT,'RECIPIENT_DELIVERED',scope,r,p.issuedAtMs);
   const ack=receipt(r.ackReceipt,keys.ack,RECEIPT,'AUTHENTICATED_OPERATOR_ACK',scope,r,p.issuedAtMs);
   const recovery=receipt(r.recoveryReceipt,keys.central,RECOVERY,'CENTRAL_RECOVERY_CONFIRMED',scope,r,p.issuedAtMs);
   for(const e of [delivered,ack,recovery])if(e){if(receipts.has(e.receiptRef))return hold('REUSED_RECEIPT');receipts.add(e.receiptRef)}
   if((r.notificationCustody==='DELIVERED')!==!!delivered||ack&&(!delivered||ack.occurredAtMs<delivered.occurredAtMs)||recovery&&r.condition!=='RECOVERY_OBSERVED')return hold('INCIDENT_RECEIPT_CONFLICT');
   const stale=end-r.observedAtMs>120000;
   let state;
   if(stale||r.condition==='UNKNOWN')state='FRESH_OBSERVATION_REQUIRED';
   else if(r.condition==='RECOVERY_OBSERVED')state=recovery?'CENTRAL_RECOVERY_CLAIM_REVIEW_ONLY':'CENTRAL_RECOVERY_CONFIRMATION_REQUIRED';
   else if(['UNKNOWN','CONFLICT'].includes(r.notificationCustody)||r.escalationCustody==='UNKNOWN')state='CUSTODY_RECONCILIATION_REQUIRED';
   else if(ack)state='OPERATOR_ACKNOWLEDGED_INCIDENT_OPEN';
   else if(end>=r.ackDueAtMs)state=r.escalationCustody==='NONE'?'ACK_OVERDUE_ESCALATION_REVIEW':'ESCALATION_ALREADY_IN_CUSTODY_REVIEW';
   else if(delivered)state='DELIVERED_AWAITING_OPERATOR_ACK';
   else state=r.notificationCustody==='NONE'?'NOTIFICATION_REVIEW_REQUIRED':'PENDING_NOTIFICATION_REVIEW';
   incidents.push({incidentRef:r.incidentRef,category:r.category,severity:r.severity,version:r.version,condition:r.condition,state,ageSeconds:Math.floor((end-r.openedAtMs)/1000),ackDueAtMs:r.ackDueAtMs,recipientReceiptVerified:!!delivered,operatorAckAttestationVerified:!!ack,centralRecoveryAttestationVerified:!!recovery,notificationReviewKey:dig(['QL552-NOTICE',r.incidentRef,scope.operatorDigest,r.version,r.notificationDigest]),escalationReviewKey:dig(['QL552-ESCALATE',r.incidentRef,scope.operatorDigest,r.version,r.notificationDigest])});
  }
  return {...flags,state:'INTERNAL_INCIDENT_REVIEW_ONLY',sourceApp:scope.sourceApp,sourceRevision:p.sourceRevision,expiresAtMs:Math.min(g.expiresAtMs,p.expiresAtMs),evidenceDigest:dig(packet),incidents,counts:{visible:incidents.length,duplicatesCollapsed:duplicates,ackOverdue:incidents.filter(i=>i.state==='ACK_OVERDUE_ESCALATION_REVIEW').length}};
 }catch{return hold('PRIVATE_INCIDENT_EVIDENCE_UNAVAILABLE_OR_INVALID')}
}

const WITNESS=['schema',...SC,'challenge','incidentRef','episodeRef','version','observationDigest',
 'recoveryReceiptRef','observedAtMs','outcome','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];

// Independent observer must recheck the same incident after central recovery.
// Returning this record does not close an incident or initiate a device action.
export async function ql579ReadRecovery({scope,policy,grant,incidentRef,readIncidents,readWitness,now=Date.now}={}){
 try{
  ({scope,policy,grant}=structuredClone({scope,policy,grant}));
  if(!hex(incidentRef)||new Set(['access','source','delivery','ack','central','witness']
    .map(role=>policy[role+'Pin'])).size!==6)return hold('INDEPENDENT_OBSERVER_REQUIRED');
  const key=pin(policy.witnessPublicKeyPem,policy.witnessPin);
  let packet;
  const review=await ql552ReviewIncidents({scope,policy,grant,now,readIncidents:async x=>{
    packet=structuredClone(await readIncidents(structuredClone(x)));
    return packet;
  }});
  const record=review.incidents?.find(x=>x.incidentRef===incidentRef);
  if(!record||record.state!=='CENTRAL_RECOVERY_CLAIM_REVIEW_ONLY'||
    !record.operatorAckAttestationVerified||!record.recipientReceiptVerified)
    return hold('DELIVERY_ACK_AND_RECOVERY_REQUIRED');
  const row=packet.payload.incidents.find(x=>x.incidentRef===incidentRef);
  const ack=row.ackReceipt.payload, recovery=row.recoveryReceipt.payload;
  if(recovery.occurredAtMs<ack.occurredAtMs||recovery.occurredAtMs<row.observedAtMs||
     (ack.occurredAtMs>row.ackDueAtMs&&row.escalationCustody!=='RECORDED')||
     !['NONE','RECORDED'].includes(row.escalationCustody))return hold('RECONCILE_ESCALATION_OR_ORDER');
  const start=now(),challenge=randomBytes(32).toString('hex');
  if(!ms(start)||start>=review.expiresAtMs)return hold('EXPIRED_INCIDENT');
  const query={...scope,challenge,incidentRef,episodeRef:row.episodeRef,version:row.version};
  let timer;
  const proof=structuredClone(await Promise.race([
   Promise.resolve(readWitness({...query})),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})
  ]).finally(()=>clearTimeout(timer)));
  const w=proof.payload,end=now();
  if(!ms(end)||end<start||end-start>5000||end>=review.expiresAtMs||!signed(proof,key,WITNESS)||
     w.schema!=='rosevear.comms.ql579.recovery-witness.v1'||!same(w,query,Object.keys(query))||
     w.recoveryReceiptRef!==recovery.receiptRef||w.observationDigest!==row.observationDigest||
     !ms(w.observedAtMs)||w.observedAtMs<start||w.observedAtMs<recovery.occurredAtMs||
     w.observedAtMs>w.issuedAtMs||!fresh(w,end)||w.outcome!=='RECOVERED'||!privacy(w))
    return hold('RECOVERY_WITNESS_DENIED');
  return {...flags,state:'RECOVERY_RECEIPTS_MATCHED',incidentRef,version:row.version,
   escalation:row.escalationCustody,ackReceiptRef:ack.receiptRef,recoveryReceiptRef:recovery.receiptRef,
   evidenceDigest:review.evidenceDigest,witnessDigest:dig(proof),expiresAtMs:Math.min(w.expiresAtMs,review.expiresAtMs)};
 }catch{return hold('PRIVATE_RECOVERY_UNAVAILABLE')}
}
