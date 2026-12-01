import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import {SOURCES,inspectManifest,sourceManifestUrl,discoverSource,compareManifest,payloadForSigning} from './manifest.mjs';
const locations={yw:'../../../../yw/public',icamp:'../../../../iCamp/public',rosiedazzlers:'../../../../rosiedazzlers',
  devilndove:'../../../../devilndove-site','ai-data-platform':'../../../../ai-data-platform/apps/web/public',
  'rosevear-ai-hub':'../../../../rosevear-ai-hub/apps/web/public'};
// CI clones only Comms Hub; immutable fixture establishes contract without a cross-repo checkout.
const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
test('all six identities reconcile and no unsigned discovery grants connectivity',()=>{
  assert.equal(Object.keys(SOURCES).length,6);
  for(const [id,s] of Object.entries(SOURCES)){
    const m={...structuredClone(fixture),source_id:id,source_app_id:s.app,source_role:s.role,
      repository:`RosevearCreations/${s.repo}`,issuer:s.app,tenant_boundary:s.boundary,
      legacy_integration_v1:{...fixture.legacy_integration_v1,app_id:s.app}};
    assert.equal(inspectManifest(m).status,'DISCOVERED_UNSIGNED_HELD');
  }
  assert.equal(locations.yw,'../../../../yw/public');
});
test('missing, surplus, privileged, wrong issuer, audience, tenant and origin deny',()=>{
  for(const change of [m=>{delete m.failure_behavior},m=>{m.secret='token'},
    m=>{m.issuer='icamp'},m=>{m.audience='owned-child'},m=>{m.tenant_boundary='tenant'},
    m=>{m.transport.origin='https://attacker.invalid'},m=>{m.transport.redirects='FOLLOW'},
    m=>{m.legacy_integration_v1.allowed_paths.push('/api/customers')},
    m=>{m.legacy_integration_v1.app_id='yw'},m=>{m.manifest_version='2.0.0'},
    m=>{m.requested_scope='customer_read'},m=>{m.source_id='unknown'}]){
    const m=structuredClone(fixture);change(m);assert.match(inspectManifest(m).status,/^DENY_/);
  }
});
test('detached signature uses separately pinned public key and cannot itself authorize source',()=>{
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const m=structuredClone(fixture);
  m.signature={algorithm:'Ed25519',key_id:'source-key-receipted-1',value:'',state:'SIGNED'};
  m.signature.value=sign(null,payloadForSigning(m),privateKey).toString('base64url');
  const pin={sourceId:'yw',issuer:'yard-workers',keyId:m.signature.key_id,publicKeyPem:publicKey.export({format:'pem',type:'spki'}),
    independentlyVerified:true,approvedSourceOwner:true,originalProofB:true};
  assert.equal(inspectManifest(m).status,'NO_INDEPENDENT_TRUST_PIN_HELD');
  assert.equal(inspectManifest(m,pin).status,'SIGNED_MANIFEST_VERIFIED_SOURCE_GRANT_HELD');
  assert.equal(inspectManifest({...m,source_revision:'a'.repeat(40)},pin).status,'DENY_INVALID_SIGNATURE');
  assert.equal(inspectManifest(m,{...pin,approvedSourceOwner:false}).verified,false);
});
test('pinned only immutable GitHub raw path and denies redirects, 404,409,429,5xx',async()=>{
  const sha='a'.repeat(40),url=sourceManifestUrl('yw',sha);
  assert.ok(url.endsWith(`${sha}/public/.well-known/rosevear-integration-manifest.json`));
  assert.throws(()=>sourceManifestUrl('yw','dev'));
  for(const status of [302,404,409,429,500,503]){
    const result=await discoverSource('yw',sha,async()=>({status}));
    assert.equal(result.connected,false);
  }
  assert.equal((await discoverSource('yw',sha,async()=>({status:200,url:'https://evil.invalid',arrayBuffer:async()=>Buffer.from('{}')}))).status,'DENY_REDIRECT');
  const valid=await discoverSource('yw',sha,async()=>({status:200,url,arrayBuffer:async()=>Buffer.from(JSON.stringify(fixture))}));
  assert.equal(valid.status,'DISCOVERED_UNSIGNED_HELD');
  assert.equal(valid.manifestSha256.length,64);
});
test('schema drift proposes, incompatible identity denies, replay cannot escalate',()=>{
  assert.equal(compareManifest(fixture,fixture).status,'NO_DRIFT_HELD');
  assert.equal(compareManifest(fixture,{...fixture,source_revision:'a'.repeat(40)}).status,'COMPATIBLE_PROPOSAL_REVIEW_REQUIRED_HELD');
  assert.equal(compareManifest(fixture,{...fixture,manifest_version:'2.0.0'}).status,'INCOMPATIBLE_REVIEW_REQUIRED_HELD');
  assert.equal(inspectManifest({...fixture,connection_state:'CONNECTED'}).verified,false);
});

