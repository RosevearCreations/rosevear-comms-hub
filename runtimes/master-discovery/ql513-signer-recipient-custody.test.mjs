import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
import {QL513_SOURCE_SCHEMA,QL513_PROVIDER_SCHEMA,QL513_OWNER_SCHEMA,
 ql513ReviewSourceProviderRecipient} from './ql513-signer-recipient-custody.mjs';

const ts=Date.now()-10000,sha='a'.repeat(40);
const H=v=>createHash('sha256').update(typeof v==='string'||Buffer.isBuffer(v)?
 v:canonicalize(v)).digest('hex');
const actors=Object.fromEntries(['source','provider','owner','other']
 .map(n=>[n,generateKeyPairSync('ed25519')]));
const pub=n=>actors[n].publicKey.export({format:'pem',type:'spki'});
const fp=n=>H(actors[n].publicKey.export({format:'der',type:'spki'}));
const sig=(body,n)=>({payload:body,signature:sign(null,
 Buffer.from(canonicalize(body)),actors[n].privateKey).toString('base64url')});
const TENANT='b'.repeat(64),RECIPIENT='c'.repeat(64),CONSENT='d'.repeat(64);
const CREDENTIAL='e'.repeat(64);
function fixture(sourceChange={},providerChange={},ownerChange={}){
 const source=sig({
  schema:QL513_SOURCE_SCHEMA,sourceApp:'icamp',
  tenantDigest:TENANT,recipientDigest:RECIPIENT,
  consentReceiptDigest:CONSENT,messageDigest:'f'.repeat(64),
  sourceRevision:sha,messageVersion:2,channel:'sms',
  purpose:'ARRIVAL_INSTRUCTIONS_TEST',issuedAtMs:ts-30000,
  expiresAtMs:ts+120000,customerDataIncluded:false,
  sendAuthorized:false,authorityTransfer:false,...sourceChange
 },'source');
 const provider=sig({
  schema:QL513_PROVIDER_SCHEMA,sourcePacketSha256:H(source),
  providerAccountDigest:'1'.repeat(64),recipientDigest:source.payload.recipientDigest,
  channel:source.payload.channel,serviceCredentialSpkiSha256:CREDENTIAL,
  credentialPermissions:['receipts.read'],credentialExpiresAtMs:ts+86400000,
  providerMode:'OFFLINE_READONLY_ENROLLMENT_CLAIM',
  issuedAtMs:ts-20000,expiresAtMs:ts+90000,
  providerAccepted:false,providerDelivered:false,
  customerDataIncluded:false,authorityTransfer:false,...providerChange
 },'provider');
 const owner=sig({
  schema:QL513_OWNER_SCHEMA,sourcePacketSha256:H(source),
  providerPacketSha256:H(provider),ownerId:'independent_owner_ql513',
  approvedTestRecipientDigest:source.payload.recipientDigest,
  approvedConsentReceiptDigest:source.payload.consentReceiptDigest,
  approvedChannel:source.payload.channel,
  approvedPurpose:source.payload.purpose,consentConfirmedClaim:true,
  consentWithdrawnAtMs:null,reviewMode:'TEST_RECIPIENT_CUSTODY_ONLY_NO_SEND',
  issuedAtMs:ts-10000,expiresAtMs:ts+80000,
  sendAuthorized:false,authorityTransfer:false,...ownerChange
 },'owner');
 return {sourcePacket:source,providerPacket:provider,ownerPacket:owner,
  sourcePublicKeyPem:pub('source'),providerPublicKeyPem:pub('provider'),
  ownerPublicKeyPem:pub('owner'),
  expectedSourceSignerPin:fp('source'),expectedProviderSignerPin:fp('provider'),
  expectedOwnerSignerPin:fp('owner'),expectedServiceCredentialPin:CREDENTIAL,
  expectedSourceApp:'icamp',expectedTenantDigest:TENANT,
  expectedTestRecipientDigest:RECIPIENT,expectedProductionSha:sha,
  revokedSignerFingerprints:[],now:ts};
}
const review=changes=>ql513ReviewSourceProviderRecipient({...fixture(),...changes});
test('QL513 three independently asserted signatures and scoped recipient stay FIELD_HOLD',()=>{
 const r=review({});
 assert.equal(r.state,'QL513_SIGNED_SIGNER_RECIPIENT_CUSTODY_CLAIMS_FIELD_HOLD',
  JSON.stringify(r));
 assert.equal(r.sourceSignerVerified,true);
 assert.equal(r.providerSignerVerified,true);
 assert.equal(r.ownerReviewVerified,true);
 assert.equal(r.distinctScopedSignaturesVerified,true);
 assert.equal(r.readOnlyCredentialScopeClaimVerified,true);
 assert.equal(r.consentReviewClaimVerified,true);
 assert.equal(r.externalConsentVerified,false);
 assert.equal(r.durableRevocationVerified,false);
 assert.equal(r.serviceCredentialCustodyVerified,false);
 assert.equal(r.independentSignerEnrollmentVerified,false);
 assert.equal(r.testRecipientReallyOptedIn,false);
 assert.equal(r.fieldCertified,false);
 assert.equal(r.providerAccepted,false);
 assert.equal(r.providerDelivered,false);
 assert.equal(r.sendAuthorized,false);
 assert.equal(r.receiverStarted,false);
 assert.equal(r.customerMessageSent,false);
 assert.equal(r.networkContacted,false);
 assert.equal(r.channel,'sms');
 assert.equal(r.messageVersion,2);
 assert.match(r.ownerPacketDigest,/^[0-9a-f]{64}$/);
 assert.equal(JSON.stringify(r).includes('independent_owner_ql513'),false);
});
test('QL513 forged or reused signer and service pins always HOLD',()=>{
 const f=fixture();
 const mutants=[
  {sourcePacket:sig(f.sourcePacket.payload,'other')},
  {providerPacket:sig(f.providerPacket.payload,'other')},
  {ownerPacket:sig(f.ownerPacket.payload,'other')},
  {ownerPublicKeyPem:pub('provider')},
  {expectedSourceSignerPin:fp('other')},
  {expectedProviderSignerPin:fp('other')},
  {expectedOwnerSignerPin:fp('other')},
  {expectedServiceCredentialPin:fp('owner')},
  {expectedServiceCredentialPin:'invalid'},
  {sourcePacket:{...f.sourcePacket,secret:'PRIVATE_SECRET'}},
  {ownerPacket:{...f.ownerPacket,privateKey:'PRIVATE_SECRET'}}
 ];
 for(const mutation of mutants){
  const x=ql513ReviewSourceProviderRecipient({...f,...mutation});
  assert.equal(x.state,'HOLD',Object.keys(mutation).join(','));
  assert.equal(x.receiverStarted,false);
  assert.equal(x.customerMessageSent,false);
  assert.equal(JSON.stringify(x).includes('PRIVATE_SECRET'),false);
 }
});
test('QL513 revoke any signer or service identity; malformed register denies',()=>{
 const f=fixture();
 for(const p of [fp('source'),fp('provider'),fp('owner'),CREDENTIAL]){
  const r=ql513ReviewSourceProviderRecipient({...f,revokedSignerFingerprints:[p]});
  assert.equal(r.state,'HOLD',p);assert.equal(r.fieldCertified,false);
 }
 for(const projection of [['invalid'],[CREDENTIAL,CREDENTIAL],'wrong',null]){
  const r=ql513ReviewSourceProviderRecipient({
   ...f,revokedSignerFingerprints:projection});
  assert.equal(r.state,'HOLD');
 }
});
test('QL513 no wrong tenant, recipient, brand, message version or expired consent',()=>{
 const patches=[
  {sourceApp:'yw'},{tenantDigest:'1'.repeat(64)},
  {recipientDigest:'2'.repeat(64)},{consentReceiptDigest:'invalid'},
  {messageDigest:'invalid'},{messageVersion:0},
  {sourceRevision:'2'.repeat(40)},{channel:'phone'},
  {purpose:'MARKETING'},{issuedAtMs:ts-300000},
  {expiresAtMs:ts-100},{customerDataIncluded:true},
  {sendAuthorized:true},{authorityTransfer:true}
 ];
 for(const patch of patches){
  const x=ql513ReviewSourceProviderRecipient(fixture(patch));
  assert.equal(x.state,'HOLD',Object.keys(patch).join(','));
  assert.equal(x.sendAuthorized,false);
 }
 const f=fixture();
 for(const changes of [
  {expectedSourceApp:'yw'},{expectedTenantDigest:'9'.repeat(64)},
  {expectedTestRecipientDigest:'9'.repeat(64)},
  {expectedProductionSha:'9'.repeat(40)}]){
  assert.equal(ql513ReviewSourceProviderRecipient({...f,...changes}).state,'HOLD');
 }
});
test('QL513 provider cannot claim send/write, accepted, delivered or expired credential',()=>{
 const invalid=[
  {credentialPermissions:['messages.send']},
  {credentialPermissions:['receipts.read','messages.send']},
  {credentialPermissions:[]},
  {credentialExpiresAtMs:ts-1},
  {providerMode:'AUTOMATIC_SEND'},
  {providerAccepted:true},{providerDelivered:true},
  {customerDataIncluded:true},{authorityTransfer:true},
  {providerAccountDigest:'invalid'},
  {sourcePacketSha256:'0'.repeat(64)},
  {serviceCredentialSpkiSha256:'9'.repeat(64)},
  {recipientDigest:'9'.repeat(64)},{channel:'email'},
  {issuedAtMs:ts-90000},{expiresAtMs:ts-1},
  {expiresAtMs:ts+800000}
 ];
 for(const patch of invalid){
  const v=ql513ReviewSourceProviderRecipient(fixture({},patch));
  assert.equal(v.state,'HOLD',Object.keys(patch).join(','));
 }
});
test('QL513 consent withdrawal, wrong channel, changed approval and owner send are denied',()=>{
 const invalid=[
  {approvedTestRecipientDigest:'1'.repeat(64)},
  {approvedConsentReceiptDigest:'1'.repeat(64)},
  {approvedChannel:'email'},
  {approvedPurpose:'PROMO_SEND'},
  {consentConfirmedClaim:false},
  {consentWithdrawnAtMs:ts-100},
  {reviewMode:'AUTHORIZE_SEND'},
  {sendAuthorized:true},{authorityTransfer:true},
  {sourcePacketSha256:'0'.repeat(64)},
  {providerPacketSha256:'0'.repeat(64)},
  {ownerId:'bad id'},{issuedAtMs:ts-150000},
  {expiresAtMs:ts-1}
 ];
 for(const patch of invalid){
  const result=ql513ReviewSourceProviderRecipient(fixture({},{},patch));
  assert.equal(result.state,'HOLD',Object.keys(patch).join(','));
  assert.equal(result.customerMessageSent,false);
 }
});
test('QL513 signed self claims are not permission, even for fresh fixture',()=>{
 const r=review({});
 for(const k of ['externalConsentVerified','serviceCredentialCustodyVerified',
  'durableRevocationVerified','testRecipientReallyOptedIn',
  'fieldCertified','sendAuthorized','providerAccepted','providerDelivered',
  'customerMessageSent','receiverStarted','privateKeysRead','networkContacted'])
   assert.equal(r[k],false,k);
});
