import {createHash} from 'node:crypto';
import {ql557ReviewAcceptance} from './ql557-seven-app-acceptance.mjs';

// Only verified signed source packets reach this adapter. Original bytes
// stay private and are never returned, embedded in logs or sent to peers.
export async function collectArtifacts({scope,policy,authorization,readEvidence,readArtifact,
 reviewEvidence,now=Date.now}={}){
 const failed={state:'HOLD',fieldCertified:false,canActivate:false,applications:[]};
 try{
  ({scope,policy,authorization}=structuredClone({scope,policy,authorization}));
  const report=await ql557ReviewAcceptance({scope,policy,authorization,now,
   readEvidence:async input=>structuredClone(await readEvidence(structuredClone(input))),
   reviewEvidence:async input=>{
    const {app,evidence}=input;
    const signal=AbortSignal.timeout(3800);
    for(const check of evidence.checks){
     if(check.artifactDigest===null)continue;
     signal.throwIfAborted();
     const bytes=await readArtifact({...scope,app,revision:evidence.deployedRevision,
       kind:check.kind,digest:check.artifactDigest,signal,limit:4194304});
     if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>4194304||
       createHash('sha256').update(bytes).digest('hex')!==check.artifactDigest)
      throw Error('Original artifact unavailable');
    }
    signal.throwIfAborted();
    return structuredClone(await reviewEvidence(structuredClone(input)));
   }});
  return report;
 }catch{return failed}
}
