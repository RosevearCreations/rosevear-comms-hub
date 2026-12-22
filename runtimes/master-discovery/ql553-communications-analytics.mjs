/** QL553: private, signed, scope-specific communications analytics.
 * No customer content, recipient identifiers, cross-tenant merging, billing or sending. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
const APPS=['icamp','yw','rosiedazzlers','devilndove'];
const SCOPE=['sourceApp','tenantDigest','brandDigest','operatorDigest'];
const GRANT=['schema',...SCOPE,'grantRef','permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const SNAP=['schema',...SCOPE,'grantRef','challenge','sourceRevision','fromMs','toMs','coverage','samples','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const ROW=['attemptRef','providerRef','channel','occurredAtMs','status','latencyMs','cost'];
const COST=['schema','sourceApp','tenantDigest','brandDigest','attemptRef','providerRef','chargeRef','currency','minorUnits','approval','occurredAtMs','customerDataIncluded','authorityTransfer'];
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const ms=x=>nat(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(p,s,k)=>k.every(x=>p[x]===s[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
const flags={canSend:false,canBill:false,canWriteLedger:false,customerDataIncluded:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason,summary:null,providers:[]});
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
const blank=()=>({attempts:0,delivered:0,failed:0,pending:0,unknown:0,latencySamples:0,latencyTotalMs:0,missingLatency:0,approvedCostSamples:0,missingCost:0,approvedCostMinorUnits:{}});
function add(a,r,c){a.attempts++;a[r.status.toLowerCase()]++;if(r.latencyMs===null)a.missingLatency++;else{a.latencySamples++;a.latencyTotalMs+=r.latencyMs;}if(c===null)a.missingCost++;else{a.approvedCostSamples++;const next=(a.approvedCostMinorUnits[c.currency]??0)+c.minorUnits;if(!nat(next))throw Error('COST_OVERFLOW');a.approvedCostMinorUnits[c.currency]=next;}}
function finish(a){const {latencyTotalMs,...rest}=a;return {...rest,deliveryRate:a.attempts===0?null:a.delivered/a.attempts,failureRate:a.attempts===0?null:a.failed/a.attempts,meanDeliveryLatencyMs:a.latencySamples===0?null:latencyTotalMs/a.latencySamples,costCoverage:a.approvedCostSamples===0?'NO_APPROVED_COST_SAMPLES':a.missingCost?'PARTIAL':'COMPLETE_FOR_RETURNED_ATTEMPTS'}}
export async function ql553ReadAnalytics({scope,policy,grant,fromMs,toMs,readSamples,now=()=>Date.now()}={}){
 try{
  if(!exact(scope,SCOPE)||!APPS.includes(scope.sourceApp)||!SCOPE.slice(1).every(k=>hex(scope[k]))||!policy||!same(policy,scope,SCOPE.slice(0,3))||!/^[a-f0-9]{40}$/.test(policy.sourceRevision??'')||!ms(fromMs)||!ms(toMs)||fromMs>=toMs||toMs-fromMs>31*86400000||typeof readSamples!=='function')return hold('EXACT_SCOPE_AND_WINDOW_REQUIRED');
  const roles=['access','source','cost'];if(new Set(roles.map(k=>policy[k+'Pin'])).size!==roles.length)return hold('INDEPENDENT_AUTHORITY_REQUIRED');
  const keys=Object.fromEntries(roles.map(k=>[k,pin(policy[k+'PublicKeyPem'],policy[k+'Pin'])])),start=now();
  if(!ms(start)||toMs>start||!signed(grant,keys.access,GRANT))return hold('SIGNED_GRANT_REQUIRED');
  const g=grant.payload;
  if(g.schema!=='rosevear.comms.ql553.analytics-grant.v1'||!same(g,scope,SCOPE)||!hex(g.grantRef)||g.permission!=='REVIEW_COMMUNICATIONS_ANALYTICS_ONLY'||!fresh(g,start)||!privacy(g))return hold('CURRENT_SCOPE_GRANT_REQUIRED');
  const challenge=randomBytes(32).toString('hex');let timer;
  const packet=await Promise.race([Promise.resolve().then(()=>readSamples({...scope,grant,challenge,fromMs,toMs})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now();
  if(!ms(end)||end<start||end-start>5000||!fresh(g,end)||!signed(packet,keys.source,SNAP))return hold('SIGNED_CURRENT_SNAPSHOT_REQUIRED');
  const p=packet.payload;
  if(p.schema!=='rosevear.comms.ql553.analytics-snapshot.v1'||!same(p,scope,SCOPE)||p.grantRef!==g.grantRef||p.challenge!==challenge||p.sourceRevision!==policy.sourceRevision||p.fromMs!==fromMs||p.toMs!==toMs||!fresh(p,end)||p.issuedAtMs<start||!privacy(p)||!['COMPLETE','PARTIAL','UNKNOWN'].includes(p.coverage)||!Array.isArray(p.samples)||p.samples.length>10000)return hold('SCOPE_OR_SNAPSHOT_DENIED');
  const seen=new Map(),charges=new Set(),groups=new Map(),total=blank();let duplicatesCollapsed=0;
  for(const row of p.samples){
   if(!exact(row,ROW)||!hex(row.attemptRef)||!hex(row.providerRef)||!['EMAIL','SMS','VOICE','WEB'].includes(row.channel)||!ms(row.occurredAtMs)||row.occurredAtMs<fromMs||row.occurredAtMs>=toMs||!['DELIVERED','FAILED','PENDING','UNKNOWN'].includes(row.status)||!(row.latencyMs===null||row.status==='DELIVERED'&&nat(row.latencyMs)&&row.latencyMs<=31*86400000))return hold('INVALID_SAMPLE');
   const fingerprint=dig(row);if(seen.has(row.attemptRef)){if(seen.get(row.attemptRef)!==fingerprint)return hold('CONFLICTING_ATTEMPT');duplicatesCollapsed++;continue}seen.set(row.attemptRef,fingerprint);
   let c=null;
   if(row.cost!==null){if(!signed(row.cost,keys.cost,COST))return hold('UNVERIFIED_COST');c=row.cost.payload;if(c.schema!=='rosevear.comms.ql553.approved-cost.v1'||!same(c,scope,SCOPE.slice(0,3))||!same(c,row,['attemptRef','providerRef'])||!hex(c.chargeRef)||charges.has(c.chargeRef)||!['CAD','USD','EUR','GBP'].includes(c.currency)||!nat(c.minorUnits)||c.approval!=='APPROVED_ATTRIBUTION'||!ms(c.occurredAtMs)||c.occurredAtMs<row.occurredAtMs||c.occurredAtMs>p.issuedAtMs||!privacy(c))return hold('COST_SCOPE_OR_DUPLICATE_DENIED');charges.add(c.chargeRef)}
   const k=row.providerRef+':'+row.channel;if(!groups.has(k))groups.set(k,{providerRef:row.providerRef,channel:row.channel,stats:blank()});add(groups.get(k).stats,row,c);add(total,row,c);
  }
  return {...flags,state:'SCOPED_ANALYTICS_REVIEW_ONLY',sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,brandDigest:scope.brandDigest,sourceRevision:p.sourceRevision,fromMs,toMs,coverage:p.coverage,empty:total.attempts===0,duplicatesCollapsed,summary:finish(total),providers:[...groups.values()].sort((a,b)=>(a.providerRef+':'+a.channel).localeCompare(b.providerRef+':'+b.channel)).map(x=>({providerRef:x.providerRef,channel:x.channel,...finish(x.stats)})),evidenceDigest:dig(packet),expiresAtMs:Math.min(g.expiresAtMs,p.expiresAtMs)};
 }catch{return hold('PRIVATE_ANALYTICS_UNAVAILABLE_OR_INVALID')}
}

// QL578: ask the separately enrolled AI Data Platform for its committed
// digest without sending it the expected answer or any provider line items.
const CENTRAL=['schema',...SCOPE,'challenge','fromMs','toMs','sourceRevision','aggregateDigest',
 'receiptRef','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
export async function ql578ReconcileCosts({scope,policy,grant,fromMs,toMs,readSamples,readCentral,now=Date.now}={}){
 try{
  ({scope,policy,grant}=structuredClone({scope,policy,grant}));
  if(new Set([policy.centralPin,policy.accessPin,policy.sourcePin,policy.costPin]).size!==4)
   return hold('INDEPENDENT_CENTRAL_PIN_REQUIRED');
  const key=pin(policy.centralPublicKeyPem,policy.centralPin);
  const local=await ql553ReadAnalytics({scope,policy,grant,fromMs,toMs,now,
   readSamples:async x=>structuredClone(await readSamples(structuredClone(x)))});
  if(!local.summary)return local;
  const {sourceRevision,coverage,summary,providers}=local;
  const challenge=randomBytes(32).toString('hex'),start=now();
  if(!ms(start)||start>=local.expiresAtMs)return hold('STALE_ANALYTICS');
  let timer;
  const packet=structuredClone(await Promise.race([
   Promise.resolve(readCentral({...scope,challenge,fromMs,toMs,sourceRevision})),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})
  ]).finally(()=>clearTimeout(timer)));
  const p=packet.payload,end=now();
  if(!ms(end)||end<start||end-start>5000||end>=local.expiresAtMs||!signed(packet,key,CENTRAL)||
   p.schema!=='rosevear.aidp.ql578.committed-analytics.v1'||!same(p,scope,SCOPE)||!privacy(p)||
   p.sourceRevision!==sourceRevision||p.challenge!==challenge||p.fromMs!==fromMs||p.toMs!==toMs||
   !hex(p.receiptRef)||!fresh(p,end)||p.issuedAtMs<start)return hold('CENTRAL_ANALYTICS_UNVERIFIED');
  const aggregateDigest=dig({scope,sourceRevision,fromMs,toMs,coverage,summary,providers});
  if(p.aggregateDigest!==aggregateDigest)return hold('CENTRAL_TOTALS_DIFFER');
  return {...local,state:coverage==='COMPLETE'&&!local.empty&&summary.missingCost===0?
   'MATCHED_RETURNED_COSTS':'MATCHED_PARTIAL_OR_EMPTY',aggregateDigest,receiptRef:p.receiptRef,
   expiresAtMs:Math.min(local.expiresAtMs,p.expiresAtMs)};
 }catch{return hold('CENTRAL_READ_UNAVAILABLE')}
}
