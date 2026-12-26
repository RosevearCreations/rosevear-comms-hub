import {QL557_APPS,ql557RequiredChecks} from './ql557-seven-app-acceptance.mjs';
import {collectArtifacts} from './ql581-artifacts.mjs';

const tracker='https://github.com/RosevearCreations/ai-data-platform/issues/1119';
// Read-only readiness report. Tracker closure, deployment and runtime
// activation remain independent decisions. Never infer live certification.
export async function readiness({readTracker,readRelease,...input}={}){
 const blocked={fieldCertified:false,canActivate:false,canCloseMasterTracker:false};
 const report=await collectArtifacts(input);
 const gaps=[];
 const gap=(app,check,reason)=>gaps.push({app,check,reason});
 const deadline=async(fn,args)=>{
  let timer;
  try{return structuredClone(await Promise.race([Promise.resolve().then(()=>fn(args)),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),4000)})]))}
  catch{return null}finally{clearTimeout(timer)}
 };
 const [issue,...releases]=await Promise.all([deadline(readTracker,{url:tracker}),
  ...QL557_APPS.map(app=>deadline(readRelease,{app,branch:'main'}))]);
 if(issue?.url!==tracker||issue.state!=='closed'||issue.state_reason!=='completed')
  gap('ai-data-platform','TRACKER_1119',issue?.url===tracker&&issue.state==='open'?'OPEN':'UNVERIFIED');
 const now=(input.now??Date.now)();
 for(const [i,app] of QL557_APPS.entries()){
  const entry=report.applications.find(x=>x.app===app), release=releases[i];
  if(!entry||release?.app!==app||release.branch!=='main'||release.sha!==entry.expectedRevision||
    release.deployedSha!==release.sha||release.conclusion!=='success')
   gap(app,'PRODUCTION_REVISION','UNVERIFIED');
  for(const kind of ql557RequiredChecks(app)){
   const result=entry?.checks.find(x=>x.kind===kind)?.result;
   if(result!=='PASS')gap(app,kind,result==='FAIL'?'FAIL':'MISSING');
   else if(!Number.isSafeInteger(now)||!Number.isSafeInteger(entry.expiresAtMs)||now>=entry.expiresAtMs)
    gap(app,kind,'EXPIRED');
  }
 }
 return {...blocked,tracker,gaps,state:gaps.length?'RESIDUAL_GAPS':'INDEPENDENT_ACCEPTANCE_REQUIRED'};
}
