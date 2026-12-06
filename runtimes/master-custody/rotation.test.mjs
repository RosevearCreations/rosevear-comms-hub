import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {
  CustodyHold,assessRotation,digest,emergencyRevoke,requireVerifiedCustody,
  rotateScopedKey,isOpaqueHandle
} from './rotation.mjs';

const NOW = Date.parse('2026-11-04T03:00:00Z');
const iso = delta => new Date(NOW+delta).toISOString();
const hash = value => digest(value);
const uuid = '11111111-1111-4111-8111-111111111111';
function scope(overrides={}) {
  return {
    shellId:'yw',purpose:'BROKER_SIGN',
    ownerAuthorizationSha256:hash('owner receipt'),
    sourceAuthorizationSha256:hash('source receipt'),
    workload:{id:uuid,state:'VERIFIED',attestationSha256:hash('attestation'),expiresAt:iso(86400000)},
    issuer:{id:'issuer-1',shellId:'yw',state:'VERIFIED',algorithm:'Ed25519',
      publicKeySha256:hash('source public key'),originalProofSha256:hash('original B'),
      custodySha256:hash('independent'),sourceApprovalSha256:hash('source receipt')},
    active:{id:'handle-1',shellId:'yw',purpose:'BROKER_SIGN',provider:'SUPABASE_VAULT',
      opaqueRef:'vault:'+uuid,keyVersion:3,activationReceiptSha256:hash('activation'),
      issuerRecordId:'issuer-1',workloadId:uuid,
      expiresAt:iso(86400000),nextRotationAt:iso(60000),state:'ACTIVE'},
    ...overrides
  };
}
const isHold = code => e => e instanceof CustodyHold && e.code===code;
function harness(input=scope()) {
  const events=[];
  const store={
    loadVerifiedScope:async()=>input,
    claim:async()=>{events.push('CLAIM');return {id:'job-1',leaseToken:'only-private-coordinator',expiresAt:iso(300000)};},
    markDualKey:async()=>{events.push('DUAL');},
    commitCutover:async(_,payload)=>{events.push('CUTOVER');assert.equal(payload.expectedVersion,3);},
    quarantine:async(_,payload)=>{events.push('QUARANTINE:'+payload.reason);},
    loadHandleForRevocation:async()=>input.active,
    markRevoked:async()=>{events.push('REVOKED');}
  };
  const provider={
    stageVersion:async()=>{events.push('KMS_STAGE');return {
      shellId:'yw',purpose:'BROKER_SIGN',provider:'SUPABASE_VAULT',
      opaqueRef:'vault:22222222-2222-4222-8222-222222222222',keyVersion:4};},
    revoke:async()=>{events.push('KMS_REVOKE');}
  };
  const peerVerifier={verifyBothSides:async params=>{
    events.push('DUAL_VERIFY');
    return {shellId:'yw',purpose:'BROKER_SIGN',nonce:params.nonce,
      issuerFingerprint:params.issuerFingerprint,previousVersion:3,candidateVersion:4,
      oldVerified:true,newVerified:true,sourceReceiptSha256:hash('peer signed'),
      brokerReceiptSha256:hash('broker signed')};
  }};
  return {events,store,provider,peerVerifier};
}
const args = h => ({shellId:'yw',purpose:'BROKER_SIGN',
  store:h.store,provider:h.provider,peerVerifier:h.peerVerifier,
  now:()=>NOW,nonce:randomUUID()});

