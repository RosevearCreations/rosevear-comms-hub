/**
 * QL-509: read-only original-host Windows service/repository inventory.
 * This module parses pre-existing observational text; no process or network
 * operations. Service names, git origins and PID values are NOT attestation.
 */
import {ql508ParseServiceQuery} from './ql508-pilot-authority-review.mjs';

export const QL509_SERVICE_CANDIDATE='Rosevear-CommsHub';
const SHA=/^[0-9a-f]{40}$/;
const KNOWN_ORIGINS=new Set([
 'https://github.com/RosevearCreations/rosevear-comms-hub.git',
 'https://github.com/RosevearCreations/rosevear-comms-hub',
 'git@github.com:RosevearCreations/rosevear-comms-hub.git'
].map(x=>x.toLowerCase()));
const TYPES=new Map([
 ['0 BOOT_START','BOOT_START'],['1 SYSTEM_START','SYSTEM_START'],
 ['2 AUTO_START','AUTO_START'],['3 DEMAND_START','DEMAND_START'],
 ['4 DISABLED','DISABLED']
]);
const resultBase=()=>({
 build:'QL-509',state:'LOCAL_INVENTORY_ONLY_FIELD_HOLD',
 originalDevicePhysicallyAttested:false,serviceIdentityAttested:false,
 workerInstalledCertified:false,workerLifecycleCertified:false,
 receiverStarted:false,receiverState:'NOT_OBSERVED',
 actualProviderDeliveryObserved:false,customerMessageSent:false,
 sendAuthorized:false,unattendedStartAuthorized:false,
 privateCredentialCustodyCertified:false,fieldCertified:false
});
export function ql509ParseServiceConfig(raw){
 if(typeof raw!=='string'||raw.length>24000)
  return {startupPolicy:'UNKNOWN',imagePresent:false,serviceNameMatches:false};
 const name=raw.match(/^\s*SERVICE_NAME\s*:\s*([^\r\n]*)\s*$/m);
 const start=raw.match(/^\s*START_TYPE\s*:\s*([0-4])\s+([A-Z_]+)\s*$/m);
 const image=raw.match(/^\s*BINARY_PATH_NAME\s*:\s*([^\r\n]*)$/m);
 const candidate=name?.[1]?.trim()===QL509_SERVICE_CANDIDATE;
 const policy=start?TYPES.get(start[1]+' '+start[2]):null;
 return {startupPolicy:candidate&&policy?policy:'UNKNOWN',
  imagePresent:!!(candidate&&typeof image?.[1]==='string'&&image[1].trim()),
  serviceNameMatches:candidate};
}
export function ql509ObserveInventory({
 queryText='',configText='',sourceSha='',sourceBranch='',
 sourceStatus=null,sourceOrigin='',serviceQuerySucceeded=false,
 serviceConfigSucceeded=false,repositoryChecksSucceeded=false
}={}){
 const out=resultBase();
 const q=serviceQuerySucceeded&&typeof queryText==='string'&&
  /(?:^|\n)\s*SERVICE_NAME\s*:\s*Rosevear-CommsHub\s*(?:\r?\n|$)/.test(queryText)
  ?ql508ParseServiceQuery(queryText):{state:'UNKNOWN',pid:null};
 const c=serviceConfigSucceeded?ql509ParseServiceConfig(configText):
  {startupPolicy:'UNKNOWN',imagePresent:false,serviceNameMatches:false};
 const validRepo=repositoryChecksSucceeded&&typeof sourceSha==='string'&&
  SHA.test(sourceSha.trim())&&typeof sourceBranch==='string'&&
  typeof sourceOrigin==='string'&&typeof sourceStatus==='string';
 const sha=validRepo?sourceSha.trim():null;
 const repoOriginRecognized=!!(validRepo&&
  KNOWN_ORIGINS.has(sourceOrigin.trim().toLowerCase()));
 const sourceMain=!!(validRepo&&sourceBranch.trim()==='main');
 const repoClean=validRepo?sourceStatus==='' :null;
 return {...out,
  serviceCandidate:QL509_SERVICE_CANDIDATE,
  serviceQueryState:q.state,
  serviceProcessId:q.pid,
  serviceStartupPolicy:c.startupPolicy,
  serviceImagePresent:c.imagePresent,
  serviceQuerySucceeded:!!serviceQuerySucceeded,
  serviceConfigSucceeded:!!serviceConfigSucceeded,
  localSourceCommit:sha,
  localSourceBranch:validRepo?sourceBranch.trim():null,
  localRepositoryClean:repoClean,
  repositoryOriginRecognized:repoOriginRecognized,
  mainBranchObserved:sourceMain,
  exactRemoteMainCommitConfirmed:false,
  sourceInstalledAtServiceImageVerified:false,
  serviceConfigTrusted:false,
  startPolicyChangeRecommended:false,
  fieldBlockers:[
   ...(!c.serviceNameMatches?['CANDIDATE_SERVICE_NOT_IN_CONFIG']:[]),
   ...(q.state==='UNKNOWN'?['RUNNING_OR_STOPPED_SERVICE_NOT_CONFIRMED']:[]),
   ...(c.startupPolicy==='UNKNOWN'?['SERVICE_START_POLICY_UNKNOWN']:[]),
   ...(!repoOriginRecognized?['EXPECTED_REPOSITORY_ORIGIN_NOT_CONFIRMED']:[]),
   ...(!sourceMain?['LOCAL_MAIN_BRANCH_NOT_CONFIRMED']:[]),
   ...(repoClean!==true?['WORKTREE_CLEANLINESS_NOT_CONFIRMED']:[]),
   'ORIGINAL_DEVICE_AND_INDEPENDENT_SERVICE_IDENTITY_UNATTESTED',
   'PRIVATE_CREDENTIAL_CUSTODY_UNVERIFIED',
   'PROVIDER_DELIVERY_AND_PILOT_AUTHORITY_UNVERIFIED'
  ]
 };
}
