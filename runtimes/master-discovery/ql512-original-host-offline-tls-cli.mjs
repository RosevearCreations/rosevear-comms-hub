/**
 * QL-512 original-host read-only offline TLS snapshot review.
 * Only reads a fixed, locally protected JSON evidence envelope.
 * Does NOT create a TLS handshake, network request, message, service change,
 * pin enrollment, receiver start or provider connection.
 */
import {hostname,userInfo,homedir} from 'node:os';
import {join} from 'node:path';
import {readFileSync,lstatSync} from 'node:fs';
import {ql512ReviewOfflineProviderTls} from './ql512-private-provider-tls-audit.mjs';

const PRIVATE_FILE=join(homedir(),'AppData','Local','Rosevear',
 'CommsHub','Private','ql512-provider-offline-evidence.json');
const original=()=>{
 try{return process.platform==='win32'&&
  hostname()==='DESKTOP-AE894KC'&&
  (process.env.COMPUTERNAME??'').toUpperCase()==='DESKTOP-AE894KC'&&
  userInfo().username.toLowerCase()==='ree';
 }catch{return false}
};
const invariant={build:'QL-512',fieldCertified:false,
 liveTlsHandshakeVerified:false,providerConnected:false,
 customerMessageSent:false,providerDelivered:false,
 receiverStarted:false,serviceChanged:false,networkContacted:false,
 privateKeysRead:false,sendAuthorized:false,activationAuthorized:false};
const args=process.argv.slice(2);
let result;
if(args.length===1&&args[0]==='--status'){
 result={...invariant,state:'OFFLINE_AUDIT_READY_FIELD_HOLD',
  note:'Only supplied certificates and independently signed claims are inspected; no live network TLS or provider authority.'};
}else if(args.length===1&&args[0]==='--audit'&&original()){
 try{
  const st=lstatSync(PRIVATE_FILE);
  if(!st.isFile()||st.isSymbolicLink()||st.size>36000||st.size<100)
   throw Error('INVALID_PRIVATE_INPUT_FILE');
  const data=JSON.parse(readFileSync(PRIVATE_FILE,'utf8'));
  const fields=['policyPacket','capturePacket','ownerPublicKeyPem',
   'reviewerPublicKeyPem','independentlyPinnedOwnerFingerprint',
   'independentlyPinnedReviewerFingerprint','independentlyPinnedCaSpkiSha256',
   'leafCertificatePem','caCertificatePem',
   'expectedEndpointOrigin','expectedRequestPath'];
  if(!data||typeof data!=='object'||Array.isArray(data)||
   Object.keys(data).length!==fields.length||
   !fields.every(k=>Object.hasOwn(data,k)))
   throw Error('PRIVATE_INPUT_SCOPE_INVALID');
  result=ql512ReviewOfflineProviderTls({...data,now:Date.now()});
 }catch{
  result={...invariant,state:'HOLD',
   reason:'QL512_PRIVATE_SIGNED_PUBLIC_CERT_EVIDENCE_UNAVAILABLE_OR_INVALID'};
 }
}else{
 result={...invariant,state:'HOLD',reason:args[0]==='--audit'?
  'QL512_ORIGINAL_REE_WINDOWS_REQUIRED':
  'QL512_ONLY_OFFLINE_STATUS_OR_READ_ONLY_AUDIT'};
}
process.stdout.write(JSON.stringify(result)+'\n');
if(result.state==='HOLD')process.exitCode=2;