test('requires exact authentic shell and independent trusted workload + issuer + owner decisions',()=>{
  // The fixture's original 24-hour certificate expires after 2026-11-05.
  // Fix the clock to the fixture epoch; production custody still uses real time.
  assert.equal(requireVerifiedCustody(scope(),{now:NOW}).shellId,'yw');
  for(const [change,code] of [
    [{shellId:'rosevear-landscaping'},'UNKNOWN_SHELL'],
    [{workload:{...scope().workload,state:'PENDING'}},'WORKLOAD_NOT_ATTESTED'],
    [{workload:{...scope().workload,expiresAt:iso(-1)}},'WORKLOAD_NOT_ATTESTED'],
    [{issuer:{...scope().issuer,shellId:'icamp'}},'ISSUER_NOT_PINNED'],
    [{issuer:{...scope().issuer,state:'REVOKED'}},'ISSUER_NOT_PINNED'],
    [{sourceAuthorizationSha256:hash('swapped approval')},'ORIGINAL_APPROVAL_MISSING'],
    [{ownerAuthorizationSha256:null},'ORIGINAL_APPROVAL_MISSING'],
    [{active:{...scope().active,shellId:'icamp'}},'ACTIVE_HANDLE_INVALID'],
    [{active:{...scope().active,expiresAt:iso(-1)}},'ACTIVE_HANDLE_INVALID']
  ]) assert.throws(()=>requireVerifiedCustody(scope(change),{now:NOW}),isHold(code));
});
test('opaque handles are tightly shaped and never plaintext strings',()=>{
  assert.equal(isOpaqueHandle(scope().active),true);
  assert.equal(isOpaqueHandle({provider:'MANAGED_KMS',opaqueRef:'kms:projects/account/keys/primary'}),true);
  for(const ref of ['super-secret','vault:plaintext','kms:short','kms:evil?token=abc',
    'kms:\nwindow.localStorage']) assert.equal(isOpaqueHandle({provider:'MANAGED_KMS',opaqueRef:ref}),false);
});
test('monitor-only assessment has zero peer calls and no privilege expansion',()=>{
  assert.equal(assessRotation(scope(),{now:NOW}).decision,'ROTATION_DUE');
  const later=scope({active:{...scope().active,nextRotationAt:iso(40*86400000),expiresAt:iso(45*86400000)}});
  assert.deepEqual({...assessRotation(later,{now:NOW}),keyMaterialReturned:false}.permissionsAdded,0);
  assert.equal(assessRotation(later,{now:NOW}).decision,'MONITOR');
});
test('valid due rotation uses overlap, verifies both sides, then cuts over without secrets',async()=>{
  const h=harness();
  const result=await rotateScopedKey(args(h));
  assert.deepEqual(h.events,['CLAIM','KMS_STAGE','DUAL','DUAL_VERIFY','CUTOVER']);
  assert.deepEqual(result,{state:'CUTOVER',shellId:'yw',purpose:'BROKER_SIGN',
    previousVersion:3,newVersion:4,receiptSha256:hash('broker signed'),
    permissionsAdded:0,keyMaterialReturned:false});
});
test('concurrent lease is fail-closed before reaching the key provider',async()=>{
  const h=harness();h.store.claim=async()=>null;
  await assert.rejects(rotateScopedKey(args(h)),isHold('CONCURRENT_ROTATION'));
  assert.deepEqual(h.events,[]);
});
test('wrong shell, unsupported scope, not-due and absent coordinator do nothing',async()=>{
  const h=harness();
  await assert.rejects(rotateScopedKey({...args(h),shellId:'icamp'}),isHold('CROSS_SCOPE_MISMATCH'));
  await assert.rejects(rotateScopedKey({...args(h),purpose:'SEND_CUSTOMER_SMS'}),isHold('INVALID_PURPOSE'));
  await assert.rejects(rotateScopedKey({...args(h),overlapMs:2000}),isHold('OVERLAP_OUT_OF_RANGE'));
  await assert.rejects(rotateScopedKey({shellId:'yw',purpose:'BROKER_SIGN'}),isHold('PRIVATE_COORDINATOR_UNAVAILABLE'));
  assert.deepEqual(h.events,[]);
});
test('managed service outage quarantines job; never cuts over or logs a secret',async()=>{
  const h=harness();
  h.provider.stageVersion=async()=>{throw new Error('private provider trace has sensitive material');};
  await assert.rejects(rotateScopedKey(args(h)),isHold('ROTATION_PROVIDER_FAILED'));
  assert.deepEqual(h.events,['CLAIM','QUARANTINE:ROTATION_PROVIDER_FAILED']);
});
test('swapped issuer, wrong new key, failed dual key, and replay nonce all quarantine',async()=>{
  for(const scenario of ['issuer','scope','dual','nonce']){
    const h=harness();
    if(scenario==='issuer')h.store.loadVerifiedScope=async()=>scope({issuer:{...scope().issuer,shellId:'icamp'}});
    if(scenario==='scope')h.provider.stageVersion=async()=>({...await harness().provider.stageVersion(),shellId:'icamp'});
    if(scenario==='dual')h.peerVerifier.verifyBothSides=async p=>({...await harness().peerVerifier.verifyBothSides(p),newVerified:false});
    if(scenario==='nonce')h.peerVerifier.verifyBothSides=async p=>({...await harness().peerVerifier.verifyBothSides(p),nonce:randomUUID()});
    await assert.rejects(rotateScopedKey(args(h)),isHold({
      issuer:'ISSUER_NOT_PINNED',scope:'STAGED_HANDLE_INVALID',
      dual:'DUAL_SIDE_VERIFICATION_FAILED',nonce:'DUAL_SIDE_VERIFICATION_FAILED'
    }[scenario]));
    assert.equal(h.events.includes('CUTOVER'),false);
    if(scenario!=='issuer')assert.equal(h.events.some(x=>x.startsWith('QUARANTINE:')),true);
  }
});
test('emergency revocation checks exact scope and preserves no replacement permissions',async()=>{
  const h=harness();
  await assert.rejects(emergencyRevoke({shellId:'icamp',purpose:'BROKER_SIGN',
    handleId:'handle-1',store:h.store,provider:h.provider,
    emergencyAuthorizationSha256:hash('emergency')}),isHold('CROSS_SCOPE_MISMATCH'));
  assert.deepEqual(h.events,[]);
  const result=await emergencyRevoke({shellId:'yw',purpose:'BROKER_SIGN',
    handleId:'handle-1',store:h.store,provider:h.provider,
    emergencyAuthorizationSha256:hash('emergency')});
  assert.deepEqual(h.events,['KMS_REVOKE','REVOKED']);
  assert.equal(result.permissionsAdded,0);
});
test('SQL is client inaccessible, no seeded identities/keys, and custody receipts are immutable',()=>{
  const sql=readFileSync(new URL('../../database/migrations/0010_ql332_managed_custody.sql',import.meta.url),'utf8');
  const tables=['master_workload_identities','master_peer_issuers','master_managed_key_handles',
    'master_rotation_jobs','master_custody_receipts'];
  for(const table of tables){
    assert.match(sql,new RegExp('ALTER TABLE public\\.'+table+' ENABLE ROW LEVEL SECURITY'));
    assert.match(sql,new RegExp('ALTER TABLE public\\.'+table+' FORCE ROW LEVEL SECURITY'));
  }
  assert.match(sql,/FROM PUBLIC, anon, authenticated/);
  assert.match(sql,/CREATE TRIGGER master_custody_receipt_no_edit/);
  assert.match(sql,/UNIQUE \(shell_id,purpose,key_version\)/);
  assert.match(sql,/master_rotation_single_inflight_per_scope/);
  for(const index of ['master_managed_handle_issuer_fk','master_managed_handle_workload_fk',
    'master_rotation_previous_handle_fk','master_rotation_candidate_handle_fk',
    'master_custody_receipt_job_fk'])
    assert.match(sql,new RegExp(index));
  assert.match(sql,/FOREIGN KEY \(shell_id,job_id\)\s+REFERENCES public\.master_rotation_jobs\(shell_id,job_id\)/);
  assert.doesNotMatch(sql,/GRANT (?:SELECT|INSERT|UPDATE|DELETE|EXECUTE).*TO (?:anon|authenticated)/i);
  assert.doesNotMatch(sql,/INSERT INTO public\.master_/i);
  assert.doesNotMatch(sql,/SECURITY DEFINER/i);
});

