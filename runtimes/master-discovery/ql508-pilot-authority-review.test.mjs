import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {canonicalize} from './manifest.mjs';
import {QL506_ENROLLMENT_SCHEMA} from './ql506-enrollment-reconciliation.mjs';
import {QL502_SOURCE_SCHEMA,QL502_PROVIDER_SCHEMA}
 from './ql502-provider-delivery-proof.mjs';
import {QL507_WITNESS_SCHEMA} from './ql507-field-pilot-preflight.mjs';
import {QL508_AUTHORITY_SCHEMA,ql508ParseServiceQuery,
 ql508ReviewControlledPilotAuthority} from './ql508-pilot-authority-review.mjs';

const now=Date.now(),hex=v=>v.repeat(64);
const keys=Object.fromEntries(['source','provider','reviewer','service',
 'observer','owner','forger'].map(name=>[name,generateKeyPairSync('ed25519')]));
const pub=n=>keys[n].publicKey.export({format:'pem',type:'spki'});
const fp=n=>createHash('sha256').update(keys[n].publicKey.export({
 format:'der',type:'spki'})).digest('hex');
const hash=v=>createHash('sha256').update(canonicalize(v)).digest('hex');
const signed=(payload,name)=>({payload,signature:sign(null,
 Buffer.from(canonicalize(payload)),keys[name].privateKey).toString('base64url')});
