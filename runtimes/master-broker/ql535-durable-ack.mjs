/** QL535 private TEST-only signed durable receiver acknowledgement.
 * Trust, committed readback, signer and source receipt store MUST be supplied
 * by separately enrolled private services. No network, send or grant here.
 */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonicalize} from '../master-discovery/manifest.mjs';
import {verifyBrokerDelivery} from './event-inbox.mjs';
const H=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hash=v=>createHash('sha256').update(v).digest('hex');
const FIELDS=['schema','sourceApp','receiverApp','eventId','traceId','envelopeSha256','receiptId','receiptSha256','scopeSha256','effectKind','receiptScope','customerDataIncluded','operationalAck'];
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const hold=reason=>({state:'HOLD',reason,operationalAck:false,liveDelivery:false,communicationsSent:0});
const scope=e=>hash(canonicalize([e.sourceShell,e.tenantId,e.childId,e.originApplicationId]));
// Query from a separate committed-read connection, never the insert transaction.
export const QL535_READ_COMMITTED_SQL=`SELECT i.source_app_id,i.origin_app_id,i.shell_id,i.tenant_id,i.child_id,
 i.event_id,i.trace_id,i.envelope_sha256,i.delivery_state,r.effect_receipt_id,
 r.effect_kind,r.effect_state,r.receipt_sha256
 FROM public.master_broker_event_inbox_ql337 i
 JOIN public.master_broker_effect_receipts_ql337 r ON r.inbox_id=i.inbox_id
 WHERE i.source_app_id=$1 AND i.event_id=$2`;
function expected(packet,trust,now){
 const v=verifyBrokerDelivery(packet,trust,now);
 if(v.decision!=='VERIFIED_FOR_PRIVATE_INBOX')return null;
 const e=packet.envelope;
 return {e,v,receiptSha256:hash(v.envelopeSha256+':'+v.effectKind)};
}
function payloadFor(x,id){
 return {schema:'rosevear.comms.ql535.held-effect-ack.v1',sourceApp:x.e.sourceApplicationId,
 receiverApp:x.e.destinationApplicationId,eventId:x.e.eventId,traceId:x.e.traceId,
 envelopeSha256:x.v.envelopeSha256,receiptId:id,receiptSha256:x.receiptSha256,
 scopeSha256:scope(x.e),effectKind:x.v.effectKind,receiptScope:'PRIVATE_TEST_HELD_EFFECT_ONLY',
 customerDataIncluded:false,operationalAck:false};
}
function validAck(ack,x,pem,pin,sourcePin){
 try{
  if(!exact(ack,['payload','signature'])||!exact(ack.payload,FIELDS)||
   !UUID.test(ack.payload.receiptId??'')||!H.test(pin??'')||pin===sourcePin||
   !/^[A-Za-z0-9_-]{86}$/.test(ack.signature??''))return false;
  const k=createPublicKey(pem),sig=Buffer.from(ack.signature,'base64url');
  return k.asymmetricKeyType==='ed25519'&&hash(k.export({format:'der',type:'spki'}))===pin&&
   sig.length===64&&sig.toString('base64url')===ack.signature&&
   canonicalize(ack.payload)===canonicalize(payloadFor(x,ack.payload.receiptId))&&
   verify(null,Buffer.from(canonicalize(ack.payload)),k,sig);
 }catch{return false;}
}
/** Sign only an independently read committed, exact held effect.
 * Provider signer is external; no private key enters this module. */
