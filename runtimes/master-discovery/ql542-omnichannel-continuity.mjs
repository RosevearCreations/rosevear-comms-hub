/** QL542 private, read-only continuity review. No transport, sends or identity writes. */
import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {ql540ReadCustomerContext} from './ql540-customer-context.mjs';
const H=/^[a-f0-9]{64}$/, CHANNELS=new Set(['email','sms','voice','web']);
const KINDS=new Set(['INBOUND_INQUIRY','INBOUND_REPLY','OUTBOUND_ACCEPTED_CLAIM','OUTBOUND_DELIVERED_CLAIM','CALL_COMPLETED_CLAIM','MISSED_CALL_CLAIM']);
const SCOPE=['sourceApp','tenantDigest','contactRef','operatorDigest'];
const SNAP=['schema',...SCOPE,'contextDigest','contextVersion','sourceRevision','challenge','bindings','events','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const BIND=['threadRef','conversationRef','recipientRef','channel','providerAccountRef'];
const EVT=['schema','sourceApp','tenantDigest','providerAccountRef','channel','providerEventRef','threadRef','recipientRef','messageRef','version','kind','occurredAtMs','customerDataIncluded','authorityTransfer'];
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const hex=x=>typeof x==='string'&&H.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const privacy=x=>x.customerDataIncluded===false&&x.authorityTransfer===false;
const boundary={canSend:false,customerWrites:false,identityLinked:false,deliveryVerified:false,humanReplyVerified:false,durableReplayVerified:false,fieldCertified:false};
const hold=reason=>({...boundary,state:'HOLD',reason,conversations:[],review:[]});
function pin(pem,expected){
 const k=createPublicKey(pem);
 if(k.asymmetricKeyType!=='ed25519'||!hex(expected)||hash(k.export({type:'spki',format:'der'}))!==expected)throw Error('PIN');
 return k;
}
function signed(packet,k,keys){
 if(!exact(packet,['payload','signature'])||!exact(packet.payload,keys)||typeof packet.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(packet.signature))return false;
 const s=Buffer.from(packet.signature,'base64url');
 return s.length===64&&s.toString('base64url')===packet.signature&&verify(null,Buffer.from(canonicalize(packet.payload)),k,s);
}
const bindingKey=x=>[x.channel,x.providerAccountRef,x.threadRef,x.recipientRef].join(':');
const eventKey=x=>[x.channel,x.providerAccountRef,x.providerEventRef].join(':');
/** All policy and adapter inputs are private, independently provisioned source inputs.
 * QL540 verifies an expiring access grant and obtains a fresh signed source context.
 * A second challenge binds a source-approved mapping to that exact context.
 * Providers independently sign metadata, never customer message bodies or contact details.
 */
export async function ql542ReadContinuity({scope,policy,grant,readCurrent,readContinuity,providerPins,now=()=>Date.now()}={}){
 try{
  const context=await ql540ReadCustomerContext({scope,policy,grant,readCurrent,now});
  if(context.state!=='SOURCE_CONTEXT_READ_ONLY'||typeof readContinuity!=='function'||!Array.isArray(providerPins)||providerPins.length>32)return hold('CURRENT_AUTHENTICATED_CONTEXT_REQUIRED');
  const source=pin(policy.sourcePublicKeyPem,policy.sourcePin),providers=new Map(),pins=new Set([policy.sourcePin,policy.accessPin]);
  for(const p of providerPins){
   if(!exact(p,['sourceApp','tenantDigest','channel','providerAccountRef','pin','publicKeyPem'])||p.sourceApp!==scope.sourceApp||p.tenantDigest!==scope.tenantDigest||!CHANNELS.has(p.channel)||!hex(p.providerAccountRef)||pins.has(p.pin))return hold('INDEPENDENT_PROVIDER_SCOPE_REQUIRED');
   const id=p.channel+':'+p.providerAccountRef;if(providers.has(id))return hold('AMBIGUOUS_PROVIDER_PIN');
   providers.set(id,pin(p.publicKeyPem,p.pin));pins.add(p.pin);
  }
  const start=now(),challenge=randomBytes(32).toString('hex');let timer;
  if(!ms(start)||start>=context.expiresAtMs)return hold('CONTEXT_EXPIRED');
  const packet=await Promise.race([Promise.resolve().then(()=>readContinuity({...scope,grant,challenge,contextDigest:context.evidenceDigest,contextVersion:context.contextVersion})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),5000)})]).finally(()=>clearTimeout(timer));
  const end=now();
  if(!ms(end)||end<start||end-start>5000||end>=context.expiresAtMs||!signed(packet,source,SNAP))return hold('CURRENT_SIGNED_CONTINUITY_REQUIRED');
  const p=packet.payload;
  if(p.schema!=='rosevear.comms.ql542.continuity.v1'||!SCOPE.every(k=>p[k]===scope[k])||p.contextDigest!==context.evidenceDigest||p.contextVersion!==context.contextVersion||p.sourceRevision!==context.sourceRevision||p.challenge!==challenge||!privacy(p)||!ms(p.issuedAtMs)||!ms(p.expiresAtMs)||p.issuedAtMs<start||p.issuedAtMs>end||p.expiresAtMs<=end||p.expiresAtMs-p.issuedAtMs>30000||!Array.isArray(p.bindings)||p.bindings.length>100||!Array.isArray(p.events)||p.events.length>500)return hold('CONTINUITY_SCOPE_OR_SCHEMA_DENIED');
  const bindings=new Map(),threads=new Set(),groups=new Map(),review=[];
  for(const x of p.bindings){
   if(!exact(x,BIND)||!CHANNELS.has(x.channel)||!BIND.filter(k=>k!=='channel').every(k=>hex(x[k]))||!context.conversations.some(t=>t.threadRef===x.threadRef&&t.channel===x.channel)||threads.has(x.threadRef))return hold('AMBIGUOUS_OR_UNAPPROVED_THREAD_BINDING');
   threads.add(x.threadRef);bindings.set(bindingKey(x),x);
   const old=groups.get(x.conversationRef);
   // Different recipient identities are never combined even when a source
   // supplies the same conversation reference.
   if(old&&old.recipientRef!==x.recipientRef)return hold('CONVERSATION_RECIPIENT_CONFLICT');
   if(!old)groups.set(x.conversationRef,{conversationRef:x.conversationRef,recipientRef:x.recipientRef,channels:[],events:[]});
   const g=groups.get(x.conversationRef);if(!g.channels.includes(x.channel))g.channels.push(x.channel);
  }
  const candidates=new Map();
  for(const item of p.events){
   const e=item?.payload;
   // Foreign rows fail the entire snapshot; never return foreign references.
   if(!e||e.sourceApp!==scope.sourceApp||e.tenantDigest!==scope.tenantDigest)return hold('FOREIGN_EVENT_DENIED');
   if(!exact(e,EVT)||e.schema!=='rosevear.comms.ql542.provider-event.v1'||!CHANNELS.has(e.channel)||!['providerAccountRef','providerEventRef','threadRef','recipientRef','messageRef'].every(k=>hex(e[k]))||!ms(e.version)||!ms(e.occurredAtMs)||e.occurredAtMs>p.issuedAtMs||!KINDS.has(e.kind)||!privacy(e))return hold('EVENT_SCHEMA_DENIED');
   if((e.kind==='CALL_COMPLETED_CLAIM'||e.kind==='MISSED_CALL_CLAIM')&&e.channel!=='voice')return hold('EVENT_CHANNEL_DENIED');
   const id=eventKey(e),key=providers.get(e.channel+':'+e.providerAccountRef),binding=bindings.get(bindingKey(e));
   const approved=!!key&&signed(item,key,EVT)&&!!binding;
   const existing=candidates.get(id)??[];
   existing.push({e,binding,approved,digest:dig(item)});candidates.set(id,existing);
  }
  for(const rows of candidates.values()){
   const first=rows[0],reference=first.e.providerEventRef;
   if(rows.some(r=>r.digest!==first.digest)){
    review.push({eventRef:reference,reason:'CONFLICTING_PROVIDER_EVENT'});continue;
   }
   if(!first.approved){review.push({eventRef:reference,reason:'UNVERIFIED_PROVIDER_OR_RECIPIENT_MAPPING'});continue;}
   if(rows.length>1)review.push({eventRef:reference,reason:'EXACT_DUPLICATE_COLLAPSED',count:rows.length});
   const e=first.e,g=groups.get(first.binding.conversationRef);
   g.events.push({eventRef:e.providerEventRef,channel:e.channel,threadRef:e.threadRef,messageRef:e.messageRef,version:e.version,kind:e.kind,occurredAtMs:e.occurredAtMs,providerSignatureVerified:true});
  }
  for(const g of groups.values()){
   g.channels.sort();g.events.sort((a,b)=>a.occurredAtMs-b.occurredAtMs||a.eventRef.localeCompare(b.eventRef));
   const versions=new Map();
   for(const e of g.events)versions.set(e.messageRef,Math.max(versions.get(e.messageRef)??0,e.version));
   for(const e of g.events)if(e.kind==='INBOUND_REPLY')e.newerObservedVersionNeedsReview=e.version<versions.get(e.messageRef);
  }
  return {...boundary,state:'CONTINUITY_REVIEW_ONLY',sourceApp:scope.sourceApp,tenantDigest:scope.tenantDigest,contextDigest:context.evidenceDigest,expiresAtMs:Math.min(context.expiresAtMs,p.expiresAtMs),conversations:[...groups.values()],review,sourceSignatureVerified:true};
 }catch{return hold('PRIVATE_CONTINUITY_UNAVAILABLE')}
}