import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {canonicalize} from '../master-discovery/manifest.mjs';
import {ql534AdmitEnrollmentProof} from './ql534-provider-enrollment.mjs';
const now534=Date.parse('2026-12-03T14:45:00Z');
const rsa534=generateKeyPairSync('rsa',{modulusLength:2048}),peer534=generateKeyPairSync('ed25519');
const fp534=k=>createHash('sha256').update(k.export({format:'der',type:'spki'})).digest('hex');
const hash534=v=>createHash('sha256').update(v).digest('hex');
function args534(changes={},headerChanges={},peerChanges={}){
 const n=Math.floor(now534/1000),policy={provider:'MANAGED_KMS_OIDC',shellId:'icamp',
  issuer:'https://issuer.example.com',subject:'workload_test_subject',audience:'comms-enrollment-test',tokenType:'JWT',
  keyId:'key_test_534',providerKeySha256:fp534(rsa534.publicKey),peerKeySha256:fp534(peer534.publicKey),
  sourceRevision:'a'.repeat(40),challengeNonce:'b'.repeat(64),expiresAtMs:now534+300000};
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const h=enc({alg:'RS256',typ:'JWT',kid:policy.keyId,...headerChanges});
 const p=enc({iss:policy.issuer,sub:policy.subject,aud:policy.audience,jti:'jti_test_534',
  iat:n-10,exp:n+60,...changes});
 const token=h+'.'+p+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+p),rsa534.privateKey).toString('base64url');
 const payload={schema:'rosevear.comms.ql534.peer-enrollment-proof.v1',shellId:policy.shellId,
 sourceRevision:policy.sourceRevision,providerTokenSha256:hash534(token),challengeNonce:policy.challengeNonce,
 sourceKeySha256:policy.peerKeySha256,issuedAt:n-5,expiresAt:n+30,purpose:'METADATA_TEST_ENROLLMENT_ONLY',
 authorityTransfer:false,customerDataIncluded:false,...peerChanges};
 const peerPacket={payload,signature:sign(null,Buffer.from(canonicalize(payload)),peer534.privateKey).toString('base64url')};
 const seen=new Set();
 return {token,peerPacket,policy,providerPublicKeyPem:rsa534.publicKey.export({type:'spki',format:'pem'}),
 peerPublicKeyPem:peer534.publicKey.export({type:'spki',format:'pem'}),now:now534,
 replayLedger:{async claimOnce({replayKey,challengeKey}){if(seen.has(replayKey)||seen.has(challengeKey))return false;seen.add(replayKey);seen.add(challengeKey);return true}}};
}
test('QL534 independently pinned provider and peer signatures admit only metadata proof; repeat fails',async()=>{
 const a=args534(),r=await ql534AdmitEnrollmentProof(a);
 assert.equal(r.state,'SIGNED_ENROLLMENT_PROOF_ADMITTED_REVIEW_ONLY');assert.equal(r.enrolled,false);assert.equal(r.canGrant,false);assert.equal(r.canSend,false);
 assert.equal((await ql534AdmitEnrollmentProof(a)).reason,'DUPLICATE_OR_UNAVAILABLE_ENROLLMENT_REPLAY_LEDGER');
 assert.ok(!JSON.stringify(r).includes(a.token));
});
test('QL534 denies wrong issuer, subject, audience, algorithm, expiry, peer and revision before replay claim',async()=>{
 const n=Math.floor(now534/1000);
 for(const a of [args534({iss:'https://other.example.com'}),args534({sub:'other-workload'}),args534({aud:'other-audience'}),args534({exp:n-1}),args534({}, {alg:'none'}),args534({}, {jku:'https://untrusted.example.com'}),args534({}, {},{shellId:'yw'}),args534({}, {},{sourceRevision:'f'.repeat(40)}),args534({}, {},{challengeNonce:'f'.repeat(64)})]){
  let claims=0;a.replayLedger={async claimOnce(){claims++;return true}};
  assert.equal((await ql534AdmitEnrollmentProof(a)).state,'HOLD');assert.equal(claims,0);
 }
 const a=args534();a.policy={...a.policy,providerKeySha256:'f'.repeat(64)};
 assert.equal((await ql534AdmitEnrollmentProof(a)).state,'HOLD');
});