// Exact public manifests from the 2026-12-01 failed production discovery audit.
const ql525Sources={
  "yw": {
    "schema": "rosevear.integration.discovery.v1",
    "manifest_version": "1.1.0",
    "source_id": "yw",
    "source_app_id": "yard-workers",
    "source_role": "platform_shell",
    "repository": "RosevearCreations/yw",
    "source_revision": null,
    "source_revision_state": "HOLD_UNVERIFIED_SOURCE_REVISION",
    "source_revision_binding": {
      "production": "build_time_vercel_git_commit_sha",
      "condition": "VERCEL_ENV=production AND VERCEL_GIT_COMMIT_REF=main",
      "if_unavailable": "HOLD_UNVERIFIED_SOURCE_REVISION"
    },
    "issuer": "yard-workers",
    "audience": "rosevear-master",
    "tenant_boundary": "platform_shell",
    "legacy_integration_v1": {
      "app_id": "yard-workers",
      "method": "GET",
      "allowed_paths": [
        "/api/integration/v1/health",
        "/api/integration/v1/capabilities"
      ],
      "authorization": "source_owned_required"
    },
    "transport": {
      "origin": null,
      "manifest_path": "/.well-known/rosevear-integration-manifest.json",
      "redirects": "DENY"
    },
    "requested_scope": "public_nonsecret_discovery_only",
    "failure_behavior": "HOLD_AND_QUARANTINE",
    "signature": {
      "algorithm": "Ed25519",
      "key_id": null,
      "value": null,
      "state": "AWAITING_INDEPENDENT_SOURCE_SIGNER"
    },
    "connection_state": "DISCONNECTED / HOLD"
  },
  "icamp": {
    "schema": "rosevear.integration.discovery.v1",
    "manifest_version": "1.0.0",
    "source_id": "icamp",
    "source_app_id": "icamp",
    "source_role": "platform_shell",
    "repository": "RosevearCreations/iCamp",
    "source_revision": "1f29c23f5fba7c2326e09873ebff42223622044b",
    "issuer": "icamp",
    "audience": "rosevear-master",
    "tenant_boundary": "platform_shell",
    "legacy_integration_v1": {
      "app_id": "icamp",
      "method": "GET",
      "allowed_paths": [
        "/api/integration/v1/health",
        "/api/integration/v1/capabilities"
      ],
      "authorization": "source_owned_required"
    },
    "transport": {
      "origin": null,
      "manifest_path": "/.well-known/rosevear-integration-manifest.json",
      "redirects": "DENY"
    },
    "requested_scope": "public_nonsecret_discovery_only",
    "failure_behavior": "HOLD_AND_QUARANTINE",
    "signature": {
      "algorithm": "Ed25519",
      "key_id": null,
      "value": null,
      "state": "AWAITING_INDEPENDENT_SOURCE_SIGNER"
    },
    "connection_state": "DISCONNECTED / HOLD"
  }
};
test('QL-525 accepts the exact two public source formats only as unsigned HOLD',async()=>{
  for(const [id,m] of Object.entries(ql525Sources)){
    const result=inspectManifest(m);
    assert.deepEqual([result.status,result.verified,result.connected,result.authorized],['DISCOVERED_UNSIGNED_HELD',false,false,false]);
    const sha='a'.repeat(40),url=sourceManifestUrl(id,sha);
    const liveShape=await discoverSource(id,sha,async()=>({status:200,url,arrayBuffer:async()=>Buffer.from(JSON.stringify(m))}));
    assert.equal(liveShape.status,'DISCOVERED_UNSIGNED_HELD');
    assert.equal(liveShape.connected,false);
  }
  assert.equal(inspectManifest(ql525Sources.yw).sourceRevisionState,'HOLD_UNVERIFIED_SOURCE_REVISION');
});
test('QL-525 refuses forged revision, foreign aliases, extra keys and privilege escalation',()=>{
  for(const [id,change] of [
    ['yw',m=>{m.source_revision='a'.repeat(40)}],
    ['yw',m=>{m.source_revision_binding.condition='always'}],
    ['yw',m=>{m.source_revision_binding.secret='x'}],
    ['yw',m=>{m.source_revision_state='VERIFIED'}],
    ['yw',m=>{m.manifest_version='1.2.0'}],
    ['yw',m=>{m.signature.state='SIGNED';m.signature.key_id='untrusted-key-id-123';m.signature.value='abc'}],
    ['yw',m=>{m.transport.origin='https://evil.invalid'}],
    ['yw',m=>{m.connection_state='CONNECTED'}],
    ['icamp',m=>{m.source_role='support_broker'}],
    ['icamp',m=>{m.repository='RosevearCreations/yw'}],
    ['icamp',m=>{m.signature.state='SIGNED';m.signature.key_id='untrusted-key-id-123';m.signature.value='abc'}],
    ['icamp',m=>{m.source_revision=null}],
    ['icamp',m=>{m.requested_scope='customer_read'}],
    ['icamp',m=>{m.source_id='constructor'}]
  ]){
    const m=structuredClone(ql525Sources[id]);change(m);assert.match(inspectManifest(m).status,/^DENY_/);
  }
  assert.throws(()=>sourceManifestUrl('constructor','a'.repeat(40)));
});