const enrollmentPacket=signed({
 schema:QL506_ENROLLMENT_SCHEMA,sourceApp:'icamp',tenantDigest:hex('a'),
 hostLabel:'DESKTOP-AE894KC',serviceId:'COMMS_PRIVATE_RECEIPT_WORKER',
 supabaseProject:'gxujcwpktaickcgzyvnu',workerBundleDigest:hex('b'),
 journalDigest:hex('c'),serviceIdentityDigest:fp('service'),
 issuedAtMs:now-1000,expiresAtMs:now+50000,receiverDisabled:true,
 sendDisabled:true,metadataOnly:true,authorityTransfer:false
},'service');
const sourcePacket=signed({
 schema:QL502_SOURCE_SCHEMA,sourceEventId:'original_source_ql508_01',
 brand:'icamp',tenantDigest:hex('a'),threadDigest:hex('b'),
 messageId:'one_intent_ql508_01',contentDigest:hex('d'),messageVersion:2,
 purpose:'SERVICE_INSTRUCTIONS_VERSIONED',issuedAtMs:now-1200,
 expiresAtMs:now+50000,customerDataIncluded:false,authorityTransfer:false
},'source');
const providerPacket=signed({
 schema:QL502_PROVIDER_SCHEMA,eventId:'provider_accept_ql508_01',
 brand:'icamp',tenantDigest:hex('a'),messageId:sourcePacket.payload.messageId,
 messageVersion:2,sourcePacketDigest:hash(sourcePacket),
 providerReceiptId:'accepted_receipt_ql508_01',
 providerActorId:'independent_prov_ql508',
 stage:'PROVIDER_ACCEPTED',claimedAtMs:now-1100,issuedAtMs:now-900,
 expiresAtMs:now+50000,customerDataIncluded:false,authorityTransfer:false
},'provider');
const witnessPacket=signed({
 schema:QL507_WITNESS_SCHEMA,sourceApp:'icamp',tenantDigest:hex('a'),
 hostLabel:'DESKTOP-AE894KC',serviceId:'COMMS_PRIVATE_RECEIPT_WORKER',
 enrollmentPacketDigest:hash(enrollmentPacket),
 sourcePacketDigest:hash(sourcePacket),providerPacketDigest:hash(providerPacket),
 observerId:'independent_observer_ql508',
 serviceMode:'MANUAL_NOT_STARTED',receiverOff:true,senderOff:true,
 metadataOnly:true,observedAtMs:now-800,expiresAtMs:now+50000,
 customerDataIncluded:false,authorityTransfer:false
},'observer');
const presence={
 hostLabel:'DESKTOP-AE894KC',serviceCandidate:'Rosevear-CommsHub',
 serviceState:'RUNNING',servicePid:4120,
 inspectionMethod:'ORIGINAL_WINDOWS_READ_ONLY_SC_QUERY',
 inspectionTimeMs:now-500,receiverState:'NOT_OBSERVED'
};
const ownerPayload={
 schema:QL508_AUTHORITY_SCHEMA,sourceApp:'icamp',
 tenantDigest:hex('a'),messageVersion:2,
 observerPacketDigest:hash(witnessPacket),presenceDigest:hash(presence),
 ownerId:'original_owner_ql508',pilotPurpose:'ONE_CONTROLLED_TEST_RECIPIENT',
 decision:'REVIEW_ONLY_NO_ACTIVATION',receiverEnableApproved:false,
 customerSendApproved:false,issuedAtMs:now-300,expiresAtMs:now+40000,
 customerDataIncluded:false,authorityTransfer:false
};
const ownerPacket=signed(ownerPayload,'owner');
const base={
 enrollmentPacket,witnessPacket,sourcePacket,providerPacket,
 sourcePublicKeyPem:pub('source'),providerPublicKeyPem:pub('provider'),
 reviewerPublicKeyPem:pub('reviewer'),
 serviceIdentityPublicKeyPem:pub('service'),
 observerPublicKeyPem:pub('observer'),ownerPublicKeyPem:pub('owner'),
 expectedSourceApp:'icamp',expectedTenantDigest:hex('a'),
 expectedWorkerBundleDigest:hex('b'),expectedJournalDigest:hex('c'),
 currentVersion:2,presence,ownerPacket,now
};
test('QL508 signed owner review + local presence only prepares HOLD, no send authority',()=>{
 const x=ql508ReviewControlledPilotAuthority(base);
 assert.equal(x.state,'QL508_SIGNED_PREPARATORY_AUTHORITY_REVIEW_FIELD_HOLD',
  JSON.stringify(x));
 assert.equal(x.ownerReviewSignatureVerified,true);
 assert.equal(x.customerMessageSent,false);
 assert.equal(x.originalWindowsPilotAuthorized,false);
 assert.equal(x.originalDevicePhysicallyAttested,false);
 assert.equal(x.providerDeliveryIndependentlyObserved,false);
});
test('QL508 original Windows service parser is strict and never claims device identity',()=>{
 assert.deepEqual(ql508ParseServiceQuery(
  'SERVICE_NAME: Rosevear-CommsHub\n        STATE              : 4  RUNNING\n        PID                : 4120\n'),
  {state:'RUNNING',pid:4120});
 assert.deepEqual(ql508ParseServiceQuery(
  'SERVICE_NAME: Rosevear-CommsHub\n        STATE              : 1  STOPPED\n        PID                : 0\n'),
  {state:'STOPPED',pid:null});
 for(const str of [
  'STATE : 4 RUNNING\nPID : 0',
  'STATE : 4 RUNNING',
  'STATE : 4 PAUSED\nPID : 4120',
  'STATE : 2 START_PENDING\nPID : 4120',
  'The specified service does not exist'
 ])assert.equal(ql508ParseServiceQuery(str).state,'UNKNOWN');
});
test('QL508 forged, wrong-tenant, disabled, stale and duplicate-pinned claims fail closed',()=>{
 const bad=[
  {ownerPacket:signed(ownerPayload,'forger')},
  {ownerPacket:signed({...ownerPayload,sourceApp:'yw'},'owner')},
  {ownerPacket:signed({...ownerPayload,tenantDigest:hex('f')},'owner')},
  {ownerPacket:signed({...ownerPayload,messageVersion:1},'owner')},
  {ownerPacket:signed({...ownerPayload,decision:'AUTHORIZE_SEND'},'owner')},
  {ownerPacket:signed({...ownerPayload,receiverEnableApproved:true},'owner')},
  {ownerPacket:signed({...ownerPayload,customerSendApproved:true},'owner')},
  {ownerPacket:signed({...ownerPayload,issuedAtMs:now-500000},'owner')},
  {ownerPacket:signed({...ownerPayload,presenceDigest:hex('e')},'owner')},
  {ownerPublicKeyPem:pub('service')},
  {observerPublicKeyPem:pub('owner')},
  {expectedTenantDigest:hex('f')},
  {presence:{...presence,serviceState:'STOPPED'}},
  {presence:{...presence,servicePid:0}},
  {presence:{...presence,serviceCandidate:'Wrong-Service'}},
  {presence:{...presence,receiverState:'OFF'}},
  {presence:{...presence,inspectionTimeMs:now-900000}},
  {witnessPacket:signed(witnessPacket.payload,'forger')},
  {providerPacket:signed(providerPacket.payload,'forger')},
  {sourcePacket:signed(sourcePacket.payload,'forger')},
  {currentVersion:3}
 ];
 for(const change of bad){
  const x=ql508ReviewControlledPilotAuthority({...base,...change});
  assert.equal(x.state,'HOLD',Object.keys(change).join(','));
  assert.equal(x.customerSendAuthorized,false);
  assert.equal(x.receiverStarted,false);
 }
});
test('QL508 offline CLI never starts services or leaks process keys on CI',()=>{
 const cli=fileURLToPath(new URL('./ql508-original-host-cli.mjs',import.meta.url));
 const run=arg=>{
  const v=spawnSync(process.execPath,[cli,arg],{encoding:'utf8'});
  return {exit:v.status,result:JSON.parse(v.stdout),stderr:v.stderr};
 };
 const status=run('--status');
 assert.equal(status.exit,0,status.stderr);
 assert.equal(status.result.state,'CODE_READY_LOCAL_OBSERVATION_PENDING');
 assert.equal(status.result.receiverStarted,false);
 assert.equal(status.result.privateKeysRead,false);
 for(const action of ['--activate','--start','--send','--run-once','--pilot']){
  const p=run(action);
  assert.equal(p.exit,2);
  assert.equal(p.result.state,'HOLD');
  assert.equal(p.result.serviceStarted,false);
 }
 const p=run('--inspect');
 assert.equal(p.result.fieldCertified,false);
 assert.equal(p.result.customerMessageSent,false);
 if(process.platform!=='win32'||process.env.COMPUTERNAME!=='DESKTOP-AE894KC')
  assert.equal(p.result.state,'HOLD');
});