export async function ql535SignCommittedAck({packet,trust,inboxResult,readCommitted,receiverSigner,receiverPublicKeyPem,receiverPin,now=Date.now()}={}){
 try{
  const x=expected(packet,trust,now);
  if(!x||!['RECORDED_ONE_HELD_EFFECT','DUPLICATE_NO_EFFECT'].includes(inboxResult?.decision)||
   inboxResult.receiptScope!=='PRIVATE_TEST_HELD_EFFECT_ONLY'||inboxResult.operationalAck!==false||
   !UUID.test(inboxResult.receiptId??'')||inboxResult.receiptSha256!==x.receiptSha256||
   typeof readCommitted!=='function'||typeof receiverSigner?.sign!=='function')
   return hold('AUTHORIZED_COMMITTED_EFFECT_REQUIRED');
  const k=createPublicKey(receiverPublicKeyPem);
  if(k.asymmetricKeyType!=='ed25519'||!H.test(receiverPin??'')||receiverPin===trust.pinnedPublicKeySha256||
   hash(k.export({format:'der',type:'spki'}))!==receiverPin)return hold('DISTINCT_RECEIVER_PIN_REQUIRED');
  const read=await readCommitted(QL535_READ_COMMITTED_SQL,[x.e.sourceApplicationId,x.e.eventId]);
  if(!Array.isArray(read?.rows)||read.rows.length!==1)return hold('COMMITTED_EFFECT_CARDINALITY');
  const r=read.rows[0],e=x.e;
  if(r.source_app_id!==e.sourceApplicationId||r.origin_app_id!==e.originApplicationId||
   r.shell_id!==e.sourceShell||r.tenant_id!==e.tenantId||r.child_id!==e.childId||
   r.event_id!==e.eventId||r.trace_id!==e.traceId||r.envelope_sha256!==x.v.envelopeSha256||
   r.delivery_state!=='HOLD'||r.effect_state!=='HOLD'||r.effect_kind!==x.v.effectKind||
   r.effect_receipt_id!==inboxResult.receiptId||r.receipt_sha256!==x.receiptSha256)
   return hold('COMMITTED_EFFECT_SCOPE_OR_RECEIPT_MISMATCH');
  const payload=payloadFor(x,r.effect_receipt_id);
  const signature=await receiverSigner.sign(Buffer.from(canonicalize(payload)));
  const ack={payload,signature};
  if(!validAck(ack,x,receiverPublicKeyPem,receiverPin,trust.pinnedPublicKeySha256))
   return hold('RECEIVER_SIGNATURE_INVALID');
  return {state:'SIGNED_COMMITTED_TEST_RECEIPT',ack,operationalAck:false,liveDelivery:false,communicationsSent:0};
 }catch{return hold('COMMITTED_READBACK_OR_SIGNER_UNAVAILABLE')}
}
/** Source adapter atomically stores first exact ACK or returns existing digest;
 * conflicting digest is HOLD. The adapter must read back after COMMIT. */
export async function ql535RecordReceiverAck({packet,trust,ack,receiverPublicKeyPem,receiverPin,sourceStore,now=Date.now()}={}){
 try{
  const x=expected(packet,trust,now);
  if(!x||!validAck(ack,x,receiverPublicKeyPem,receiverPin,trust.pinnedPublicKeySha256)||
   typeof sourceStore?.recordOnce!=='function'||typeof sourceStore?.readCommitted!=='function')
   return hold('AUTHORIZED_EVENT_AND_RECEIVER_SIGNATURE_REQUIRED');
  const eventKey=hash(canonicalize([x.e.sourceApplicationId,x.e.eventId]));
  const ackDigest=hash(canonicalize(ack));
  const write=await sourceStore.recordOnce({eventKey,ackDigest});
  if(!['RECORDED','DUPLICATE'].includes(write?.state))return hold('SOURCE_ACK_CONFLICT_OR_STORE_UNAVAILABLE');
  const persisted=await sourceStore.readCommitted(eventKey);
  if(persisted?.ackDigest!==ackDigest)return hold('SOURCE_ACK_COMMIT_READBACK_MISMATCH');
  return {state:write.state==='RECORDED'?'SIGNED_TEST_ACK_RECORDED':'SIGNED_TEST_ACK_ALREADY_RECORDED',
   ackDigest,operationalAck:false,liveDelivery:false,communicationsSent:0};
 }catch{return hold('SOURCE_ACK_STORE_UNAVAILABLE')}
}
