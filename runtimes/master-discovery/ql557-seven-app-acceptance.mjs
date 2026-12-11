/** QL557 — evidence review for seven independently owned applications.
 * Only trusted private adapters and independently enrolled pins may be supplied.
 * A signed evidence assertion is not proof of an actual live test: the reviewer
 * must independently inspect the referenced original artifacts. No live closure.
 */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
export const QL557_APPS=Object.freeze(['ai-data-platform','rosevear-comms-hub','rosevear-ai-hub','icamp','yw','devilndove','rosiedazzlers']);
const COMMON=['DEPLOYED_RUNTIME','LEAST_PRIVILEGE_IDENTITY','POSITIVE_EXCHANGE','FORGED_EXPIRED_REPLAY_DENIED','OUTAGE_RETRY_DEDUP','AUDIT_RECEIPT_READBACK'];
const BUSINESS=['ROLE_TENANT_BRAND_DENIED','VERSION_CONSENT_CANCEL_VETO','CUSTOMER_OPERATOR_JOURNEY','CONTROLLED_PROVIDER_DELIVERY_REPLY'];
export function ql557RequiredChecks(app){
 if(!QL557_APPS.includes(app))return [];
 return [...COMMON,...(app==='rosevear-ai-hub'?['ORIGINAL_HOST_WITNESS','RECOVERY_RTO_RPO']:app==='ai-data-platform'?['CENTRAL_MONITORING','RECOVERY_RTO_RPO']:app==='rosevear-comms-hub'?['DURABLE_PROVIDER_ACK','RECOVERY_RTO_RPO','PRIVATE_RUNTIME_WITNESS']:BUSINESS)];
}
const SC=['campaignRef','testScopeDigest'];
const GR=['schema',...SC,'mode','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const E=['schema',...SC,'app','deployedRevision','challenge','mode','checks','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const CHECK=['kind','result','artifactDigest','observedAtMs','measurement'];
const MEASURE=['rtoMs','rpoMs'];
const W=['schema',...SC,'app','challenge','evidenceDigest','mode','decision','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const ms=x=>nat(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=60000;
const flags={canSend:false,canRestore:false,canActivate:false,customerWrites:false,fieldCertified:false,canCloseMasterTracker:false};
const hold=reason=>({...flags,state:'HOLD',reason,applications:[],reviewedApplications:0});
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
async function bounded(fn,input){let timer;return await Promise.race([Promise.resolve().then(()=>fn(input)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),4000)})]).finally(()=>clearTimeout(timer))}
function validateChecks(rows,required,start,age){
 if(!Array.isArray(rows)||rows.length>required.length||new Set(rows.map(r=>r?.kind)).size!==rows.length)return false;
 const artifacts=new Set();
 for(const r of rows){
  if(!exact(r,CHECK)||!required.includes(r.kind)||!['PASS','FAIL','NOT_RUN'].includes(r.result))return false;
  if(r.result==='NOT_RUN'){if(r.artifactDigest!==null||r.observedAtMs!==null||r.measurement!==null)return false;continue}
  if(!hex(r.artifactDigest)||artifacts.has(r.artifactDigest)||!ms(r.observedAtMs)||r.observedAtMs>start||start-r.observedAtMs>age)return false;
  artifacts.add(r.artifactDigest);
  if(r.kind==='RECOVERY_RTO_RPO'&&r.result==='PASS'){if(!exact(r.measurement,MEASURE)||!nat(r.measurement.rtoMs)||!nat(r.measurement.rpoMs))return false}
  else if(r.measurement!==null)return false;
 }
 return true;
}
/** Independent owner-scoped app evidence + separate witness per app.
 * All seven pins and exact deployment revisions are pre-enrolled server policy,
 * not supplied by a customer. Missing evidence is reported, never fabricated.
 * This reviews a controlled evidence campaign; no operational acceptance or
 * automatic tracker closure even when every signed assertion passes.
 */
