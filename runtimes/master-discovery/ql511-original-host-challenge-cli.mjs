/**
 * QL-511 offline custody CHALLENGE on original Ree Windows only.
 * Never signs, captures photos, records keys, starts services, writes files,
 * opens the network or authorizes QL-340C.
 */
import {hostname,userInfo} from 'node:os';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {ql511CreateCustodyChallenge} from './ql511-independent-device-witness-custody.mjs';

const original=()=>{
 try{return process.platform==='win32'&&
  hostname()==='DESKTOP-AE894KC'&&
  (process.env.COMPUTERNAME??'').toUpperCase()==='DESKTOP-AE894KC'&&
  userInfo().username.toLowerCase()==='ree';
 }catch{return false}
};
const invariant={build:'QL-511',fieldCertified:false,
 hardwareDeviceAttested:false,receiverStarted:false,
 serviceChanged:false,serviceStarted:false,serviceStopped:false,
 customerMessageSent:false,activationAuthorized:false,
 networkContacted:false,privateKeysRead:false,
 witnessSignatureCreated:false,originalHostIndependentlyVerified:false};
const action=process.argv[2]??'--status';
let output;
if(action==='--status'&&process.argv.length===3){
 output={...invariant,state:'CODE_READY_ORIGINAL_CUSTODY_FIELD_HOLD',
  description:'Offline challenge only. CI signatures and hostname are not physical attestation.'};
}else if(action==='--challenge'&&process.argv.length===4&&
 /^[a-f0-9]{40}$/.test(process.argv[3]??'')&&original()){
 try{
  const path=fileURLToPath(new URL('./ql510-original-host-plan-cli.mjs',import.meta.url));
  const child=spawnSync(process.execPath,[path,'--plan',process.argv[3]],{
   encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:32768,shell:false});
  if(child.status!==0||child.error||typeof child.stdout!=='string'||
   child.stdout.length>32768)throw Error('READ_ONLY_QL510_PLAN_UNAVAILABLE');
  const p=JSON.parse(child.stdout);
  // Emit the exact reviewable challenge envelope: extra CLI status fields
  // would invalidate the canonical signed challenge contract.
  output=ql511CreateCustodyChallenge({
   plan:p,expectedMainSha:process.argv[3],
   nonceHex:randomBytes(32).toString('hex'),now:Date.now()
  });
 }catch{
  output={...invariant,state:'HOLD',
   reason:'QL511_ORIGINAL_HOST_FRESH_SOURCE_OR_READ_ONLY_PLAN_UNAVAILABLE'};
 }
}else{
 output={...invariant,state:'HOLD',reason:action==='--challenge'?
  'QL511_ORIGINAL_REE_WINDOWS_AND_EXACT_MAIN_SHA_REQUIRED':
  'QL511_ONLY_STATUS_OR_READ_ONLY_CHALLENGE_NO_START_INSTALL_SEND_ALLOWED'};
}
process.stdout.write(JSON.stringify(output)+'\n');
if(output.state==='HOLD')process.exitCode=2;
