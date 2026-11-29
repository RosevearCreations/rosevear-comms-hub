import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign,X509Certificate} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {canonicalize} from './manifest.mjs';
import {QL512_POLICY_SCHEMA,QL512_CAPTURE_SCHEMA,
 ql512ReviewOfflineProviderTls} from './ql512-private-provider-tls-audit.mjs';

// Public, local-only test certificates. No corresponding private TLS keys are
// stored, installed or used. These fixtures are NOT real provider evidence.
const caPem=`-----BEGIN CERTIFICATE-----
MIIBWzCCAQCgAwIBAgICA+kwCgYIKoZIzj0EAwIwIjEgMB4GA1UEAwwXUUw1MTIg
VGVzdCBPbmx5IFJvb3QgQ0EwHhcNMjUwMTAxMDAwMDAwWhcNNDAwMTAxMDAwMDAw
WjAiMSAwHgYDVQQDDBdRTDUxMiBUZXN0IE9ubHkgUm9vdCBDQTBZMBMGByqGSM49
AgEGCCqGSM49AwEHA0IABMxL3amH38pnS5WHchYjswytbzcvJG4M9H2ANZ+24i7N
JOBuSekrRpgRwmzslIlKC8d3TKaWV/0/h7rN/9deUmejJjAkMBIGA1UdEwEB/wQI
MAYBAf8CAQAwDgYDVR0PAQH/BAQDAgGGMAoGCCqGSM49BAMCA0kAMEYCIQCiNsfh
Gji5qlQTImntBwYc9z42+bHdHwWbOHN/I/u2VgIhAO5MuDTv9335USgiIIbtdu8n
lg0XDMPc6WkMffZrNc86
-----END CERTIFICATE-----`;
const leafPem=`-----BEGIN CERTIFICATE-----
MIIBgDCCASWgAwIBAgICA+owCgYIKoZIzj0EAwIwIjEgMB4GA1UEAwwXUUw1MTIg
VGVzdCBPbmx5IFJvb3QgQ0EwHhcNMjUwMTAxMDAwMDAwWhcNMzUwMTAxMDAwMDAw
WjAjMSEwHwYDVQQDDBhhcGkucHJvdmlkZXIuZXhhbXBsZS5uZXQwWTATBgcqhkjO
PQIBBggqhkjOPQMBBwNCAARI5t8dsrZnI9vHDdLRcUn/VwxCjv58NmRKr6VTu6eU
2EWsOejQJYoPAy2GOlNQsZLsebs0qtF8+N0v27ffBvUZo0owSDAMBgNVHRMBAf8E
AjAAMCMGA1UdEQQcMBqCGGFwaS5wcm92aWRlci5leGFtcGxlLm5ldDATBgNVHSUE
DDAKBggrBgEFBQcDATAKBggqhkjOPQQDAgNJADBGAiEA2bqWQl0X5vgictjnGegp
6bIrjtWskm/v8tHiUEq4aVQCIQDzAdiY4vtydf8JAy2WZ/WPPrjQAka6KaNw0toM
eNNcMQ==
-----END CERTIFICATE-----`;
const xca=new X509Certificate(caPem),xleaf=new X509Certificate(leafPem);
const hash=v=>createHash('sha256').update(v).digest('hex');
const jsonHash=v=>hash(canonicalize(v));
const spki=v=>hash(v.publicKey.export({type:'spki',format:'der'}));
const caPin=spki(xca),leafPin=spki(xleaf);
const keys=Object.fromEntries(['owner','reviewer','forger']
 .map(n=>[n,generateKeyPairSync('ed25519')]));
const pub=n=>keys[n].publicKey.export({format:'pem',type:'spki'});
const fp=n=>hash(keys[n].publicKey.export({format:'der',type:'spki'}));
const signed=(payload,n)=>({payload,signature:sign(null,
 Buffer.from(canonicalize(payload)),keys[n].privateKey).toString('base64url')});
