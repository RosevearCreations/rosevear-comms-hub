import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {canonicalize} from './manifest.mjs';
import {ql510PlanWorkerLifecycle} from './ql510-worker-install-rollback-plan.mjs';
import {QL511_CHALLENGE_SCHEMA,QL511_OBSERVER_SCHEMA,QL511_OWNER_SCHEMA,
 ql511CreateCustodyChallenge,ql511ReviewSignedWitnessCustody}
 from './ql511-independent-device-witness-custody.mjs';
const time=Date.now()-10000,SHA='a'.repeat(40);
const h=s=>createHash('sha256').update(canonicalize(s)).digest('hex');
const actors=Object.fromEntries(['observer','owner','other','service']
 .map(n=>[n,generateKeyPairSync('ed25519')]));
const pub=n=>actors[n].publicKey.export({format:'pem',type:'spki'});
const fp=n=>createHash('sha256').update(actors[n].publicKey.export({
 format:'der',type:'spki'})).digest('hex');
const signed=(p,n)=>({payload:p,signature:sign(null,
 Buffer.from(canonicalize(p)),actors[n].privateKey).toString('base64url')});
const inventory={
 build:'QL-509',state:'LOCAL_INVENTORY_ONLY_FIELD_HOLD',
 serviceCandidate:'Rosevear-CommsHub',
 originalHostNameMatched:true,fieldCertified:false,
 serviceStarted:false,serviceChanged:false,
 receiverStarted:false,customerMessageSent:false,
 serviceQueryState:'RUNNING',serviceProcessId:5554,
 serviceStartupPolicy:'DEMAND_START',serviceImagePresent:true,
 serviceQuerySucceeded:true,serviceConfigSucceeded:true,
 localSourceCommit:SHA,repositoryOriginRecognized:true,
 mainBranchObserved:true,localRepositoryClean:true
};
const plan=ql510PlanWorkerLifecycle({inventory,expectedProductionSha:SHA});
const challenge=ql511CreateCustodyChallenge({plan,expectedMainSha:SHA,
 nonceHex:'b'.repeat(64),now:time});
