/**
 * QL-513 original-host-only, OFFLINE and no-send source/provider/recipient
 * custody packet review. No network, credential/key read, enrollment or send.
 */
import {hostname,userInfo,homedir} from 'node:os';
import {join} from 'node:path';
import {lstatSync,readFileSync} from 'node:fs';
import {ql513ReviewSourceProviderRecipient} from './ql513-signer-recipient-custody.mjs';

const file=join(homedir(),'AppData','Local','Rosevear','CommsHub','Private',
 'ql513-signer-recipient-offline-evidence.json');
const original=()=>{
 try{return process.platform==='win32'&&hostname()==='DESKTOP-AE894KC'&&
  (process.env.COMPUTERNAME??'').toUpperCase()==='DESKTOP-AE894KC'&&
  userInfo().username.toLowerCase()==='ree';
 }catch{return false}
};
const invariant={build:'QL-513',fieldCertified:false,
 providerConnected:false,providerAccepted:false,providerDelivered:false,
 customerMessageSent:false,receiverStarted:false,
 serviceChanged:false,sendAuthorized:false,
 networkContacted:false,privateKeysRead:false};
const action=process.argv.slice(2);
let output;
if(action.length===1&&action[0]==='--status'){
 output={...invariant,state:'OFFLINE_SIGNER_RECIPIENT_REVIEW_FIELD_HOLD',
  note:'Only public-key signatures, hashes and metadata claims; no live recipient consent or provider evidence.'};
}else if(action.length===1&&action[0]==='--review'&&original()){
 try{
  const st=lstatSync(file);
  if(!st.isFile()||st.isSymbolicLink()||st.size<200||st.size>36000)
   throw Error('PRIVATE_CUSTODY_FILE_UNAVAILABLE');
  const data=JSON.parse(readFileSync(file,'utf8'));
  const fields=[
   'sourcePacket','providerPacket','ownerPacket',
   'sourcePublicKeyPem','providerPublicKeyPem','ownerPublicKeyPem',
   'expectedSourceSignerPin','expectedProviderSignerPin','expectedOwnerSignerPin',
   'expectedServiceCredentialPin','revokedSignerFingerprints',
   'expectedSourceApp','expectedTenantDigest','expectedTestRecipientDigest',
   'expectedProductionSha'
  ];
  if(!data||typeof data!=='object'||Array.isArray(data)||
   Object.keys(data).length!==fields.length||!fields.every(k=>Object.hasOwn(data,k)))
   throw Error('PRIVATE_CUSTODY_SCHEMA_INVALID');
  output=ql513ReviewSourceProviderRecipient({...data,now:Date.now()});
 }catch{
  output={...invariant,state:'HOLD',
   reason:'QL513_PRIVATE_SIGNED_PUBLIC_METADATA_UNAVAILABLE_OR_UNVERIFIED'};
 }
}else{
 output={...invariant,state:'HOLD',reason:action[0]==='--review'?
  'QL513_ORIGINAL_REE_WINDOWS_REQUIRED':
  'QL513_NO_INSTALL_START_SEND_REVOKE_OR_SERVICE_WRITES'};
}
process.stdout.write(JSON.stringify(output)+'\n');
if(output.state==='HOLD')process.exitCode=2;
