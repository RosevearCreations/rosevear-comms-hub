/** QL555 private localized, plain-text customer draft review. No dispatch or customer mutation. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql554ReviewSendPreference} from './ql554-self-service-preferences.mjs';
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const SC=['sourceApp','tenantDigest','brandDigest','subjectDigest','operatorDigest'];
const GR=['schema',...SC,'grantRef','permission','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const FACT=['schema',...SC,'grantRef','challenge','sourceRevision','recordRef','recordVersion','kind','status','locale','channel','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const REV=['schema',...SC,'challenge','draftDigest','decision','languageReviewed','plainLanguageReviewed','accessibilityReviewed','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const labels={
 'en-CA':{BOOKING:'booking',STAY:'stay',SERVICE_REQUEST:'service request',QUOTE:'quote',WORK_ORDER:'work order',ORDER:'order',CUSTOM_ORDER:'custom order',REPAIR:'repair',DETAIL_JOB:'detailing service'},
 'fr-CA':{BOOKING:'réservation',STAY:'séjour',SERVICE_REQUEST:'demande de service',QUOTE:'devis',WORK_ORDER:'ordre de travail',ORDER:'commande',CUSTOM_ORDER:'commande personnalisée',REPAIR:'réparation',DETAIL_JOB:'service d’esthétique automobile'}
};
const statuses={
 'en-CA':{REQUESTED:'Requested',PENDING:'Pending review',CONFIRMED:'Confirmed',IN_PROGRESS:'In progress',COMPLETED:'Completed',CANCELLED:'Cancelled'},
 'fr-CA':{REQUESTED:'Demande reçue',PENDING:'En attente de vérification',CONFIRMED:'Confirmation reçue',IN_PROGRESS:'En cours',COMPLETED:'Terminé',CANCELLED:'Annulé'}
};
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(p,s,k)=>k.every(x=>p[x]===s[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
const flags={canSend:false,dispatchAuthorized:false,customerWrites:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason,draft:null,humanApprovalVerified:false});
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
async function bounded(fn,input){let timer;return await Promise.race([Promise.resolve().then(()=>fn(input)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer))}
function render(p,brand){const l=labels[p.locale][p.kind],s=statuses[p.locale][p.status];return p.locale==='en-CA'?{subject:brand+' — '+l+' update',text:brand+'\nRecord: '+l+'\nStatus: '+s+'\nPlease contact us if you have questions.'}:{subject:brand+' — suivi : '+l,text:brand+'\nDossier : '+l+'\nÉtat : '+s+'\nCommuniquez avec nous si vous avez des questions.'}}
/** Policy and adapters must come from independently enrolled private runtime.
 * Fixed status-only language; no machine-generated promises, arbitrary customer data or HTML.
 * Locale is a source-owned fact, not a browser or operator fallback. */
