import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ql509ParseServiceConfig,ql509ObserveInventory}
 from './ql509-service-identity-baseline.mjs';

const query=[
 'SERVICE_NAME: Rosevear-CommsHub',
 '        TYPE               : 10  WIN32_OWN_PROCESS',
 '        STATE              : 4  RUNNING',
 '        PID                : 4120'
].join('\r\n')+'\r\n';
const config=[
 'SERVICE_NAME: Rosevear-CommsHub',
 '        TYPE               : 10  WIN32_OWN_PROCESS',
 '        START_TYPE         : 3   DEMAND_START',
 '        ERROR_CONTROL      : 1   NORMAL',
 '        BINARY_PATH_NAME   : C:\\Users\\Ree\\Private Service\\comms.exe',
 '        SERVICE_START_NAME : NT AUTHORITY\\LocalService'
].join('\r\n')+'\r\n';
const sample={
 queryText:query,configText:config,
 serviceQuerySucceeded:true,serviceConfigSucceeded:true,
 sourceSha:'a'.repeat(40),sourceBranch:'main',
 sourceStatus:'',sourceOrigin:'https://github.com/RosevearCreations/rosevear-comms-hub.git',
 repositoryChecksSucceeded:true
};
test('QL509 read-only baseline exposes only restricted service metadata and Git SHA',()=>{
 const x=ql509ObserveInventory(sample);
 assert.equal(x.state,'LOCAL_INVENTORY_ONLY_FIELD_HOLD');
 assert.equal(x.serviceQueryState,'RUNNING');
 assert.equal(x.serviceProcessId,4120);
 assert.equal(x.serviceStartupPolicy,'DEMAND_START');
 assert.equal(x.serviceImagePresent,true);
 assert.equal(x.localSourceCommit,'a'.repeat(40));
 assert.equal(x.mainBranchObserved,true);
 assert.equal(x.repositoryOriginRecognized,true);
 assert.equal(x.localRepositoryClean,true);
 assert.equal(x.exactRemoteMainCommitConfirmed,false);
 assert.equal(x.originalDevicePhysicallyAttested,false);
 assert.equal(x.serviceIdentityAttested,false);
 assert.equal(x.unattendedStartAuthorized,false);
 assert.equal(x.customerMessageSent,false);
 assert.equal(x.receiverStarted,false);
 assert.equal(JSON.stringify(x).includes('Private Service'),false);
 assert.equal(JSON.stringify(x).includes('LocalService'),false);
});
test('QL509 parser validates config name and startup policy without exposing path or account',()=>{
 const x=ql509ParseServiceConfig(config);
 assert.deepEqual(x,{
  startupPolicy:'DEMAND_START',imagePresent:true,serviceNameMatches:true
 });
 for(const c of [
  config.replace('Rosevear-CommsHub','Other-Service'),
  config.replace('3   DEMAND_START','2   AUTO_START_WRONG'),
  'The specified service does not exist',
  '',
  123
 ]){
  const v=ql509ParseServiceConfig(c);
  assert.equal(v.startupPolicy,'UNKNOWN');
 }
 const automatic=ql509ParseServiceConfig(config.replace('3   DEMAND_START','2   AUTO_START'));
 assert.equal(automatic.startupPolicy,'AUTO_START');
 const disabled=ql509ParseServiceConfig(config.replace('3   DEMAND_START','4   DISABLED'));
 assert.equal(disabled.startupPolicy,'DISABLED');
});
test('QL509 service missing, no PID, unknown startup, unexpected origin and dirty repo fail closed',()=>{
 const cases=[
  {serviceQuerySucceeded:false},
  {queryText:query.replace('STATE              : 4  RUNNING','STATE              : 4  RUNNING').replace('PID                : 4120','PID                : 0')},
  {serviceConfigSucceeded:false},
  {configText:config.replace('3   DEMAND_START','6   UNSAFE')},
  {sourceOrigin:'https://malicious.example/other-project.git'},
  {sourceBranch:'dev'},
  {sourceStatus:' M private-file.txt\n'},
  {repositoryChecksSucceeded:false},
  {sourceSha:'not-a-commit'},
  {queryText:'[SC] OpenService FAILED 1060'}
 ];
 for(const change of cases){
  const x=ql509ObserveInventory({...sample,...change});
  assert.equal(x.fieldCertified,false,Object.keys(change).join(','));
  assert.equal(x.receiverStarted,false);
  assert.equal(x.customerMessageSent,false);
  assert.equal(x.exactRemoteMainCommitConfirmed,false);
  assert.ok(x.fieldBlockers.length>0);
 }
 const missing=ql509ObserveInventory({
  serviceQuerySucceeded:false,serviceConfigSucceeded:false,
  repositoryChecksSucceeded:false
 });
 assert.equal(missing.serviceQueryState,'UNKNOWN');
 assert.equal(missing.serviceStartupPolicy,'UNKNOWN');
 assert.equal(missing.localSourceCommit,null);
 assert.equal(missing.repositoryOriginRecognized,false);
 assert.equal(missing.fieldCertified,false);
});
test('QL509 repo origin URL credentials are not printed even when untrusted',()=>{
 const x=ql509ObserveInventory({...sample,
  sourceOrigin:'https://user:SECRET@git.example.com/other.git'});
 assert.equal(x.repositoryOriginRecognized,false);
 assert.equal(JSON.stringify(x).includes('SECRET'),false);
});
test('QL509 CLI refuses inspection on CI and never accepts activation flags',()=>{
 const cli=fileURLToPath(new URL('./ql509-original-host-cli.mjs',import.meta.url));
 const run=args=>{
  const x=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  assert.ok(x.stdout.startsWith('{'),x.stderr);
  return {status:x.status,response:JSON.parse(x.stdout)};
 };
 const status=run(['--status']);
 assert.equal(status.status,0);
 assert.equal(status.response.receiverStarted,false);
 assert.equal(status.response.customerMessageSent,false);
 assert.equal(status.response.networkListening,false);
 assert.equal(status.response.privateKeysRead,false);
 for(const action of ['--start','--activate','--send','--pilot','--service-enable','--restart','--status','--inspect']){
  const args=action==='--status'?['--status','--start']:[action];
  const x=run(args);
  assert.equal(x.response.serviceChanged,false);
  assert.equal(x.response.serviceStarted,false);
  assert.equal(x.response.fieldCertified,false);
  if(action!=='--inspect'||process.platform!=='win32'||
   process.env.COMPUTERNAME!=='DESKTOP-AE894KC'){
   assert.equal(x.status,2,args.join(' '));
   assert.equal(x.response.state,'HOLD');
  }
 }
});

