/** QL567 — seven-source signed aggregate and independently signed central
 * committed-receipt review. Protocol 1.2 source shape follows AIDP Build430.
 * Central receipt envelope is a proposed adapter contract, not a deployed API.
 * No network, activation, source writes or synthetic certification. */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
export const QL567_APPS=Object.freeze(['ai-data-platform','rosevear-ai-hub','rosevear-comms-hub','icamp','yw','devilndove','rosiedazzlers']);
const F=['schema','protocolVersion','appId','sourceCommit','eventId','nonce','issuedAtMs','expiresAtMs','state','challenge','metricsWindowSeconds','metrics','sysop','dataClass','tenantId','authorizesAction'];
const M=['requests','serverErrors','jobsCompleted','jobsFailed','queueDepth','latencyP95Ms','activeSessions'];
const S=['eventKind','observedAtMs','processUptimeSec','restartCount','lastRestartAtMs','bootTimeMs','rebootIsIndependentlyWitnessed'];
const A=['schema','issuer','appId','sourceCommit','eventId','nonce','challenge','sampleDigest','receiptId','readbackDigest','committedReadback','issuedAtMs','expiresAtMs','authorizesAction'];
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=(x,n=64)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>=0;
const bounded=x=>x===null||(ms(x)&&x<=2147483647);
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const fresh=(p,t)=>ms(p?.issuedAtMs)&&ms(p?.expiresAtMs)&&p.issuedAtMs<=t&&t-p.issuedAtMs<=90000&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=90000;
function pin(p){const k=createPublicKey(p.publicKeyPem);if(k.asymmetricKeyType!=='ed25519'||!hex(p.pin)||hash(k.export({type:'spki',format:'der'}))!==p.pin)throw Error('PIN');return k}
function signed(p,k,fields){return exact(p,['payload','signature'])&&exact(p.payload,fields)&&hex(p.signature,128)&&verify(null,Buffer.from(canonicalize(p.payload)),k,Buffer.from(p.signature,'hex'))}
const flags={fieldCertified:false,liveTransportVerified:false,authorizesAction:false,receiverActivated:false};
/** Receipts are review assertions, not actual physical/runtime evidence. */
export function ql567ReviewSevenSources({sources,central,records,nowMs=Date.now()}={}){
 const unknown=(appId,reason)=>({appId,state:'UNKNOWN',admission:'UNVERIFIED',reason,metrics:Object.fromEntries(M.map(k=>[k,null]))});
 try{
  if(!ms(nowMs)||!exact(sources,QL567_APPS)||!Array.isArray(records)||records.length>7)throw Error('SCOPE');
  const pins=QL567_APPS.map(a=>sources[a].pin);
  if(new Set([...pins,central.pin]).size!==8)throw Error('INDEPENDENT_PINS');
  const ck=pin(central),keys=Object.fromEntries(QL567_APPS.map(a=>[a,pin(sources[a])]));
  if(QL567_APPS.some(a=>!hex(sources[a].expectedCommit,40)||!hex(sources[a].challenge)))throw Error('EXPECTED_SCOPE');
  if(new Set(QL567_APPS.map(a=>sources[a].challenge)).size!==7)throw Error('CHALLENGE_REUSE');
  const seen=new Set(),events=new Set(),nonces=new Set(),receipts=new Set(),readbacks=new Set(),rows=[];
  for(const record of records){
   if(!exact(record,['sample','ack'])||!QL567_APPS.includes(record.sample?.payload?.appId))throw Error('RECORD_SCOPE');
   const p=record.sample.payload,a=p.appId,k=keys[a],expected=sources[a];
   if(seen.has(a))throw Error('DUPLICATE_SOURCE');seen.add(a);
   const s=p.sysop;
   if(!signed(record.sample,k,F)||p.schema!=='rosevear.sysop.statistics.v1'||p.protocolVersion!=='1.2'||p.sourceCommit!==expected.expectedCommit||p.challenge!==expected.challenge||!fresh(p,nowMs)||typeof p.eventId!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(p.eventId)||!hex(p.nonce,32)||!['HEALTHY','DEGRADED','UNHEALTHY','UNKNOWN'].includes(p.state)||!ms(p.metricsWindowSeconds)||p.metricsWindowSeconds<60||p.metricsWindowSeconds>86400||!exact(p.metrics,M)||!M.every(k=>bounded(p.metrics[k]))||!exact(s,S)||!['HEARTBEAT','PROCESS_RESTART_OBSERVED','HOST_BOOT_OBSERVED','SCHEDULED_MAINTENANCE_OBSERVED','BACKUP_VERIFY_OBSERVED','INCIDENT_OBSERVED'].includes(s.eventKind)||!ms(s.observedAtMs)||s.observedAtMs>nowMs||nowMs-s.observedAtMs>90000||!bounded(s.processUptimeSec)||!bounded(s.restartCount)||!['lastRestartAtMs','bootTimeMs'].every(k=>s[k]===null||(ms(s[k])&&s[k]<=nowMs))||s.rebootIsIndependentlyWitnessed!==false||(a!=='rosevear-ai-hub'&&(s.bootTimeMs!==null||s.eventKind==='HOST_BOOT_OBSERVED'))||p.dataClass!=='NON_SENSITIVE_AGGREGATE'||p.tenantId!==null||p.authorizesAction!==false){rows.push(unknown(a,'SOURCE_SIGNATURE_SCOPE_OR_FRESHNESS_DENIED'));continue}
   if(events.has(p.eventId)||nonces.has(p.nonce))throw Error('DUPLICATE_SAMPLE');events.add(p.eventId);nonces.add(p.nonce);
   const ack=record.ack,b=ack?.payload;
   if(!signed(ack,ck,A)||b.schema!=='rosevear.comms.ql567.central-readback.v1'||b.issuer!=='ai-data-platform'||!['appId','sourceCommit','eventId','nonce','challenge'].every(k=>b[k]===p[k])||b.sampleDigest!==dig(record.sample)||!hex(b.receiptId)||!hex(b.readbackDigest)||b.committedReadback!==true||b.authorizesAction!==false||!fresh(b,nowMs)||b.issuedAtMs<p.issuedAtMs){rows.push(unknown(a,'INDEPENDENT_CENTRAL_RECEIPT_REQUIRED'));continue}
   if(receipts.has(b.receiptId)||readbacks.has(b.readbackDigest))throw Error('DUPLICATE_RECEIPT');receipts.add(b.receiptId);readbacks.add(b.readbackDigest);
   rows.push({appId:a,state:p.state,admission:'SIGNED_READBACK_REVIEW_ONLY',metrics:{...p.metrics},sourceCommit:p.sourceCommit,receiptId:b.receiptId,expiresAtMs:Math.min(p.expiresAtMs,b.expiresAtMs)});
  }
  const result=QL567_APPS.map(a=>rows.find(r=>r.appId===a)??unknown(a,'NO_SAMPLE'));
  return {...flags,state:'SEVEN_SOURCE_REVIEW_ONLY',rows:result,reviewedCount:result.filter(r=>r.admission==='SIGNED_READBACK_REVIEW_ONLY').length};
 }catch{return {...flags,state:'HOLD',rows:QL567_APPS.map(a=>unknown(a,'BATCH_SCOPE_OR_REPLAY_DENIED')),reviewedCount:0}}
}