export async function ql555ReviewLocalizedDraft({scope,policy,grant,request,readFacts,reviewDraft,preference,now=()=>Date.now()}={}){
 try{
  if(!exact(scope,SC)||!APPS.includes(scope.sourceApp)||!SC.slice(1).every(k=>hex(scope[k]))||!policy||!same(policy,scope,SC.slice(0,3))||!/^[a-f0-9]{40}$/.test(policy.sourceRevision??'')||typeof policy.brandName!=='string'||! /^[\p{L}\p{N} &.'’\-]{1,80}$/u.test(policy.brandName)||!exact(request,['recordRef','recordVersion','channel','locale'])||!hex(request.recordRef)||!ms(request.recordVersion)||!['email','sms'].includes(request.channel)||!Object.hasOwn(labels,request.locale)||typeof readFacts!=='function'||typeof reviewDraft!=='function')return hold('EXACT_SUPPORTED_SCOPE_REQUIRED');
  const roles=['access','source','review'];if(new Set(roles.map(k=>policy[k+'Pin'])).size!==roles.length)return hold('INDEPENDENT_AUTHORITIES_REQUIRED');
  const keys=Object.fromEntries(roles.map(k=>[k,pin(policy[k+'PublicKeyPem'],policy[k+'Pin'])])),start=now();
  if(!ms(start)||!signed(grant,keys.access,GR))return hold('SIGNED_OPERATOR_GRANT_REQUIRED');
  const g=grant.payload;if(g.schema!=='rosevear.comms.ql555.grant.v1'||!same(g,scope,SC)||!hex(g.grantRef)||g.permission!=='REVIEW_LOCALIZED_DRAFT_ONLY'||!fresh(g,start)||!privacy(g))return hold('CURRENT_GRANT_REQUIRED');
  const challenge=randomBytes(32).toString('hex'),packet=await bounded(readFacts,{...scope,...request,grant,challenge}),end=now(),p=packet?.payload;
  if(!ms(end)||end<start||end-start>5000||!fresh(g,end)||!signed(packet,keys.source,FACT)||p.schema!=='rosevear.comms.ql555.source-facts.v1'||!same(p,scope,SC)||!same(p,request,Object.keys(request))||p.grantRef!==g.grantRef||p.challenge!==challenge||p.sourceRevision!==policy.sourceRevision||!fresh(p,end)||p.issuedAtMs<start||!privacy(p)||!Object.hasOwn(labels[p.locale],p.kind)||!Object.hasOwn(statuses[p.locale],p.status))return hold('CURRENT_SOURCE_FACTS_REQUIRED');
  const expiry=Math.min(g.expiresAtMs,p.expiresAtMs),draft={schema:'rosevear.comms.ql555.plain-text-draft.v1',...scope,...request,brandName:policy.brandName,language:p.locale,direction:'ltr',format:'text/plain',...render(p,policy.brandName),sourceRevision:p.sourceRevision,sourceEvidenceDigest:dig(packet),expiresAtMs:expiry},draftDigest=dig(draft);
  const reviewStart=now(),reviewChallenge=randomBytes(32).toString('hex');if(reviewStart>=expiry)return hold('DRAFT_EXPIRED');
  const receipt=await bounded(reviewDraft,{draft:structuredClone(draft),draftDigest,challenge:reviewChallenge}),reviewEnd=now(),a=receipt?.payload;
  if(!ms(reviewEnd)||reviewEnd<reviewStart||reviewEnd-reviewStart>5000||reviewEnd>=expiry||!signed(receipt,keys.review,REV)||a.schema!=='rosevear.comms.ql555.human-review.v1'||!same(a,scope,SC)||a.challenge!==reviewChallenge||a.draftDigest!==draftDigest||!fresh(a,reviewEnd)||a.issuedAtMs<reviewStart||!privacy(a)||a.decision!=='APPROVE_DRAFT'||a.languageReviewed!==true||a.plainLanguageReviewed!==true||a.accessibilityReviewed!==true)return hold('HUMAN_LANGUAGE_ACCESSIBILITY_REVIEW_REQUIRED');
  // Mandatory extra veto using existing preference and source consent checks.
  const s={sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,brandDigest:scope.brandDigest,subjectDigest:scope.subjectDigest};
  if(!preference||!same(preference.policy,policy,['sourceApp','tenantDigest','brandDigest','sourceRevision','sourcePin'])||!same(preference.request,scope,['sourceApp','tenantDigest','subjectDigest'])||preference.request.channel!==request.channel)return hold('EXACT_DRAFT_CONSENT_BINDING_REQUIRED');
  const consent=await ql554ReviewSendPreference({...preference,request:{...preference.request,contentDigest:draftDigest},scope:s,phase:'BEFORE_SEND',now}),last=now();
  if(!ms(last)||last<reviewEnd||last>=Math.min(expiry,a.expiresAtMs)||consent.state!=='SOURCE_PREFERENCE_PRECHECK_ONLY')return hold('CURRENT_CONSENT_OR_PREFERENCE_VETO');
  return {...flags,state:'HUMAN_REVIEWED_LOCALIZED_DRAFT_ONLY',draft,draftDigest,humanApprovalVerified:true,reviewEvidenceDigest:dig(receipt),preferenceEvidenceDigest:consent.evidenceDigest,expiresAtMs:Math.min(expiry,a.expiresAtMs,consent.expiresAtMs)};
 }catch{return hold('PRIVATE_LOCALIZED_REVIEW_UNAVAILABLE_OR_INVALID')}
}
