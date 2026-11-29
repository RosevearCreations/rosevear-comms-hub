import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {QL515_CALLBACK_SCHEMA,ql515ReviewDeliveredCallback}
 from './ql515-delivered-callback-correlation.mjs';

const t=Date.now()-10000;
const sha=x=>createHash('sha256').update(typeof x==='string'?x:canonicalize(x)).digest('hex');
const pKey=generateKeyPairSync('ed25519'),sourceKey=generateKeyPairSync('ed25519');
const publicPem=k=>k.publicKey.export({format:'pem',type:'spki'});
const fingerprint=k=>createHash('sha256').update(k.publicKey.export({
 format:'der',type:'spki'})).digest('hex');
const signPacket=(payload,k=pKey)=>({payload,signature:sign(null,
 Buffer.from(canonicalize(payload)),k.privateKey).toString('base64url')});
const P='a'.repeat(64),T='b'.repeat(64),R='c'.repeat(64),S='d'.repeat(64),D='e'.repeat(64);
const pilot={state:'QL514_PREPARED_READ_ONLY_PROVIDER_PILOT_FIELD_HOLD',
 fieldCertified:false,sendAuthorized:false,sourceApp:'icamp',
 tenantDigest:T,recipientDigest:R,messageKey:'gate_v2_ql515',
 messageVersion:2,issuedAtMs:t, pilotDigest:P};
const accepted={state:'QL514_ONE_SHOT_READ_ONLY_ACCEPTED_CLAIM_FIELD_HOLD',
 fieldCertified:false,liveProviderAcceptedVerified:false,
 pilotDigest:P,receiptDigest:S,providerAccountDigest:D,
 claimedAcceptedAtMs:t+1000};
const make=(change={},key=pKey)=>signPacket({
 schema:QL515_CALLBACK_SCHEMA,eventId:'delivery_ql515_unique',
 pilotDigest:P,providerAccountDigest:D,
 acceptedReceiptDigest:S,deliveredReceiptDigest:'f'.repeat(64),
 sourceApp:'icamp',tenantDigest:T,recipientDigest:R,
 messageKey:'gate_v2_ql515',messageVersion:2,stage:'PROVIDER_DELIVERED',
 deliveredAtMs:t+2000,issuedAtMs:t+3000,expiresAtMs:t+120000,
 customerDataIncluded:false,authorityTransfer:false,...change
},key);
const packet=make();
const input={pilot,acceptedReadback:accepted,callbackPacket:packet,
 providerPublicKeyPem:publicPem(pKey),expectedProviderSignerFingerprint:fingerprint(pKey),
 expectedSourceSignerFingerprint:fingerprint(sourceKey),
 priorEventDigests:[],now:t+4000};
test('QL515 distinct signed DELIVERED claim follows ACCEPTED, but field remains HOLD',()=>{
 const r=ql515ReviewDeliveredCallback(input);
 assert.equal(r.state,'QL515_SIGNED_DELIVERED_CALLBACK_CLAIM_FIELD_HOLD',
  JSON.stringify(r));
 assert.equal(r.precedingAcceptedClaimReviewed,true);
 assert.equal(r.deliveredClaimSignatureVerified,true);
 assert.equal(r.independentlyObservedCarrierDelivery,false);
 assert.equal(r.providerDelivered,false);
 assert.equal(r.providerAccepted,false);
 assert.equal(r.fieldCertified,false);
 assert.equal(r.receiverStarted,false);
 assert.equal(r.customerMessageSent,false);
 assert.equal(r.sendAuthorized,false);
 assert.equal(r.messageVersion,2);
 assert.equal(r.acceptedReceiptDigest,S);
 assert.equal(r.deliveredReceiptDigest,'f'.repeat(64));
 assert.equal(r.claimedDeliveredAtMs,t+2000);
 assert.match(r.deliveredCallbackDigest,/^[a-f0-9]{64}$/);
});
test('QL515 original signed callback must not predate accepted status',()=>{
 for(const patch of [
  {deliveredAtMs:t+900},{deliveredAtMs:t-1},
  {issuedAtMs:t+1000},{expiresAtMs:t+2000},
  {expiresAtMs:t+400000},{eventId:'bad id'},
  {pilotDigest:'0'.repeat(64)},
  {providerAccountDigest:'0'.repeat(64)},
  {acceptedReceiptDigest:'0'.repeat(64)},
  {deliveredReceiptDigest:S},
  {deliveredReceiptDigest:'bad'},
  {sourceApp:'yw'},{tenantDigest:'0'.repeat(64)},
  {recipientDigest:'0'.repeat(64)},{messageKey:'wrong_ql515'},
  {messageVersion:1},{stage:'PROVIDER_ACCEPTED'},
  {customerDataIncluded:true},{authorityTransfer:true}
 ]){
  const r=ql515ReviewDeliveredCallback({...input,callbackPacket:make(patch)});
  assert.equal(r.state,'HOLD',Object.keys(patch).join(','));
  assert.equal(r.providerDelivered,false);
 }
});
test('QL515 altered, forged or reused signer is denied',()=>{
 for(const changes of [
  {callbackPacket:make({},sourceKey)},
  {providerPublicKeyPem:publicPem(sourceKey)},
  {expectedProviderSignerFingerprint:fingerprint(sourceKey)},
  {expectedSourceSignerFingerprint:fingerprint(pKey)},
  {callbackPacket:{...packet,secret:'SENSITIVE_STRING'}},
  {callbackPacket:{...packet,signature:'bad'}}
 ]){
  const r=ql515ReviewDeliveredCallback({...input,...changes});
  assert.equal(r.state,'HOLD',Object.keys(changes).join(','));
  assert.equal(JSON.stringify(r).includes('SENSITIVE_STRING'),false);
 }
});
test('QL515 stale and replayed callbacks never promote delivered state',()=>{
 for(const changes of [
  {now:t+200000},
  {priorEventDigests:[sha(packet)]},
  {priorEventDigests:['bad']},
  {priorEventDigests:[sha(packet),sha(packet)]},
  {priorEventDigests:'wrong'},
  {acceptedReadback:{...accepted,liveProviderAcceptedVerified:true}},
  {acceptedReadback:{...accepted,claimedAcceptedAtMs:t+3000}},
  {acceptedReadback:{...accepted,receiptDigest:'0'.repeat(64)}},
  {acceptedReadback:{...accepted,providerAccountDigest:'0'.repeat(64)}},
  {acceptedReadback:{...accepted,state:'HOLD'}},
  {pilot:{...pilot,sendAuthorized:true}},
  {pilot:{...pilot,fieldCertified:true}}
 ]){
  const r=ql515ReviewDeliveredCallback({...input,...changes});
  assert.equal(r.state,'HOLD',Object.keys(changes).join(','));
  assert.equal(r.fieldCertified,false);
  assert.equal(r.customerMessageSent,false);
 }
});
