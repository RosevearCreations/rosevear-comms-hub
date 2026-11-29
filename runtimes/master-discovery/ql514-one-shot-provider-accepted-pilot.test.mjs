import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {QL514_APPROVAL_SCHEMA,ql514PreparePilot,ql514ReadOneShotProviderAcceptance}
 from './ql514-one-shot-provider-accepted-pilot.mjs';

const t=Date.now()-10000,SHA='a'.repeat(64),TENANT='b'.repeat(64);
const RECIPIENT='c'.repeat(64),SOURCE='d'.repeat(64),NONCE='e'.repeat(64);
const owner=generateKeyPairSync('ed25519'),other=generateKeyPairSync('ed25519');
const pub=x=>x.publicKey.export({format:'pem',type:'spki'});
const fingerprint=x=>createHash('sha256').update(
 x.publicKey.export({format:'der',type:'spki'})).digest('hex');
const signed=(payload,key=owner)=>({payload,signature:sign(null,
 Buffer.from(canonicalize(payload)),key.privateKey).toString('base64url')});
const custody={state:'QL513_SIGNED_SIGNER_RECIPIENT_CUSTODY_CLAIMS_FIELD_HOLD',
 fieldCertified:false,sendAuthorized:false,customerMessageSent:false,
 receiverStarted:false,sourceApp:'icamp',tenantDigest:TENANT,
 testRecipientDigest:RECIPIENT,messageVersion:2,
 channel:'sms',purpose:'ARRIVAL_INSTRUCTIONS_TEST'};
const p=ql514PreparePilot({custodyVerdict:custody,
 sourceApp:'icamp',tenantDigest:TENANT,recipientDigest:RECIPIENT,
 sourcePacketDigest:SOURCE,messageKey:'gate_v2_ql514',
 messageVersion:2,channel:'sms',purpose:'ARRIVAL_INSTRUCTIONS_TEST',
 nonce:NONCE,now:t});
const approvalBody={schema:QL514_APPROVAL_SCHEMA,pilotDigest:p.pilotDigest,
 sourceApp:p.sourceApp,tenantDigest:p.tenantDigest,recipientDigest:p.recipientDigest,
 sourcePacketDigest:p.sourcePacketDigest,messageKey:p.messageKey,
 messageVersion:p.messageVersion,channel:p.channel,purpose:p.purpose,
 ownerId:'private_owner_ql514',issuedAtMs:t+100,expiresAtMs:t+120000,
 operations:['receipts.read'],maxReads:1,customerDataIncluded:false,
 sendAuthorized:false,authorityTransfer:false};
const fake=()=>{
 let reads=0,claims=0,sends=0;
 return {
  calls:()=>({reads,claims,sends}),
  ledger:{async claimOnce({pilotDigest}){
   claims++;return claims===1&&pilotDigest===p.pilotDigest;
  }},
  gateway:{
   async lookupAcceptedReceipt(req){
    reads++;
    assert.equal(req.recipientDigest,RECIPIENT);
    return {state:'PROVIDER_ACCEPTED_CLAIM',
     providerAccountDigest:'f'.repeat(64),receiptDigest:'1'.repeat(64),
     sourcePacketDigest:SOURCE,observedAtMs:t+400,
     customerDataIncluded:false};
   },
   async send(){sends++;throw Error('SHOULD_NOT_SEND')}
  }
 };
};
const base=(f)=>({pilot:p,approvalPacket:signed(approvalBody),
 ownerPublicKeyPem:pub(owner),
 independentlyPinnedOwnerFingerprint:fingerprint(owner),
 credentialScope:{mode:'ORIGINAL_PROVIDER_READ_ONLY',permissions:['receipts.read'],
  expiryMs:t+600000,revoked:false},
 readOnlyGateway:f.gateway,atomicReplayLedger:f.ledger,now:t+500});
