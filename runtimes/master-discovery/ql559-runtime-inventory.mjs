/** QL559: single-shot local read-only observation of the existing Comms worker.
 * No service changes, network requests, private key reads, or live identity claims.
 * Local observations are not independent attestations or provider acceptance.
 */
import {hostname,userInfo} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const SHA=/^[a-f0-9]{40}$/;
const original=()=>{try{return process.platform==='win32'&&hostname().toUpperCase()==='DESKTOP-AE894KC'&&(process.env.COMPUTERNAME??'').toUpperCase()==='DESKTOP-AE894KC'&&userInfo().username.toLowerCase()==='ree'}catch{return false}};
const flags={fieldCertified:false,privateDeploymentVerified:false,sourceToRunningImageVerified:false,receiverOffIndependentlyVerified:false,providerDeliveryObserved:false,serviceChanged:false,customerMessageSent:false,networkRequests:0,privateKeysRead:false};
const unknown=()=>({...flags,state:'ORIGINAL_RUNTIME_NOT_OBSERVED',serviceState:'UNKNOWN',receiverListenerCount:null,localSourceCommit:null,localSourceMatchesExpected:null});
const run=(exe,args)=>{try{const r=spawnSync(exe,args,{encoding:'utf8',timeout:15000,maxBuffer:64000,windowsHide:true,shell:false});return r.status===0&&!r.error?JSON.parse(r.stdout):null}catch{return null}};
const bool=x=>typeof x==='boolean'?x:null;
const positive=x=>Number.isSafeInteger(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const validSha=x=>typeof x==='string'&&SHA.test(x);
export function ql559SummarizeLocalInventory({expectedMain,baseline,windows,observedAtMs}={}){
 if(!validSha(expectedMain)||!positive(observedAtMs)||!baseline||baseline.originalHostNameMatched!==true||baseline.inspectionSource!=='ORIGINAL_WINDOWS_CANDIDATE_READ_ONLY'||!windows||windows.schema!=='rosevear.comms.ql559.local-service.v1')return unknown();
 const state=['Running','Stopped','Start Pending','Stop Pending','Paused','Pause Pending','Continue Pending','NOT_INSTALLED','UNKNOWN'].includes(windows.serviceState)?windows.serviceState:'UNKNOWN';
 const servicePid=state==='Running'&&positive(windows.servicePid)?windows.servicePid:null;
 const source=validSha(baseline.localSourceCommit)?baseline.localSourceCommit:null;
 const repo=baseline.repositoryOriginRecognized===true&&baseline.mainBranchObserved===true&&baseline.localRepositoryClean===true;
 const receiver=count(windows.receiverListenerCount);
 const processMatch=servicePid===null?null:windows.processExists===true&&baseline.serviceProcessId===servicePid&&baseline.serviceQueryState==='RUNNING';
 const blockers=['INDEPENDENT_ORIGINAL_HOST_AND_PROCESS_IDENTITY_REQUIRED','PRIVATE_DEPLOYMENT_IDENTITY_UNVERIFIED','PROVIDER_DELIVERY_NOT_OBSERVED'];
 if(state==='UNKNOWN'||state==='NOT_INSTALLED')blockers.push('SERVICE_STATE_NOT_ESTABLISHED_RUNNING');
 if(!repo||source!==expectedMain)blockers.push('LOCAL_MAIN_SOURCE_NOT_EXACT_CLEAN_EXPECTED');
 if(state==='Running'&&processMatch!==true)blockers.push('RUNNING_SERVICE_PROCESS_NOT_CORROBORATED');
 if(receiver===null||receiver>0)blockers.push('RECEIVER_LISTENER_UNKNOWN_OR_PRESENT');
 return {...flags,state:'LOCAL_OBSERVATION_ONLY',observedAtMs,expectedMain,localSourceCommit:source,localSourceMatchesExpected:source===null?null:repo&&source===expectedMain,repositoryOriginRecognized:bool(baseline.repositoryOriginRecognized),mainBranchObserved:bool(baseline.mainBranchObserved),localRepositoryClean:bool(baseline.localRepositoryClean),serviceState:state,serviceStartMode:['Auto','Manual','Disabled','Boot','System'].includes(windows.serviceStartMode)?windows.serviceStartMode:null,servicePid,serviceAccountMatchesPlan:bool(windows.serviceAccountMatchesPlan),runningProcessCorroborated:processMatch,receiverListenerCount:receiver,legacyStartupTaskState:['Disabled','Ready','Running','Queued','NOT_FOUND','UNKNOWN'].includes(windows.legacyStartupTaskState)?windows.legacyStartupTaskState:'UNKNOWN',blockers};
}
// Fixed local queries only. Do not read or emit command lines, binary paths,
// usernames, process arguments, private keys, IP addresses or customer records.
const script=String.raw`
$ErrorActionPreference='Stop'
$state='UNKNOWN';$pidValue=$null;$mode=$null;$account=$null;$processExists=$null;$listeners=$null;$taskState='UNKNOWN'
try {
 $services=@(Get-CimInstance Win32_Service -Filter "Name='Rosevear-CommsHub'" -ErrorAction Stop)
 if($services.Count -eq 0){$state='NOT_INSTALLED'}
 elseif($services.Count -eq 1){
 $svc=$services[0];$state=[string]$svc.State;$mode=[string]$svc.StartMode
 $account=($svc.StartName -ceq 'NT SERVICE\Rosevear-CommsHub')
 if($state -eq 'Running' -and $svc.ProcessId -gt 0){
 $pidValue=[int]$svc.ProcessId
 try{$processExists=($null -ne (Get-Process -Id $pidValue -ErrorAction Stop))}catch{$processExists=$null}
 }
 }
}catch{}
try{
 $connections=@(Get-NetTCPConnection -State Listen -ErrorAction Stop)
 $listeners=@($connections | Where-Object {$_.LocalPort -eq 8788}).Count
}catch{}
try{
 $tasks=@(Get-ScheduledTask -ErrorAction Stop | Where-Object {$_.TaskName -ceq 'Rosevear AI Server Startup'})
 if($tasks.Count -eq 0){$taskState='NOT_FOUND'}elseif($tasks.Count -eq 1){$taskState=[string]$tasks[0].State}
}catch{}
[ordered]@{schema='rosevear.comms.ql559.local-service.v1';serviceState=$state;servicePid=$pidValue;serviceStartMode=$mode;serviceAccountMatchesPlan=$account;processExists=$processExists;receiverListenerCount=$listeners;legacyStartupTaskState=$taskState}|ConvertTo-Json -Compress
`;
export function ql559CollectLocalInventory(expectedMain){
 if(!original()||!validSha(expectedMain))return unknown();
 const baseline=run(process.execPath,[fileURLToPath(new URL('./ql509-original-host-cli.mjs',import.meta.url)),'--inspect']);
 const windows=run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script]);
 return ql559SummarizeLocalInventory({expectedMain,baseline,windows,observedAtMs:Date.now()});
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const args=process.argv.slice(2);
 let output;
 if(args.length===0||(args.length===1&&args[0]==='--status'))output=unknown();
 else if(args.length===2&&args[0]==='--inspect'&&validSha(args[1]))output=ql559CollectLocalInventory(args[1]);
 else{output={...unknown(),reason:'ONLY_STATUS_AND_READ_ONLY_INSPECT_ALLOWED'};process.exitCode=2}
 if(args[0]==='--inspect'&&output.state!=='LOCAL_OBSERVATION_ONLY')process.exitCode=2;
 process.stdout.write(JSON.stringify(output)+'\n');
}
