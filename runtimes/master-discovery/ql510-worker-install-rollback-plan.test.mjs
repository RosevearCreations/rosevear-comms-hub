import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ql510PlanWorkerLifecycle,QL510_PLAN_SCHEMA}
 from './ql510-worker-install-rollback-plan.mjs';
const SHA='a'.repeat(40);
const inventory={
 build:'QL-509',state:'LOCAL_INVENTORY_ONLY_FIELD_HOLD',
 serviceCandidate:'Rosevear-CommsHub',
 originalHostNameMatched:true,fieldCertified:false,
 serviceStarted:false,serviceChanged:false,receiverStarted:false,
 customerMessageSent:false,
 serviceQueryState:'RUNNING',serviceProcessId:4120,
 serviceStartupPolicy:'DEMAND_START',serviceImagePresent:true,
 serviceQuerySucceeded:true,serviceConfigSucceeded:true,
 localSourceCommit:SHA,repositoryOriginRecognized:true,
 mainBranchObserved:true,localRepositoryClean:true
};
test('QL510 existing worker gets reversible plan but no takeover or authorization',()=>{
 const p=ql510PlanWorkerLifecycle({
  inventory,expectedProductionSha:SHA,checkpointBackedUp:true});
 assert.equal(p.schema,QL510_PLAN_SCHEMA);
 assert.equal(p.state,'FIELD_HOLD_DRY_RUN_ONLY');
 assert.equal(p.classification,'PRESERVE_EXISTING_SERVICE_NO_REINSTALL');
 assert.equal(p.checkpoint.serviceState,'RUNNING');
 assert.equal(p.checkpoint.existingStartupPolicy,'DEMAND_START');
 assert.equal(p.checkpoint.localGitSha,SHA);
 assert.equal(p.checkpoint.exactProductionCommitMatched,true);
 assert.equal(p.checkpoint.offlineBackupVerificationClaimProvided,true);
 assert.equal(p.fieldCertified,false);
 assert.equal(p.installExecuted,false);
 assert.equal(p.rollbackExecuted,false);
 assert.equal(p.autoStartAuthorized,false);
 assert.equal(p.sendAuthorized,false);
 assert.equal(p.customerMessageSent,false);
 assert.equal(p.receiverStarted,false);
 assert.deepEqual(p.phases.map(z=>z.id),[
  'CAPTURE','PRESERVE','APPROVE','STAGE','OBSERVE','ROLLBACK_REVIEW','CLOSE'
 ]);
 assert.ok(p.blockers.includes('EXISTING_SERVICE_MUST_BE_PRESERVED_NOT_REPLACED'));
 assert.match(p.planSha256,/^[0-9a-f]{64}$/);
});
test('QL510 remains HOLD even for claimed clean source, backup and running service',()=>{
 const p=ql510PlanWorkerLifecycle({
  inventory,expectedProductionSha:SHA,checkpointBackedUp:true});
 assert.ok(p.blockers.includes('ORIGINAL_DEVICE_AND_SERVICE_IDENTITY_NOT_PHYSICALLY_ATTESTED'));
 assert.ok(p.blockers.includes('INDEPENDENT_OWNER_AND_REVIEWER_APPROVAL_MISSING'));
 assert.ok(p.blockers.includes('NO_LIVE_PROVIDER_OR_RECEIVER_AUTHORITY'));
});
test('QL510 rejects stale, forged, incomplete and cross-service source inventories',()=>{
 const changes=[
  {inventory:null},
  {inventory:{...inventory,serviceCandidate:'Other-Worker'}},
  {inventory:{...inventory,originalHostNameMatched:false}},
  {inventory:{...inventory,fieldCertified:true}},
  {inventory:{...inventory,receiverStarted:true}},
  {inventory:{...inventory,serviceChanged:true}},
  {inventory:{...inventory,customerMessageSent:true}},
  {inventory:{...inventory,repositoryOriginRecognized:false}},
  {inventory:{...inventory,localRepositoryClean:false}},
  {inventory:{...inventory,mainBranchObserved:false}},
  {inventory:{...inventory,localSourceCommit:'bad'}},
  {expectedProductionSha:'f'.repeat(40)},
  {expectedProductionSha:null}
 ];
 for(const change of changes){
  const p=ql510PlanWorkerLifecycle({
   inventory,expectedProductionSha:SHA,checkpointBackedUp:true,...change});
  assert.equal(p.state,'FIELD_HOLD_DRY_RUN_ONLY',Object.keys(change).join(','));
  assert.equal(p.installExecuted,false);
  assert.equal(p.autoStartAuthorized,false);
  assert.equal(p.rollbackExecuted,false);
  assert.equal(p.receiverStarted,false);
  if(Object.keys(change)[0]!=='inventory'||change.inventory===null||
   change.inventory.repositoryOriginRecognized===false||
   change.inventory.localSourceCommit==='bad'||
   change.inventory.localRepositoryClean===false||
   change.inventory.mainBranchObserved===false){
   assert.equal(p.checkpoint.exactProductionCommitMatched,false);
  }
 }
});
test('QL510 unknown service, denied config and auto-start preserve original state',()=>{
 const states=[
  {...inventory,serviceQueryState:'UNKNOWN',serviceProcessId:null,
   serviceQuerySucceeded:false},
  {...inventory,serviceConfigSucceeded:false,serviceStartupPolicy:'UNKNOWN'},
  {...inventory,serviceQueryState:'STOPPED',serviceProcessId:null},
  {...inventory,serviceStartupPolicy:'AUTO_START'},
  {...inventory,serviceImagePresent:false}
 ];
 for(const snapshot of states){
  const p=ql510PlanWorkerLifecycle({inventory:snapshot,
   expectedProductionSha:SHA});
  assert.equal(p.state,'FIELD_HOLD_DRY_RUN_ONLY');
  assert.equal(p.installExecuted,false);
  assert.equal(p.serviceChanged,false);
  assert.equal(p.receiverStarted,false);
  assert.ok(p.blockers.includes('ORIGINAL_BACKUP_NOT_INDEPENDENTLY_VERIFIED'));
  if(snapshot.serviceStartupPolicy==='AUTO_START')
   assert.ok(p.blockers.includes('EXISTING_STARTUP_POLICY_REQUIRES_INDEPENDENT_REVIEW'));
 }
});
test('QL510 output never includes executable paths, service account or customer identifiers',()=>{
 const dirty={...inventory,
  originalServiceCommand:'C:\\Private Files\\password=SECRET.exe',
  serviceAccountPassword:'SECRET',
  customerPhone:'555-555-0123'};
 const p=ql510PlanWorkerLifecycle({inventory:dirty,expectedProductionSha:SHA});
 const s=JSON.stringify(p);
 for(const token of ['password=SECRET','555-555','serviceAccountPassword',
  'originalServiceCommand'])assert.equal(s.includes(token),false);
});
test('QL510 status is safe, all installation/rollback/start/send flags refused',()=>{
 const file=fileURLToPath(new URL('./ql510-original-host-plan-cli.mjs',import.meta.url));
 const run=cmd=>{
  const p=spawnSync(process.execPath,[file,...cmd],{encoding:'utf8'});
  assert.ok(p.stdout.startsWith('{'),p.stderr);
  return {exit:p.status,value:JSON.parse(p.stdout)};
 };
 const status=run(['--status']);
 assert.equal(status.exit,0);
 assert.equal(status.value.state,'CODE_PLAN_ONLY_FIELD_HOLD');
 assert.equal(status.value.receiverStarted,false);
 assert.equal(status.value.serviceChanged,false);
 const illegal=[
  ['--install'],['--activate'],['--rollback'],['--start'],['--stop'],
  ['--send'],['--receiver-enable'],['--reboot'],['--status','--install'],
  ['--plan'],['--plan','invalid-sha']
 ];
 for(const c of illegal){
  const x=run(c);
  assert.equal(x.exit,2,c.join(' '));
  assert.equal(x.value.state,'HOLD');
  assert.equal(x.value.installExecuted,false);
  assert.equal(x.value.rollbackExecuted,false);
  assert.equal(x.value.receiverStarted,false);
 }
 if(process.platform!=='win32'||process.env.COMPUTERNAME!=='DESKTOP-AE894KC'){
  const x=run(['--plan',SHA]);
  assert.equal(x.exit,2);
  assert.equal(x.value.state,'HOLD');
 }
});
