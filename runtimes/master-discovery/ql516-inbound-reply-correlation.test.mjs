import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {QL516_INBOUND_SCHEMA,QL516_CURRENT_SCHEMA,
 ql516CorrelateSignedInboundReply} from './ql516-inbound-reply-correlation.mjs';

const now=Date.now()-10000;
const keys=Object.fromEntries(['provider','source','other'].map(k=>
 [k,generateKeyPairSync('ed25519')]));
const pub=k=>keys[k].publicKey.export({format:'pem',type:'spki'});
const fp=k=>createHash('sha256').update(
 keys[k].publicKey.export({format:'der',type:'spki'})).digest('hex');
const h=v=>createHash('sha256').update(canonicalize(v)).digest('hex');
const sig=(p,k)=>({payload:p,signature:sign(null,Buffer.from(canonicalize(p)),
 keys[k].privateKey).toString('base64url')});
const TENANT='a'.repeat(64),SENDER='b'.repeat(64),THREAD='c'.repeat(64);
const PILOT='d'.repeat(64),PROVIDER='e'.repeat(64);
const pilot={state:'QL514_PREPARED_READ_ONLY_PROVIDER_PILOT_FIELD_HOLD',
 fieldCertified:false,sendAuthorized:false,sourceApp:'icamp',
 tenantDigest:TENANT,recipientDigest:SENDER,channel:'sms',
 messageKey:'gate_ql516_stable',messageVersion:1,issuedAtMs:now,
 pilotDigest:PILOT};
const accepted={state:'QL514_ONE_SHOT_READ_ONLY_ACCEPTED_CLAIM_FIELD_HOLD',
 liveProviderAcceptedVerified:false,pilotDigest:PILOT,
 providerAccountDigest:PROVIDER,claimedAcceptedAtMs:now+1000};
const inboundPayload={
 schema:QL516_INBOUND_SCHEMA,eventId:'incoming_ql516_0001',
 providerAccountDigest:PROVIDER,pilotDigest:PILOT,
 sourceApp:'icamp',tenantDigest:TENANT,recipientDigest:SENDER,
 channel:'sms',threadDigest:THREAD,messageKey:'gate_ql516_stable',
 replyToVersion:1,replyDigest:'f'.repeat(64),receivedAtMs:now+1500,
 issuedAtMs:now+2000,expiresAtMs:now+80000,
 customerDataIncluded:false,authorityTransfer:false};
const sourcePayload={
 schema:QL516_CURRENT_SCHEMA,sourceApp:'icamp',tenantDigest:TENANT,
 threadDigest:THREAD,messageKey:'gate_ql516_stable',
 currentVersion:2,staffQueueDigest:'1'.repeat(64),
 issuedAtMs:now+2500,expiresAtMs:now+70000,
 customerDataIncluded:false,authorityTransfer:false};
const input={pilot,acceptedReadback:accepted,
 inboundPacket:sig(inboundPayload,'provider'),
 currentVersionPacket:sig(sourcePayload,'source'),
 providerPublicKeyPem:pub('provider'),sourcePublicKeyPem:pub('source'),
 approvedProviderSignerFingerprint:fp('provider'),
 approvedSourceSignerFingerprint:fp('source'),
 priorInboundPacketDigests:[],now:now+3000};