export async function ql557ReviewAcceptance({scope,policy,authorization,readEvidence,reviewEvidence,now=()=>Date.now()}={}){
 try{
  if(!exact(scope,SC)||!SC.every(k=>hex(scope[k]))||!same(policy,scope,SC)||!exact(policy.apps,QL557_APPS)||!ms(policy.maximumEvidenceAgeMs)||policy.maximumEvidenceAgeMs>86400000||typeof readEvidence!=='function'||typeof reviewEvidence!=='function')return hold('EXACT_SEVEN_APP_POLICY_REQUIRED');
  const configs=QL557_APPS.map(app=>policy.apps[app]);
  if(configs.some(c=>!exact(c,['revision','sourcePin','sourcePublicKeyPem'])||!sha(c.revision)))return hold('EXACT_DEPLOYMENT_REVISIONS_REQUIRED');
  const pins=[policy.accessPin,policy.witnessPin,...configs.map(c=>c.sourcePin)];
  if(new Set(pins).size!==pins.length)return hold('INDEPENDENT_AUTHORITIES_REQUIRED');
  const access=pin(policy.accessPublicKeyPem,policy.accessPin),witness=pin(policy.witnessPublicKeyPem,policy.witnessPin),keys=configs.map(c=>pin(c.sourcePublicKeyPem,c.sourcePin)),start=now();
  if(!ms(start)||!signed(authorization,access,GR))return hold('SIGNED_CAMPAIGN_GRANT_REQUIRED');
  const g=authorization.payload;
  if(g.schema!=='rosevear.comms.ql557.campaign-grant.v1'||!same(g,scope,SC)||g.mode!=='CONTROLLED_OPERATIONAL_EVIDENCE_REVIEW'||!fresh(g,start)||!privacy(g))return hold('CAMPAIGN_SCOPE_DENIED');
  const apps=await Promise.all(QL557_APPS.map(async(app,i)=>{
   const required=ql557RequiredChecks(app),missing=()=>required.map(kind=>({kind,result:'MISSING'}));
   const deny=reason=>({app,expectedRevision:configs[i].revision,state:'EVIDENCE_UNVERIFIED',reason,checks:missing(),artifactDigests:[]});
   try{
    const s=now(),challenge=randomBytes(32).toString('hex');
    if(!ms(s)||s<start||!fresh(g,s))return deny('GRANT_EXPIRED');
    const packet=await bounded(readEvidence,{...scope,app,challenge,mode:g.mode}),end=now(),p=packet?.payload;
    if(!ms(end)||end<s||end-s>4000||!fresh(g,end)||!signed(packet,keys[i],E)||p.schema!=='rosevear.comms.ql557.app-evidence.v1'||!same(p,scope,SC)||p.app!==app||p.deployedRevision!==configs[i].revision||p.challenge!==challenge||p.mode!==g.mode||!fresh(p,end)||p.issuedAtMs<s||!privacy(p)||!validateChecks(p.checks,required,end,policy.maximumEvidenceAgeMs))return deny('SOURCE_EVIDENCE_INVALID_OR_MISSING');
    const evidenceDigest=dig(packet),reviewStart=now(),reviewChallenge=randomBytes(32).toString('hex');
    if(!fresh(g,reviewStart)||!fresh(p,reviewStart))return deny('SOURCE_EVIDENCE_EXPIRED');
    const receipt=await bounded(reviewEvidence,{...scope,app,challenge:reviewChallenge,mode:g.mode,evidenceDigest,evidence:structuredClone(p)}),last=now(),w=receipt?.payload;
    if(!ms(last)||last<reviewStart||last-reviewStart>4000||!fresh(g,last)||!fresh(p,last)||!signed(receipt,witness,W)||w.schema!=='rosevear.comms.ql557.independent-review.v1'||!same(w,scope,SC)||w.app!==app||w.challenge!==reviewChallenge||w.mode!==g.mode||w.evidenceDigest!==evidenceDigest||w.decision!=='ORIGINAL_ARTIFACTS_REVIEWED'||!fresh(w,last)||w.issuedAtMs<reviewStart||!privacy(w))return deny('INDEPENDENT_ARTIFACT_REVIEW_REQUIRED');
    const checks=required.map(kind=>p.checks.find(r=>r.kind===kind)??{kind,result:'MISSING'});
    return {app,expectedRevision:configs[i].revision,state:checks.every(c=>c.result==='PASS')?'SIGNED_ASSERTIONS_COMPLETE':'SIGNED_ASSERTIONS_INCOMPLETE',checks,evidenceDigest,witnessDigest:dig(receipt),artifactDigests:p.checks.filter(c=>c.artifactDigest!==null).map(c=>c.artifactDigest),expiresAtMs:Math.min(g.expiresAtMs,p.expiresAtMs,w.expiresAtMs)};
   }catch{return deny('PRIVATE_EVIDENCE_OR_REVIEW_UNAVAILABLE')}
  }));
  const final=now();if(!ms(final)||final<start||!fresh(g,final))return hold('CAMPAIGN_EXPIRED');
  const digests=apps.flatMap(a=>a.artifactDigests);
  if(new Set(digests).size!==digests.length)return hold('CROSS_APP_ARTIFACT_REUSE_DENIED');
  const applications=apps.map(({artifactDigests,...a})=>a.expiresAtMs!==undefined&&a.expiresAtMs<=final?{app:a.app,expectedRevision:a.expectedRevision,state:'EVIDENCE_UNVERIFIED',reason:'EVIDENCE_EXPIRED',checks:ql557RequiredChecks(a.app).map(kind=>({kind,result:'MISSING'}))}:a);
  const reviewedApplications=applications.filter(a=>a.state.startsWith('SIGNED_ASSERTIONS_')).length;
  const completeApplications=applications.filter(a=>a.state==='SIGNED_ASSERTIONS_COMPLETE').length;
  return {...flags,state:completeApplications===7?'SEVEN_APP_SIGNED_ASSERTIONS_REVIEW_ONLY':'SEVEN_APP_EVIDENCE_INCOMPLETE',applications,reviewedApplications,completeApplications,missingOrFailedChecks:applications.reduce((n,a)=>n+a.checks.filter(c=>c.result!=='PASS').length,0)};
 }catch{return hold('CAMPAIGN_POLICY_OR_EVIDENCE_UNAVAILABLE')}
}
