/**
 * QL-508 offline service-presence inspection only on original Ree host.
 * sc.exe queryex reads a candidate service; never installs, starts,
 * changes service, probes network or exposes private account keys.
 */
import {hostname,userInfo} from 'node:os';
import {spawnSync} from 'node:child_process';
import {ql508ParseServiceQuery} from './ql508-pilot-authority-review.mjs';
const original=()=>{
 try{return process.platform==='win32'&&
  hostname()==='DESKTOP-AE894KC'&&
  (process.env.COMPUTERNAME??'').toUpperCase()==='DESKTOP-AE894KC'&&
  userInfo().username.toLowerCase()==='ree';
 }catch{return false}
};
const base={build:'QL-508',fieldCertified:false,independentDeviceWitness:false,
 credentialCustodyVerified:false,providerDeliveryObserved:false,
 receiverStarted:false,customerMessageSent:false,
 serviceChanged:false,serviceStarted:false,networkListening:false,
 privateKeysRead:false};
const action=process.argv[2]??'--status';
let state;
if(action==='--status'){
 state={...base,state:'CODE_READY_LOCAL_OBSERVATION_PENDING',
  note:'Original Windows offline read-only inspection optional. Physical witness remains HOLD.'};
}else if(action==='--inspect'&&original()){
 const query=spawnSync('sc.exe',['queryex','Rosevear-CommsHub'],{
  encoding:'utf8',timeout:4000,windowsHide:true,maxBuffer:24000});
 const snapshot=query.status===0?ql508ParseServiceQuery(query.stdout):
  {state:'UNKNOWN',pid:null};
 state={...base,state:'LOCAL_SERVICE_CANDIDATE_REVIEW_ONLY_FIELD_HOLD',
  originalHostNameMatched:true,physicalDeviceCertified:false,
  serviceCandidate:'Rosevear-CommsHub',candidateServiceState:snapshot.state,
  candidateServicePid:snapshot.pid,receiverState:'NOT_OBSERVED',
  presenceObservedAtMs:Date.now(),
  inspectionMethod:'ORIGINAL_WINDOWS_READ_ONLY_SC_QUERY',
  disclaimer:'Service name, PID and hostname do not prove signed running worker or custody.'};
}else{
 state={...base,state:'HOLD',reason:action==='--inspect'?
  'QL508_ORIGINAL_WINDOWS_REE_HOST_REQUIRED':
  'QL508_ACTIVATION_SEND_OR_SIGNING_NOT_SUPPORTED'};
}
process.stdout.write(JSON.stringify(state)+'\n');
if(state.state==='HOLD')process.exitCode=2;