test('QL516 original reply to v1 is scoped to current v2 staff action, no live claim',()=>{
 const a=ql516CorrelateSignedInboundReply(input);
 assert.equal(a.state,'QL516_SIGNED_INBOUND_REPLY_CLAIM_FIELD_HOLD',
  JSON.stringify(a));
 assert.equal(a.replyToVersion,1);
 assert.equal(a.currentVersion,2);
 assert.equal(a.staleVersionNeedsStaffReview,true);
 assert.equal(a.originalProviderSignatureVerified,true);
 assert.equal(a.owningSourceCurrentVersionSignatureVerified,true);
 assert.equal(a.liveInboundMessageObserved,false);
 assert.equal(a.originalSenderVerified,false);
 assert.equal(a.staffQueueWritePerformed,false);
 assert.equal(a.fieldCertified,false);
 assert.equal(a.customerMessageSent,false);
 assert.equal(a.receiverStarted,false);
 assert.equal(a.sendAuthorized,false);
 assert.equal(a.threadDigest,THREAD);
 assert.equal(a.recipientDigest,SENDER);
});
test('QL516 exact source/tenant/channel/recipient/thread/old version required',()=>{
 const changes=[
  {providerAccountDigest:'2'.repeat(64)},{pilotDigest:'2'.repeat(64)},
  {sourceApp:'yw'},{tenantDigest:'2'.repeat(64)},
  {recipientDigest:'2'.repeat(64)},{channel:'email'},
  {threadDigest:'2'.repeat(64)},{messageKey:'different_ql516'},
  {replyToVersion:2},{replyToVersion:0},
  {replyDigest:'invalid'},{eventId:'bad id'},
  {receivedAtMs:now+500},{receivedAtMs:now+10000},
  {issuedAtMs:now},{expiresAtMs:now-1},
  {expiresAtMs:now+300000},{customerDataIncluded:true},
  {authorityTransfer:true}
 ];
 for(const patch of changes){
  const r=ql516CorrelateSignedInboundReply({
   ...input,inboundPacket:sig({...inboundPayload,...patch},'provider')});
  assert.equal(r.state,'HOLD',Object.keys(patch).join(','));
  assert.equal(r.customerMessageSent,false);
 }
});
test('QL516 current source must sign current version and matching staff queue',()=>{
 for(const patch of [
  {sourceApp:'yw'},{tenantDigest:'2'.repeat(64)},
  {threadDigest:'2'.repeat(64)},
  {messageKey:'other_ql516'},{currentVersion:0},
  {currentVersion:9999999},{staffQueueDigest:'invalid'},
  {issuedAtMs:now},{expiresAtMs:now-1},
  {customerDataIncluded:true},{authorityTransfer:true}
 ]){
  const a=ql516CorrelateSignedInboundReply({
   ...input,currentVersionPacket:sig({...sourcePayload,...patch},'source')});
  assert.equal(a.state,'HOLD',Object.keys(patch).join(','));
 }
});
test('QL516 signer mismatch, forged signature and stale/replay fail closed',()=>{
 for(const patch of [
  {inboundPacket:sig(inboundPayload,'other')},
  {currentVersionPacket:sig(sourcePayload,'other')},
  {providerPublicKeyPem:pub('source')},
  {sourcePublicKeyPem:pub('provider')},
  {approvedProviderSignerFingerprint:fp('other')},
  {approvedSourceSignerFingerprint:fp('other')},
  {priorInboundPacketDigests:[h(input.inboundPacket)]},
  {priorInboundPacketDigests:['invalid']},
  {priorInboundPacketDigests:'wrong'},
  {now:now+250000},
  {pilot:{...pilot,sendAuthorized:true}},
  {acceptedReadback:{...accepted,claimedAcceptedAtMs:now+5000}},
  {acceptedReadback:{...accepted,state:'HOLD'}},
  {inboundPacket:{...input.inboundPacket,private:'SECRET_NOT_ALLOWED'}}
 ]){
  const result=ql516CorrelateSignedInboundReply({...input,...patch});
  assert.equal(result.state,'HOLD',Object.keys(patch).join(','));
  assert.equal(result.liveInboundMessageObserved,false);
  assert.equal(JSON.stringify(result).includes('SECRET_NOT_ALLOWED'),false);
 }
});
test('QL516 reply to same current version never incorrectly marked outdated',()=>{
 const currentPacket=sig({...sourcePayload,currentVersion:1},'source');
 const result=ql516CorrelateSignedInboundReply({
  ...input,currentVersionPacket:currentPacket});
 assert.equal(result.state,'QL516_SIGNED_INBOUND_REPLY_CLAIM_FIELD_HOLD');
 assert.equal(result.staleVersionNeedsStaffReview,false);
 assert.equal(result.staffQueueWritePerformed,false);
});