test('QL514 prepares only the exact QL513 consented scope, always HOLD',()=>{
 assert.equal(p.state,'QL514_PREPARED_READ_ONLY_PROVIDER_PILOT_FIELD_HOLD');
 assert.equal(p.customerMessageSent,false);
 assert.equal(p.receiverStarted,false);
 assert.equal(p.sendAuthorized,false);
 assert.equal(p.recipientContacted,false);
 assert.match(p.pilotDigest,/^[a-f0-9]{64}$/);
 const unsafe=[
  {custodyVerdict:{...custody,receiverStarted:true}},
  {custodyVerdict:{...custody,sendAuthorized:true}},
  {custodyVerdict:{...custody,fieldCertified:true}},
  {custodyVerdict:{...custody,state:'HOLD'}},
  {messageVersion:3},{recipientDigest:'3'.repeat(64)},{sourceApp:'yw'},
  {sourcePacketDigest:'invalid'},{messageKey:'bad id'},
  {nonce:'short'},{channel:'email'}
 ];
 for(const mutation of unsafe){
  const value=ql514PreparePilot({
   custodyVerdict:custody,sourceApp:'icamp',tenantDigest:TENANT,
   recipientDigest:RECIPIENT,sourcePacketDigest:SOURCE,
   messageKey:'gate_v2_ql514',messageVersion:2,channel:'sms',
   purpose:'ARRIVAL_INSTRUCTIONS_TEST',nonce:NONCE,now:t,...mutation});
  assert.equal(value.state,'HOLD',Object.keys(mutation).join(','));
 }
});
test('QL514 one-shot read-only gateway produces untrusted ACCEPTED claim, never sends',async()=>{
 const f=fake();
 const r=await ql514ReadOneShotProviderAcceptance(base(f));
 assert.equal(r.state,'QL514_ONE_SHOT_READ_ONLY_ACCEPTED_CLAIM_FIELD_HOLD',
  JSON.stringify(r));
 assert.equal(r.gatewayReturnedAcceptedClaim,true);
 assert.equal(r.liveProviderAcceptedVerified,false);
 assert.equal(r.independentNetworkProviderWitnessVerified,false);
 assert.equal(r.fieldCertified,false);
 assert.equal(r.sendAuthorized,false);
 assert.equal(r.customerMessageSent,false);
 assert.deepEqual(f.calls(),{reads:1,claims:1,sends:0});
 const replay=await ql514ReadOneShotProviderAcceptance(base(f));
 assert.equal(replay.state,'HOLD');
 assert.deepEqual(f.calls(),{reads:1,claims:2,sends:0});
});
test('QL514 approval forgery and any authorization claim deny BEFORE gateway',async()=>{
 const f=fake(),input=base(f);
 const mutations=[
  {approvalPacket:signed(approvalBody,other)},
  {ownerPublicKeyPem:pub(other)},
  {independentlyPinnedOwnerFingerprint:fingerprint(other)},
  {approvalPacket:signed({...approvalBody,sendAuthorized:true})},
  {approvalPacket:signed({...approvalBody,operations:['receipts.write']})},
  {approvalPacket:signed({...approvalBody,operations:['receipts.read','send']})},
  {approvalPacket:signed({...approvalBody,maxReads:2})},
  {approvalPacket:signed({...approvalBody,tenantDigest:'f'.repeat(64)})},
  {approvalPacket:signed({...approvalBody,recipientDigest:'f'.repeat(64)})},
  {approvalPacket:signed({...approvalBody,messageVersion:1})},
  {approvalPacket:signed({...approvalBody,expiresAtMs:t-1})},
  {approvalPacket:signed({...approvalBody,authorityTransfer:true})},
  {approvalPacket:signed({...approvalBody,customerDataIncluded:true})},
  {approvalPacket:signed({...approvalBody,sourcePacketDigest:'0'.repeat(64)})},
  {approvalPacket:{...signed(approvalBody),secret:'NEVER_ECHO'}},
  {credentialScope:{mode:'SEND_ENABLED',permissions:['messages.send'],
   expiryMs:t+90000,revoked:false}},
  {credentialScope:{mode:'ORIGINAL_PROVIDER_READ_ONLY',permissions:['receipts.read'],
   expiryMs:t-1,revoked:false}},
  {credentialScope:{mode:'ORIGINAL_PROVIDER_READ_ONLY',permissions:['receipts.read'],
   expiryMs:t+90000,revoked:true}},
  {pilot:{...p,sendAuthorized:true}},
  {pilot:{...p,expiresAtMs:t-1}},
  {pilot:{...p,recipientDigest:'f'.repeat(64)}}
 ];
 for(const mutation of mutations){
  const r=await ql514ReadOneShotProviderAcceptance({...input,...mutation});
  assert.equal(r.state,'HOLD',Object.keys(mutation).join(','));
  assert.equal(r.customerMessageSent,false);
  assert.equal(JSON.stringify(r).includes('NEVER_ECHO'),false);
 }
 assert.deepEqual(f.calls(),{reads:0,claims:0,sends:0});
});
test('QL514 invalid provider reply is never CERTIFIED or treated DELIVERED',async()=>{
 const f=fake();
 f.gateway.lookupAcceptedReceipt=async()=>({
  state:'PROVIDER_DELIVERED',providerAccountDigest:'f'.repeat(64),
  receiptDigest:'1'.repeat(64),sourcePacketDigest:SOURCE,
  observedAtMs:t+400,customerDataIncluded:false
 });
 const r=await ql514ReadOneShotProviderAcceptance(base(f));
 assert.equal(r.state,'HOLD');
 assert.equal(r.liveProviderAcceptedVerified,false);
 assert.equal(r.customerMessageSent,false);
});
test('QL514 no gateway/atomic ledger or no consent means no provider read',async()=>{
 const f=fake();
 for(const mutation of [{readOnlyGateway:null},{atomicReplayLedger:null},
  {credentialScope:null},{approvalPacket:null},
  {now:t+310000}]){
  const r=await ql514ReadOneShotProviderAcceptance({...base(f),...mutation});
  assert.equal(r.state,'HOLD');
 }
 assert.deepEqual(f.calls(),{reads:0,claims:0,sends:0});
});