const observerPayload={
 schema:QL511_OBSERVER_SCHEMA,challengeSha256:challenge.challengeSha256,
 observerId:'independent_observer_ql511',observerKeyFingerprint:fp('observer'),
 custodyCaseDigest:'c'.repeat(64),evidenceDigest:'d'.repeat(64),
 evidenceMethod:'ON_SITE_DIRECT_OBSERVATION_CLAIM',
 claimedHost:'DESKTOP-AE894KC',claimedService:'Rosevear-CommsHub',
 claimedProductionSha:SHA,
 observedAtMs:time+1000,issuedAtMs:time+1200,expiresAtMs:time+90000,
 receiverOffClaim:true,senderOffClaim:true,
 personalDataIncluded:false,authorityTransfer:false
};
const observerPacket=signed(observerPayload,'observer');
const ownerPayload={
 schema:QL511_OWNER_SCHEMA,challengeSha256:challenge.challengeSha256,
 observerPacketSha256:h(observerPacket),ownerId:'original_owner_ql511',
 decision:'CUSTODY_REVIEW_ONLY_NO_ACTIVATION',
 issuedAtMs:time+1400,expiresAtMs:time+90000,
 receiverEnableAuthorized:false,customerSendAuthorized:false,
 authorityTransfer:false
};
const ownerPacket=signed(ownerPayload,'owner');
const base={
 challenge,observerPacket,ownerPacket,
 observerPublicKeyPem:pub('observer'),ownerPublicKeyPem:pub('owner'),
 independentlyPinnedObserverFingerprint:fp('observer'),
 independentlyPinnedOwnerFingerprint:fp('owner'),
 expectedMainSha:SHA,priorChallengeDigests:[],
 priorObserverPacketDigests:[],now:time+2000
};
test('QL511 creates a fresh short-lived, exact-source challenge from QL510',()=>{
 assert.equal(challenge.state,'QL511_UNSIGNED_ONSITE_CHALLENGE_FIELD_HOLD');
 assert.equal(challenge.payload.schema,QL511_CHALLENGE_SCHEMA);
 assert.equal(challenge.payload.productionSha,SHA);
 assert.equal(challenge.payload.planSha256,plan.planSha256);
 assert.equal(challenge.payload.originalReceiverState,'NOT_INDEPENDENTLY_OBSERVED');
 assert.equal(challenge.payload.expiresAtMs-challenge.payload.issuedAtMs,300000);
 assert.equal(challenge.challengeSha256,h(challenge.payload));
 assert.equal(challenge.fieldCertified,false);
 assert.equal(challenge.receiverStarted,false);
});
test('QL511 two genuine test signatures remain FIELD_HOLD, no physical attestation',()=>{
 const result=ql511ReviewSignedWitnessCustody(base);
 assert.equal(result.state,'QL511_TWO_SIGNED_CUSTODY_CLAIMS_FIELD_HOLD',
  JSON.stringify(result));
 assert.equal(result.observerClaimSignatureVerified,true);
 assert.equal(result.ownerClaimSignatureVerified,true);
 assert.equal(result.twoDistinctExpectedSignerPinsMatched,true);
 assert.equal(result.hardwareDeviceAttested,false);
 assert.equal(result.independentlyEnrolledKeyCustodyVerified,false);
 assert.equal(result.onSiteObservationIndependentlyVerified,false);
 assert.equal(result.replayRegistryIndependentlyVerified,false);
 assert.equal(result.fieldCertified,false);
 assert.equal(result.sendAuthorized,false);
 assert.equal(result.activationAuthorized,false);
 assert.equal(result.receiverStarted,false);
 assert.equal(result.customerMessageSent,false);
 assert.equal(result.providerDelivered,false);
 assert.equal(JSON.stringify(result).includes('independent_observer_ql511'),false);
});
test('QL511 rejects any changed QL510 plan, wrong source or missing nonce',()=>{
 const cases=[
  {plan:{...plan,planSha256:'f'.repeat(64)}},
  {plan:{...plan,checkpoint:{...plan.checkpoint,localGitSha:'f'.repeat(40)}}},
  {plan:{...plan,installExecuted:true}},
  {plan:{...plan,fieldCertified:true}},
  {plan:{...plan,receiverStarted:true}},
  {plan:{...plan,serviceChanged:true}},
  {plan:{...plan,classification:'ALLOW_INSTALL'}},
  {plan:{...plan,blockers:[]}},
  {expectedMainSha:'e'.repeat(40)},
  {nonceHex:'z'.repeat(64)},
  {nonceHex:''}
 ];
 for(const change of cases){
  const v=ql511CreateCustodyChallenge({plan,expectedMainSha:SHA,
   nonceHex:'b'.repeat(64),now:time,...change});
  assert.equal(v.state,'HOLD',Object.keys(change).join(','));
  assert.equal(v.receiverStarted,false);
 }
});
test('QL511 verifies original owner and observer signatures and denies privilege mutation',()=>{
 const changes=[
  {observerPacket:signed(observerPayload,'other')},
  {observerPacket:signed({...observerPayload,evidenceDigest:'a'.repeat(64)},'other')},
  {observerPacket:signed({...observerPayload,claimedService:'Other-Worker'},'observer')},
  {observerPacket:signed({...observerPayload,claimedHost:'OTHER-PC'},'observer')},
  {observerPacket:signed({...observerPayload,claimedProductionSha:'f'.repeat(40)},'observer')},
  {observerPacket:signed({...observerPayload,authorityTransfer:true},'observer')},
  {observerPacket:signed({...observerPayload,receiverOffClaim:false},'observer')},
  {observerPacket:signed({...observerPayload,senderOffClaim:false},'observer')},
  {observerPacket:signed({...observerPayload,personalDataIncluded:true},'observer')},
  {observerPacket:signed({...observerPayload,evidenceMethod:'REMOTE_CI_MOCK'},'observer')},
  {observerPacket:signed({...observerPayload,observedAtMs:time-1000},'observer')},
  {observerPacket:signed({...observerPayload,expiresAtMs:time+400000},'observer')},
  {observerPacket:signed({...observerPayload,observerId:'owner_id_ql511'},'observer')},
  {ownerPacket:signed(ownerPayload,'other')},
  {ownerPacket:signed({...ownerPayload,decision:'AUTHORIZE_INSTALL'},'owner')},
  {ownerPacket:signed({...ownerPayload,receiverEnableAuthorized:true},'owner')},
  {ownerPacket:signed({...ownerPayload,customerSendAuthorized:true},'owner')},
  {ownerPacket:signed({...ownerPayload,authorityTransfer:true},'owner')},
  {ownerPacket:signed({...ownerPayload,observerPacketSha256:'b'.repeat(64)},'owner')},
  {ownerPacket:signed({...ownerPayload,ownerId:observerPayload.observerId},'owner')},
  {ownerPacket:signed({...ownerPayload,expiresAtMs:time+400000},'owner')},
  {observerPublicKeyPem:pub('owner')},
  {independentlyPinnedObserverFingerprint:fp('other')},
  {independentlyPinnedOwnerFingerprint:fp('other')},
  {expectedMainSha:'f'.repeat(40)}
 ];
 for(const change of changes){
  const v=ql511ReviewSignedWitnessCustody({...base,...change});
  assert.equal(v.state,'HOLD',Object.keys(change).join(','));
  assert.equal(v.receiverStarted,false);
  assert.equal(v.customerMessageSent,false);
  assert.equal(v.fieldCertified,false);
 }
});
test('QL511 replay, stale, forged challenge and replay-list corruption all HOLD',()=>{
 const bad=[
  {now:time+301000},
  {challenge:{...challenge,challengeSha256:'f'.repeat(64)}},
  {challenge:{...challenge,payload:{...challenge.payload,nonceHex:'f'.repeat(64)}}},
  {challenge:{...challenge,payload:{...challenge.payload,
    originalReceiverState:'OFF'}}},
  {challenge:{...challenge,payload:{...challenge.payload,
    expiresAtMs:time+900000}}},
  {priorChallengeDigests:[challenge.challengeSha256]},
  {priorObserverPacketDigests:[h(observerPacket)]},
  {priorObserverPacketDigests:['invalid']},
  {priorChallengeDigests:'wrong-type'}
 ];
 for(const change of bad){
  const v=ql511ReviewSignedWitnessCustody({...base,...change});
  assert.equal(v.state,'HOLD',Object.keys(change).join(','));
  assert.equal(v.sendAuthorized,false);
  assert.equal(v.fieldCertified,false);
 }
});
test('QL511 packets and outputs never propagate private Windows identities or secrets',()=>{
 const x=ql511ReviewSignedWitnessCustody({
  ...base,observerPacket:{...observerPacket,secret:'DO_NOT_LEAK_PASSWORD'}});
 assert.equal(x.state,'HOLD');
 assert.equal(JSON.stringify(x).includes('DO_NOT_LEAK_PASSWORD'),false);
 const success=ql511ReviewSignedWitnessCustody(base);
 const s=JSON.stringify(success);
 for(const t of ['password','privateKey','signingSecret','original-owner-email'])
  assert.equal(s.includes(t),false);
});
test('QL511 CLI status is inert and refuses install, receiver, send and signing',()=>{
 const cli=fileURLToPath(new URL('./ql511-original-host-challenge-cli.mjs',import.meta.url));
 const call=args=>{
  const p=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  assert.ok(p.stdout.startsWith('{'),p.stderr);
  return {exit:p.status,output:JSON.parse(p.stdout)};
 };
 const status=call(['--status']);
 assert.equal(status.exit,0);
 assert.equal(status.output.fieldCertified,false);
 assert.equal(status.output.receiverStarted,false);
 assert.equal(status.output.privateKeysRead,false);
 const forbidden=[
  ['--install'],['--start'],['--activate'],['--send'],['--sign'],
  ['--receiver-enable'],['--reboot'],['--rollback'],
  ['--challenge'],['--challenge','bad'],['--status','--install']
 ];
 for(const cmd of forbidden){
  const p=call(cmd);
  assert.equal(p.exit,2,cmd.join(' '));
  assert.equal(p.output.state,'HOLD');
  assert.equal(p.output.serviceStarted,false);
  assert.equal(p.output.receiverStarted,false);
  assert.equal(p.output.customerMessageSent,false);
 }
 if(process.platform!=='win32'||process.env.COMPUTERNAME!=='DESKTOP-AE894KC'){
  const p=call(['--challenge',SHA]);
  assert.equal(p.exit,2);
  assert.equal(p.output.state,'HOLD');
 }
});
