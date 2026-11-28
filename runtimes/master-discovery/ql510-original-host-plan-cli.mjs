/**
 * QL-510: original-Windows, read-only worker installation/rollback PLAN.
 * Executes QL509 offline observation through Node, never any service
 * install/start/stop/reconfigure/reboot or receiver/send operation.
 */
import {hostname,userInfo} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ql510PlanWorkerLifecycle} from './ql510-worker-install-rollback-plan.mjs';

const original=()=>{
 try{return process.platform==='win32'&&
  hostname()==='DESKTOP-AE894KC'&&
  (process.env.COMPUTERNAME??'').toUpperCase()==='DESKTOP-AE894KC'&&
  userInfo().username.toLowerCase()==='ree';
 }catch{return false}
};
const safety={
 build:'QL-510',installExecuted:false,rollbackExecuted:false,
 serviceStarted:false,serviceStopped:false,serviceChanged:false,
 autoStartAuthorized:false,receiverStarted:false,customerMessageSent:false,
 networkContacted:false,privateKeysRead:false,
 fieldCertified:false,physicalHostAttested:false
};
const action=process.argv[2]??'--status';
let output;
if(action==='--status'&&process.argv.length===3){
 output={...safety,state:'CODE_PLAN_ONLY_FIELD_HOLD',
  ownerNote:'All actual original-host, owner and independent custody checks are separate.'};
}else if(action==='--plan'&&process.argv.length===4&&
 /^[a-f0-9]{40}$/.test(process.argv[3]??'')&&original()){
 try{
  const path=fileURLToPath(new URL('./ql509-original-host-cli.mjs',import.meta.url));
  const run=spawnSync(process.execPath,[path,'--inspect'],{
   encoding:'utf8',timeout:10000,maxBuffer:32000,shell:false,windowsHide:true
  });
  if(run.status!==0||run.error||typeof run.stdout!=='string'||
   run.stdout.length>32000)throw Error('QL509_READ_ONLY_INSPECT_UNAVAILABLE');
  const inventory=JSON.parse(run.stdout);
  output={...safety,...ql510PlanWorkerLifecycle({
   inventory,expectedProductionSha:process.argv[3],
   checkpointBackedUp:false
  }),observationSource:'ORIGINAL_REE_WINDOWS_QL509_READ_ONLY',
   independentlyPhysicallyWitnessed:false};
 }catch{
  output={...safety,state:'HOLD',reason:'QL510_QL509_SNAPSHOT_UNAVAILABLE',
   noInstallationProposed:true};
 }
}else{
 output={...safety,state:'HOLD',reason:action==='--plan'?
  'QL510_ORIGINAL_REE_HOST_AND_EXACT_SHA_REQUIRED':
  'QL510_NO_INSTALL_RESTORE_START_SEND_OR_RECEIVER_OPERATIONS'};
}
process.stdout.write(JSON.stringify(output)+'\n');
if(output.state==='HOLD')process.exitCode=2;
