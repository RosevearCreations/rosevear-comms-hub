/**
 * QL-509: single-shot original Ree Windows service and Git identity inventory.
 * Read-only: sc.exe queryex/qc and git rev-parse/status/remote only.
 * No service control, shell, key, network, provider or QL-340C activation.
 */
import {hostname,userInfo} from 'node:os';
import {spawnSync} from 'node:child_process';
import {ql509ObserveInventory} from './ql509-service-identity-baseline.mjs';

const WORKTREE='C:\\rc470';
const safeRun=(exe,args,options={})=>{
 try{
  const x=spawnSync(exe,args,{
   encoding:'utf8',timeout:4500,windowsHide:true,
   maxBuffer:24000,shell:false,...options});
  return {ok:x.status===0&&!x.error,
   text:typeof x.stdout==='string'?x.stdout:''};
 }catch{return {ok:false,text:''}}
};
const original=()=>{
 try{
  return process.platform==='win32'&&hostname()==='DESKTOP-AE894KC'&&
   userInfo().username.toLowerCase()==='ree'&&
   (process.env.COMPUTERNAME??'').toUpperCase()==='DESKTOP-AE894KC';
 }catch{return false}
};
const invariant={
 build:'QL-509',receiverStarted:false,customerMessageSent:false,
 serviceStarted:false,serviceChanged:false,networkListening:false,
 privateKeysRead:false,fieldCertified:false,originalHardwareAttested:false,
 providerDeliveryObserved:false
};
const action=process.argv[2]??'--status';
let output;
if(action==='--status'&&process.argv.length<=3){
 output={...invariant,state:'CODE_READY_ORIGINAL_IDENTITY_UNVERIFIED',
  instruction:'Read-only --inspect requires original Ree Windows host; production code GREEN is separate.'};
}else if(action==='--inspect'&&process.argv.length===3&&original()){
 const service= safeRun('sc.exe',['queryex','Rosevear-CommsHub']);
 const config= safeRun('sc.exe',['qc','Rosevear-CommsHub']);
 const git=(args)=>safeRun('git',['-C',WORKTREE,...args]);
 const sha=git(['rev-parse','--verify','HEAD']);
 const branch=git(['branch','--show-current']);
 const state=git(['status','--porcelain']);
 const origin=git(['remote','get-url','origin']);
 const fullRepo=sha.ok&&branch.ok&&state.ok&&origin.ok;
 const report=ql509ObserveInventory({
  queryText:service.text,configText:config.text,
  serviceQuerySucceeded:service.ok,serviceConfigSucceeded:config.ok,
  sourceSha:sha.text.trim(),sourceBranch:branch.text.trim(),
  sourceStatus:state.text,sourceOrigin:origin.text.trim(),
  repositoryChecksSucceeded:fullRepo
 });
 output={...invariant,...report,originalHostNameMatched:true,
  observedAtMs:Date.now(),inspectionSource:'ORIGINAL_WINDOWS_CANDIDATE_READ_ONLY',
  note:'No independent physical/device proof; untrusted local service metadata and Git SHA are observations only.'};
}else{
 output={...invariant,state:'HOLD',
  reason:action==='--inspect'?'QL509_ORIGINAL_REE_WINDOWS_REQUIRED':
   'QL509_ONLY_OFFLINE_STATUS_AND_READ_ONLY_INSPECT_ALLOWED'};
}
process.stdout.write(JSON.stringify(output)+'\n');
if(output.state==='HOLD')process.exitCode=2;