const origin='https://api.provider.example.net';
const path='/internal/rosevear/provider/receipts/v1';
const now=Date.now();
function fixture(t=now,pChanges={},qChanges={}){
 const policy=signed({
  schema:QL512_POLICY_SCHEMA,endpointOrigin:origin,requestPath:path,
  approvedCaSpkiSha256:caPin,approvedLeafSpkiSha256:leafPin,
  ownerId:'original_owner_ql512',purpose:'PROVIDER_RECEIPT_READBACK_ONLY',
  transportMode:'PINNED_HTTPS_443_NO_REDIRECTS',
  issuedAtMs:t-10000,expiresAtMs:t+600000,
  receiverEnableApproved:false,customerSendApproved:false,
  customerDataIncluded:false,authorityTransfer:false,...pChanges
 },'owner');
 const capture=signed({
  schema:QL512_CAPTURE_SCHEMA,policyPacketSha256:jsonHash(policy),
  reviewerId:'independent_reviewer_ql512',endpointOrigin:policy.payload.endpointOrigin,
  leafCertificateDerSha256:hash(xleaf.raw),
  caCertificateDerSha256:hash(xca.raw),
  captureMethod:'INDEPENDENT_READ_ONLY_TLS_SNAPSHOT_CLAIM',
  observedAtMs:t-2000,issuedAtMs:t-1000,expiresAtMs:t+60000,
  customerDataIncluded:false,authorityTransfer:false,...qChanges
 },'reviewer');
 return {policyPacket:policy,capturePacket:capture,
  ownerPublicKeyPem:pub('owner'),reviewerPublicKeyPem:pub('reviewer'),
  independentlyPinnedOwnerFingerprint:fp('owner'),
  independentlyPinnedReviewerFingerprint:fp('reviewer'),
  independentlyPinnedCaSpkiSha256:caPin,
  leafCertificatePem:leafPem,caCertificatePem:caPem,
  expectedEndpointOrigin:policy.payload.endpointOrigin,
  expectedRequestPath:policy.payload.requestPath,now:t};
}
test('QL512 two distinct signatures and CA/leaf pins only verify offline chain in FIELD_HOLD',()=>{
 const a=ql512ReviewOfflineProviderTls(fixture());
 assert.equal(a.state,'QL512_OFFLINE_PINNED_TLS_CERTIFICATE_REVIEW_FIELD_HOLD',
  JSON.stringify(a));
 assert.equal(a.ownerPolicySignatureVerified,true);
 assert.equal(a.reviewerCaptureSignatureVerified,true);
 assert.equal(a.suppliedChainSignatureValid,true);
 assert.equal(a.caAndPeerSpkiPinsMatched,true);
 assert.equal(a.hostnameCertificateMatched,true);
 assert.equal(a.independentlyPinnedCaVerified,false);
 assert.equal(a.originalProviderTlsObserved,false);
 assert.equal(a.liveTlsHandshakeVerified,false);
 assert.equal(a.providerConnected,false);
 assert.equal(a.providerDelivered,false);
 assert.equal(a.receiverStarted,false);
 assert.equal(a.customerMessageSent,false);
 assert.equal(a.sendAuthorized,false);
 assert.equal(a.fieldCertified,false);
 assert.equal(a.networkContacted,false);
 assert.match(a.policyDigest,/^[a-f0-9]{64}$/);
 assert.equal(JSON.stringify(a).includes(origin),false);
 assert.equal(JSON.stringify(a).includes('BEGIN CERTIFICATE'),false);
});
test('QL512 rejects unsafe endpoint origins or request path injections',()=>{
 const urls=[
  'http://api.provider.example.net','https://localhost',
  'https://127.0.0.1','https://[::1]',
  'https://api.provider.example.net:8443',
  'https://user:secret@api.provider.example.net',
  'https://api.provider.example.net/path',
  'https://api.provider.example.net?token=SECRET',
  'https://api.provider.example.net#fragment',
  'https://api.provider.example.net.evil.local',
  'https://api.provider.example.net.',
  'https://xn--bcher-kva.example.net',
  'https://API.PROVIDER.EXAMPLE.NET',
  'https://api.provider.example.net\\@evil.example.net'
 ];
 for(const endpointOrigin of urls){
  const a=ql512ReviewOfflineProviderTls(
   fixture(now,{endpointOrigin}));
  assert.equal(a.state,'HOLD',endpointOrigin);
  assert.equal(a.customerMessageSent,false);
 }
 for(const requestPath of ['/','/foo/../send','/foo/%2e%2e','/foo?send=1',
  '//redirect','/foo/#bar','/foo\\bar']){
  const a=ql512ReviewOfflineProviderTls(fixture(now,{requestPath}));
  assert.equal(a.state,'HOLD',requestPath);
 }
});
test('QL512 fails closed on forged, reused or independently unpinned signing keys',()=>{
 const a=fixture();
 const mutations=[
  {policyPacket:signed(a.policyPacket.payload,'forger')},
  {capturePacket:signed(a.capturePacket.payload,'forger')},
  {ownerPublicKeyPem:pub('reviewer')},
  {reviewerPublicKeyPem:pub('owner')},
  {independentlyPinnedOwnerFingerprint:fp('forger')},
  {independentlyPinnedReviewerFingerprint:fp('forger')},
  {independentlyPinnedCaSpkiSha256:'f'.repeat(64)},
  {expectedEndpointOrigin:'https://not-approved.example.net'},
  {expectedRequestPath:'/internal/unapproved/send'},
  {policyPacket:{...a.policyPacket,secret:'DO_NOT_ECHO'}},
  {capturePacket:{...a.capturePacket,secret:'DO_NOT_ECHO'}}
 ];
 for(const change of mutations){
  const v=ql512ReviewOfflineProviderTls({...a,...change});
  assert.equal(v.state,'HOLD',Object.keys(change).join(','));
  assert.equal(v.receiverStarted,false);
  assert.equal(v.customerMessageSent,false);
  assert.equal(JSON.stringify(v).includes('DO_NOT_ECHO'),false);
 }
});
test('QL512 rejects owner authorization, replay versions, forged cert digests and stale witnesses',()=>{
 const policyMutations=[
  {receiverEnableApproved:true},{customerSendApproved:true},
  {customerDataIncluded:true},{authorityTransfer:true},
  {purpose:'SEND_TO_CUSTOMER'},{transportMode:'ALLOW_REDIRECTS'},
  {approvedCaSpkiSha256:'e'.repeat(64)},
  {approvedLeafSpkiSha256:'e'.repeat(64)},
  {issuedAtMs:now-10*86400000},{expiresAtMs:now-1},
  {expiresAtMs:now+31*86400000}
 ];
 for(const update of policyMutations){
  const res=ql512ReviewOfflineProviderTls(fixture(now,update));
  assert.equal(res.state,'HOLD',Object.keys(update).join(','));
  assert.equal(res.activationAuthorized,false);
 }
 const captureMutations=[
  {leafCertificateDerSha256:'f'.repeat(64)},
  {caCertificateDerSha256:'f'.repeat(64)},
  {policyPacketSha256:'f'.repeat(64)},
  {captureMethod:'PROVIDER_DELIVERED'},
  {observedAtMs:now-900000},
  {issuedAtMs:now-900000},
  {expiresAtMs:now-1},
  {expiresAtMs:now+900000},
  {authorityTransfer:true},
  {customerDataIncluded:true},
  {reviewerId:'original_owner_ql512'}
 ];
 for(const update of captureMutations){
  const res=ql512ReviewOfflineProviderTls(fixture(now,{},update));
  assert.equal(res.state,'HOLD',Object.keys(update).join(','));
  assert.equal(res.fieldCertified,false);
 }
});
test('QL512 certificate validity, early expiration, future time, hostile leaf PEM are HOLD',()=>{
 for(const date of ['2024-12-31T00:00:00Z',
   '2034-12-25T00:00:00Z','2035-01-02T00:00:00Z']){
  const t=Date.parse(date);
  const result=ql512ReviewOfflineProviderTls(fixture(t));
  assert.equal(result.state,'HOLD',date);
  assert.equal(result.providerConnected,false);
 }
 for(const change of [
  {leafCertificatePem:'-----BEGIN PRIVATE KEY-----SECRET'},
  {caCertificatePem:'INVALID PEM'},
  {leafCertificatePem:caPem,caCertificatePem:leafPem},
  {leafCertificatePem:'x'.repeat(16001)}
 ]){
  const result=ql512ReviewOfflineProviderTls({...fixture(),...change});
  assert.equal(result.state,'HOLD',Object.keys(change).join(','));
  assert.equal(result.privateKeysRead,false);
 }
});
test('QL512 requires certificate hostname match, not merely a correct signature',()=>{
 const other='https://api.other-provider.example.net';
 const a=fixture(now,{endpointOrigin:other});
 const r=ql512ReviewOfflineProviderTls(a);
 assert.equal(r.state,'HOLD');
 assert.equal(r.providerConnected,false);
});
test('QL512 original host CLI rejects network/send/activation and non-original audits',()=>{
 const cli=fileURLToPath(new URL('./ql512-original-host-offline-tls-cli.mjs',import.meta.url));
 const run=args=>{
  const p=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  assert.ok(p.stdout.startsWith('{'),p.stderr);
  return {exit:p.status,value:JSON.parse(p.stdout)};
 };
 const s=run(['--status']);
 assert.equal(s.exit,0);assert.equal(s.value.state,'OFFLINE_AUDIT_READY_FIELD_HOLD');
 assert.equal(s.value.networkContacted,false);
 for(const args of [['--start'],['--send'],['--connect'],['--probe'],
  ['--handshake'],['--activate'],['--receiver-enable'],['--install'],
  ['--audit','--send'],['--status','--send']]){
  const v=run(args);
  assert.equal(v.exit,2,args.join(' '));
  assert.equal(v.value.state,'HOLD');
  assert.equal(v.value.customerMessageSent,false);
  assert.equal(v.value.serviceChanged,false);
  assert.equal(v.value.networkContacted,false);
 }
 if(process.platform!=='win32'||process.env.COMPUTERNAME!=='DESKTOP-AE894KC'){
  const v=run(['--audit']);
  assert.equal(v.exit,2);assert.equal(v.value.state,'HOLD');
 }
});