import {ql533ReviewReleaseJourney} from './ql533-release-journey-review.mjs';
test('QL533 exact release and role-scoped journey correlation never certifies operational delivery',()=>{
 const now=2000000,scope={sourceApp:'icamp',tenantDigest:'a'.repeat(64),journeyId:'site12_arrival',role:'guest'};
 const release={mainSha:'b'.repeat(40),ciSha:'b'.repeat(40),ciConclusion:'success',deployedSha:'b'.repeat(40),providerStatus:'READY',providerEvidenceId:'provider_123',providerObservedAtMs:now-1000};
 const observation={...scope,sourceSha:release.mainSha,deviceKind:'EMULATED_DEVICE',evidenceId:'journey_123',observedAtMs:now-500,outcome:'PASS',fixture:false};
 const args={release,observation,expectedScope:scope,now};
 const r=ql533ReviewReleaseJourney(args);
 assert.equal(r.state,'CORRELATED_READBACK_REVIEW_ONLY');assert.equal(r.fieldCertified,false);
 for(const input of [{release:{...release,deployedSha:'c'.repeat(40)}},{release:{...release,ciConclusion:'failure'}},{observation:{...observation,tenantDigest:'f'.repeat(64)}},{observation:{...observation,fixture:true}},{observation:{...observation,outcome:'FAIL'}},{now:now+301000}]){
  assert.equal(ql533ReviewReleaseJourney({...args,...input}).state,'HOLD');
 }
});
test('QL533 branch census is read-only and protects PR, deployment and unknown tips',()=>{
 const script=fileURLToPath(new URL('../../.github/scripts/ql477_safe_branch_cleanup.py',import.meta.url));
 const code=`import runpy,sys
m=runpy.run_path(sys.argv[1])
def branch(n,s):return {"name":n,"commit":{"sha":s},"protected":False}
def pr(n,s):return {"head":{"ref":n,"sha":s,"repo":{"full_name":m["REPO"]}},"base":{"ref":"main","sha":"mainsha"},"merged_at":"2026-12-03"}
b=[branch("main","mainsha"),branch("dev","devsha"),branch("active","a"),branch("deployed","d"),branch("merged","m"),branch("unknown","u")]
r=m["classify"](b,[pr("active","a")],[{"ref":"deployed","sha":"d"}],[pr("merged","m")])
x={i["name"]:i["state"] for i in r}
assert x=={"main":"PRESERVE_PROTECTED","dev":"PRESERVE_PROTECTED","active":"PRESERVE_OPEN_PR","deployed":"PRESERVE_GITHUB_DEPLOYMENT","merged":"MERGED_PR_TIP_PROVIDER_REVIEW_REQUIRED","unknown":"PRESERVE_UNPROVEN"}
`;
 const p=spawnSync(process.platform==='win32'?'python':'python3',['-c',code,script],{encoding:'utf8'});
 assert.equal(p.status,0,p.stderr||p.error?.message);
});