test('AIDP483 exact provider trust: signed token, wrong audience, expiry and forgery denial',async()=>{
 const {generateKeyPairSync,sign}=await import('node:crypto');
 const {verifyTrustCredential,TRUST_PATH,admitTrustProbe}=await import('../../worker/build483-provider-trust.js');
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwks={keys:[{...publicKey.export({format:'jwk'}),kid:'fixture',alg:'RS256',use:'sig'}]};
 const team='johns-projects-8f256ece',now=Date.now(),n=Math.floor(now/1000);
 const p={iss:'https://oidc.vercel.com/'+team,aud:'https://rosevear-comms-hub.devilndovelive.workers.dev'+TRUST_PATH,sub:'owner:'+team+':project:ai-data-platform:environment:production',owner:team,owner_id:'team_77mBUmJKBlSKp9TZc9TP04pl',project:'ai-data-platform',project_id:'prj_c77qYbWkCLnC2XcfZupHh3ITo1HF',environment:'production',jti:randomUUID(),iat:n,exp:n+300,act:{aud:'https://vercel.com/'+team,iat:n-1}};
 const make=c=>{const b=Buffer.from(JSON.stringify({alg:'RS256',typ:'JWT',kid:'fixture'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(c)).toString('base64url');return b+'.'+sign('RSA-SHA256',Buffer.from(b),privateKey).toString('base64url')};
 assert.ok(await verifyTrustCredential(make(p),jwks,now));
 for(const q of [{...p,aud:'wrong'},{...p,project_id:'wrong'},{...p,environment:'preview'},{...p,iat:n-31,act:{...p.act,iat:n-32}},{...p,exp:n},{...p,act:{...p.act,aud:'wrong'}}])assert.equal(await verifyTrustCredential(make(q),jwks,now),null);
 assert.equal(await verifyTrustCredential(make(p).slice(0,-2)+'xx',jwks,now),null);
 assert.equal((await admitTrustProbe(new Request('https://signer.internal/broker-trust/admit'),{},{})).status,503);
 const route=readFileSync(new URL('../../worker/build432-sysop-telemetry.js',import.meta.url),'utf8');
 assert.match(route,/build483-provider-trust-isolated-v1/);
 const source=readFileSync(new URL('../../worker/build483-provider-trust.js',import.meta.url),'utf8');
 assert.match(source,/storage\.transaction/);assert.match(source,/DENY_REPLAY_OR_EXPIRED/);assert.match(source,/grantsCreated:0/);
});
