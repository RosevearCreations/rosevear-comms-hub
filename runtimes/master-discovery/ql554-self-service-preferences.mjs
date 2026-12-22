/** QL554 private source-owned preference review and send/retry veto.
 * Trusted server adapters only; no browser-supplied policy, no dispatch or direct database writes.
 * Customer intent is not an applied preference: only the owning source can commit.
 */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql536ReviewCurrentConsent} from './ql536-source-consent.mjs';
const APPS=['icamp','yw','rosiedazzlers','devilndove'];
const CHANNELS=['email','sms','voice'];
const SC=['sourceApp','tenantDigest','brandDigest','subjectDigest'];
const INTENT=['schema',...SC,'intentRef','expectedVersion','channel','choice','quiet','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const SNAP=['schema',...SC,'challenge','sourceRevision','preferenceVersion','channels','quiet','globalUnsubscribe','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const ROW=['channel','choice'];
const QUIET=['timeZone','startMinute','endMinute'];
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const ms=x=>nat(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(p,s,k)=>k.every(x=>p[x]===s[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000;
const flags={canSend:false,customerWrites:false,preferenceApplied:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason,preference:null});
const validScope=s=>exact(s,SC)&&APPS.includes(s.sourceApp)&&SC.slice(1).every(k=>hex(s[k]));
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
function validQuiet(q){if(q===null)return true;if(!exact(q,QUIET)||typeof q.timeZone!=='string'||q.timeZone.length>80||!nat(q.startMinute)||q.startMinute>=1440||!nat(q.endMinute)||q.endMinute>=1440||q.startMinute===q.endMinute)return false;try{new Intl.DateTimeFormat('en-CA',{timeZone:q.timeZone});return true}catch{return false}}
function quietNow(q,t){if(q===null)return false;const parts=new Intl.DateTimeFormat('en-CA',{timeZone:q.timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(t));const minute=Number(parts.find(x=>x.type==='hour').value)*60+Number(parts.find(x=>x.type==='minute').value);return q.startMinute<q.endMinute?minute>=q.startMinute&&minute<q.endMinute:minute>=q.startMinute||minute<q.endMinute}
async function current(scope,policy,readPreferences,now){
 if(!validScope(scope)||!policy||!same(policy,scope,SC.slice(0,3))||!/^[a-f0-9]{40}$/.test(policy.sourceRevision??'')||!ms(policy.minimumPreferenceVersion)||typeof readPreferences!=='function')throw Error('SCOPE');
 const key=pin(policy.sourcePublicKeyPem,policy.sourcePin),start=now(),challenge=randomBytes(32).toString('hex');let timer;
 if(!ms(start))throw Error('CLOCK');
 const packet=structuredClone(await Promise.race([Promise.resolve().then(()=>readPreferences({...scope,challenge})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer)));
 const end=now(),p=packet?.payload;
 if(!ms(end)||end<start||end-start>5000||!signed(packet,key,SNAP)||p.schema!=='rosevear.comms.ql554.preference-snapshot.v1'||!same(p,scope,SC)||p.challenge!==challenge||p.sourceRevision!==policy.sourceRevision||!fresh(p,end)||p.issuedAtMs<start||!privacy(p)||!ms(p.preferenceVersion)||p.preferenceVersion<policy.minimumPreferenceVersion||typeof p.globalUnsubscribe!=='boolean'||!validQuiet(p.quiet)||!Array.isArray(p.channels)||p.channels.length!==CHANNELS.length||new Set(p.channels.map(r=>r?.channel)).size!==CHANNELS.length||p.channels.some(r=>!exact(r,ROW)||!CHANNELS.includes(r.channel)||!['OPT_IN','OPT_OUT','UNKNOWN'].includes(r.choice)))throw Error('SNAPSHOT');
 return {p,evidenceDigest:dig(packet)};
}
/** Validate a customer-session authority's signed exact intent and current source version.
 * No preference is written here; caller must use source's authenticated compare-and-set,
 * and verify committed readback before displaying success. */
export async function ql554ReviewPreferenceChange({scope,policy,intent,readPreferences,now=()=>Date.now()}={}){
 try{
  ({scope,policy,intent}=structuredClone({scope,policy,intent}));
  if(!validScope(scope)||!policy||!same(policy,scope,SC.slice(0,3))||policy.customerIntentPin===policy.sourcePin)return hold('INDEPENDENT_CUSTOMER_SESSION_AUTHORITY_REQUIRED');
  const key=pin(policy.customerIntentPublicKeyPem,policy.customerIntentPin),start=now();
  if(!ms(start)||!signed(intent,key,INTENT))return hold('SIGNED_CUSTOMER_INTENT_REQUIRED');
  const i=intent.payload;
  if(i.schema!=='rosevear.comms.ql554.customer-intent.v1'||!same(i,scope,SC)||!hex(i.intentRef)||!ms(i.expectedVersion)||!fresh(i,start)||!privacy(i)||!CHANNELS.includes(i.channel)||!['OPT_IN','OPT_OUT'].includes(i.choice)||!validQuiet(i.quiet))return hold('CUSTOMER_INTENT_SCOPE_DENIED');
  const {p,evidenceDigest}=await current(scope,policy,readPreferences,now),end=now();
  if(!ms(end)||end<start||!fresh(i,end)||!fresh(p,end)||p.preferenceVersion!==i.expectedVersion)return hold('PREFERENCE_VERSION_OR_INTENT_STALE');
  if(p.globalUnsubscribe&&i.choice==='OPT_IN')return hold('GLOBAL_UNSUBSCRIBE_REQUIRES_SEPARATE_SOURCE_REVIEW');
  return {...flags,state:'SOURCE_CHANGE_REVIEW_ONLY',intentRef:i.intentRef,expectedVersion:i.expectedVersion,channel:i.channel,choice:i.choice,quiet:i.quiet,evidenceDigest,intentDigest:dig(intent),expiresAtMs:Math.min(i.expiresAtMs,p.expiresAtMs)};
 }catch{return hold('PRIVATE_PREFERENCE_EVIDENCE_UNAVAILABLE_OR_INVALID')}
}
/** A fresh source preference read is an additional veto, never a replacement for QL536.
 * Every before-send or retry call requires independent fresh reads. */
export async function ql554ReviewSendPreference({scope,policy,request,phase,consentPolicy,readCurrent,readPreferences,now=()=>Date.now()}={}){
 try{
  ({scope,policy,request,consentPolicy}=structuredClone({scope,policy,request,consentPolicy}));
  if(!validScope(scope)||!request||!same(request,scope,['sourceApp','tenantDigest','subjectDigest'])||!['BEFORE_SEND','RETRY'].includes(phase)||!CHANNELS.includes(request.channel)||!policy||!consentPolicy||consentPolicy.sourcePin!==policy.sourcePin||consentPolicy.sourceRevision!==policy.sourceRevision)return hold('EXACT_SEND_SCOPE_REQUIRED');
  const consent=await ql536ReviewCurrentConsent({request,phase,policy:consentPolicy,sourcePublicKeyPem:policy.sourcePublicKeyPem,readCurrent,now});
  if(consent.state!=='SOURCE_CONSENT_PRECHECK_ONLY')return hold('SOURCE_CONSENT_VETO');
  const {p,evidenceDigest}=await current(scope,policy,readPreferences,now),end=now();
  if(!ms(end)||!ms(consent.expiresAtMs)||end>=consent.expiresAtMs)return hold('SOURCE_CONSENT_EXPIRED');
  if(!fresh(p,end)||p.globalUnsubscribe||p.channels.find(r=>r.channel===request.channel)?.choice!=='OPT_IN')return hold('UNSUBSCRIBED_OR_PREFERENCE_UNKNOWN');
  if(quietNow(p.quiet,end))return hold('QUIET_PERIOD');
  return {...flags,state:'SOURCE_PREFERENCE_PRECHECK_ONLY',phase,preferenceVersion:p.preferenceVersion,consentVersion:consent.consentVersion,evidenceDigest,consentEvidenceDigest:consent.evidenceSha256,expiresAtMs:Math.min(p.expiresAtMs,consent.expiresAtMs)};
 }catch{return hold('PRIVATE_PREFERENCE_EVIDENCE_UNAVAILABLE_OR_INVALID')}
}


// QL572: only an authenticated source server can implement this adapter.
// The source atomically consumes intentRef, verifies the session, expiry and
// expected version, and returns a signed receipt AFTER durable commit.
const RECEIPT=['schema',...SC,'sourceRevision','intentDigest','challenge','committedVersion',
 'receiptDigest','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];

export async function ql572CommitPreference({scope,policy,intent,readPreferences,compareAndSet,now=Date.now}={}){
 let attempted=false, timer;
 const unknown=()=>({...hold('SOURCE_COMMIT_UNCONFIRMED'),reconcileBeforeRetry:true});
 try {
  ({scope,policy,intent}=structuredClone({scope,policy,intent}));
  const before=await ql554ReviewPreferenceChange({scope,policy,intent,readPreferences,now});
  if(before.state!=='SOURCE_CHANGE_REVIEW_ONLY')return before;
  const next=before.expectedVersion+1, start=now();
  if(typeof compareAndSet!=='function'||!ms(next)||!ms(start)||!fresh(intent.payload,start)||
     start>=before.expiresAtMs)return hold('CURRENT_SOURCE_CAS_REQUIRED');
  const challenge=randomBytes(32).toString('hex');
  const key=pin(policy.sourcePublicKeyPem,policy.sourcePin);
  attempted=true;
  const packet=structuredClone(await Promise.race([
   Promise.resolve(compareAndSet({intent:structuredClone(intent),challenge,
    sourceRevision:policy.sourceRevision,expectedVersion:before.expectedVersion,
    deadlineMs:Math.min(start+5000,before.expiresAtMs)})),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),Math.min(5000,before.expiresAtMs-start))})
  ]).finally(()=>clearTimeout(timer)));
  const at=now(),r=packet?.payload;
  if(!ms(at)||at<start||at-start>5000||at>=before.expiresAtMs||!signed(packet,key,RECEIPT)||
     r.schema!=='rosevear.comms.ql572.preference-committed.v1'||!same(r,scope,SC)||
     r.sourceRevision!==policy.sourceRevision||r.challenge!==challenge||r.intentDigest!==before.intentDigest||
     r.committedVersion!==next||!hex(r.receiptDigest)||!privacy(r)||!fresh(r,at)||r.issuedAtMs<start)return unknown();
  const {p,evidenceDigest}=await current(scope,policy,readPreferences,now);
  const end=now();
  if(!ms(end)||end<at||end>=before.expiresAtMs||!fresh(r,end)||!fresh(p,end)||p.issuedAtMs<at||
     p.preferenceVersion!==next||dig(p.quiet)!==dig(before.quiet)||
     (p.globalUnsubscribe&&before.choice==='OPT_IN')||
     !p.channels.some(row=>row.channel===before.channel&&row.choice===before.choice))return unknown();
  return {...flags,state:'SOURCE_COMMIT_VERIFIED',preferenceApplied:true,preferenceVersion:next,
   receiptDigest:r.receiptDigest,evidenceDigest};
 }catch{return attempted?unknown():hold('INVALID_PREFERENCE_REQUEST')}
}

// Mount behind the source's authenticated same-origin route. The server supplies
// session scope, a session-bound CSRF token and a signer, never the request body.
// Submissions can change one channel only and preserve the source quiet hours.
export async function ql572PreferencePage({scope,policy,readPreferences,compareAndSet,
 authenticate,signIntent,method='GET',form,now=Date.now}={}){
 const fail={status:403,html:'<p role="alert">Sign in again to review your preferences.</p>'};
 try{
  ({scope,policy,form}=structuredClone({scope,policy,form}));
  if(!validScope(scope)||!['GET','POST'].includes(method))return fail;
  const session=structuredClone(await authenticate());
  if(!same(session,scope,SC)||session.verified!==true||!hex(session.csrf)||
     !ms(session.expiresAtMs)||session.expiresAtMs<=now())return fail;
  if(method==='POST'&&(!exact(form,['csrf','version','channel','choice'])||
     form.csrf!==session.csrf||!CHANNELS.includes(form.channel)||!['OPT_IN','OPT_OUT'].includes(form.choice)))return fail;
  const {p}=await current(scope,policy,readPreferences,now);
  if(session.expiresAtMs<=now())return fail;
  if(method==='GET'){
   const rows=p.channels.map(({channel,choice})=>{
    const action=choice==='OPT_IN'?'OPT_OUT':'OPT_IN';
    const button=p.globalUnsubscribe&&action==='OPT_IN'?'':
     '<button name="choice" value="'+action+'">'+(action==='OPT_IN'?'Subscribe to ':'Unsubscribe from ')+channel+'</button>';
    return '<form method="post"><input type="hidden" name="csrf" value="'+session.csrf+'">'+
     '<input type="hidden" name="version" value="'+p.preferenceVersion+'">'+
     '<input type="hidden" name="channel" value="'+channel+'"><p>'+channel+': '+
     ({OPT_IN:'Subscribed',OPT_OUT:'Unsubscribed',UNKNOWN:'Unknown'})[choice]+'</p>'+button+'</form>';
   });
   return {status:200,html:'<main><h1>Communication preferences</h1>'+
    (p.globalUnsubscribe?'<p>All messages are currently suppressed.</p>':'')+rows.join('')+'</main>'};
  }
  if(form.version!==String(p.preferenceVersion)||p.globalUnsubscribe&&form.choice==='OPT_IN')
   return {status:409,html:'<p role="alert">Refresh your preferences before changing them.</p>'};
  const change={...scope,channel:form.channel,choice:form.choice,expectedVersion:p.preferenceVersion,quiet:p.quiet};
  const intent=structuredClone(await signIntent(structuredClone(change)));
  if(!same(intent.payload,change,[...SC,'channel','choice','expectedVersion'])||
     dig(intent.payload.quiet)!==dig(change.quiet)||intent.payload.expiresAtMs>session.expiresAtMs)return fail;
  const result=await ql572CommitPreference({scope,policy,intent,readPreferences,compareAndSet,now});
  return result.preferenceApplied?
   {status:200,html:'<p role="status">Preference saved.</p>'}:
   {status:409,html:'<p role="alert">Save unconfirmed. Check current preferences before trying again.</p>'};
 }catch{return fail}
}
