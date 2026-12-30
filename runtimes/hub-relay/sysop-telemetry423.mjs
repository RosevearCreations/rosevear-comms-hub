import {procedureReader} from './procedure-telemetry967.mjs';
import {createPrivateKey,randomBytes,randomUUID,sign,timingSafeEqual} from 'node:crypto';
import {createServer} from 'node:http';
export const SYSOP_TELEMETRY_PATH='/internal/rosevear/sysop/telemetry/v1';
export const SYSOP_TELEMETRY_SCHEMA='rosevear.sysop.statistics.v1';
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const json=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(body));};
// Per-process loopback service only. Measure completed requests, never
// callers, URLs, bodies or tokens. A partial window is not a zero sample.
function serviceWindow(clock){
 const limit=4096, windowMs=60000;
 const samples=[], challenges=new Map();
 let last=clock(), completeAt=last+windowMs;
 function tick(){
  const at=clock();
  if(!Number.isFinite(at)||at<last)throw Error('Invalid monotonic clock');
  last=at;
  while(samples.length&&samples[0].at<=at-windowMs)samples.shift();
  for(const [challenge,expires] of challenges){
   if(expires>at)break;
   challenges.delete(challenge);
  }
  return at;
 }
 return {
  observe(res){
   const start=tick();
   res.once('finish',()=>{
    const at=tick();
    if(samples.length===limit)completeAt=samples.shift().at+windowMs;
    samples.push({at,failed:res.statusCode>=500,ms:Math.min(2147483647,Math.ceil(at-start))});
   });
  },
  admit(challenge){
   const at=tick();
   if(challenges.has(challenge))return 409;
   if(challenges.size>=limit)return 503;
   challenges.set(challenge,at+90000);
   return 200;
  },
  metrics(){
   if(tick()<completeAt)return {requests:null,serverErrors:null,latencyP95Ms:null};
   const times=samples.map(x=>x.ms).sort((a,b)=>a-b);
   return {requests:times.length,serverErrors:samples.filter(x=>x.failed).length,
    latencyP95Ms:times.length?times[Math.ceil(times.length*0.95)-1]:null};
  }
 };
}
export function createSysopTelemetryHandler({env=process.env,now=()=>Date.now(),monotonic=()=>performance.now(),procedures}={}){
 const window=serviceWindow(monotonic);
 const readJobs=procedures?procedureReader(procedures):null;
 return async (req,res)=>{
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress))return json(res,403,{state:'DENY_NONPRIVATE_ORIGIN',connected:false,authorizesAction:false});
  if(req.url===SYSOP_TELEMETRY_PATH)window.observe(res);
  if(req.method!=='GET')return json(res,405,{state:'DENY_METHOD',connected:false,authorizesAction:false});
  if(req.url!==SYSOP_TELEMETRY_PATH)return json(res,404,{state:'DENY_SCOPE',connected:false,authorizesAction:false});
  const token=env.ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN,pem=env.ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM,commit=env.ROSEVEAR_SYSOP_TELEMETRY_SOURCE_COMMIT||env.GITHUB_SHA||'';
  if(!token||!pem||!/^[a-f0-9]{40}$/.test(commit))return json(res,503,{state:'NOT_ENROLLED',connected:false,authorizesAction:false});
  if(!equal(String(req.headers['x-rosevear-telemetry-token']??''),token))return json(res,401,{state:'NOT_AUTHORIZED',connected:false,authorizesAction:false});
  const challenge=req.headers['x-rosevear-telemetry-challenge'];
  if(typeof challenge!=='string'||!/^[a-f0-9]{64}$/.test(challenge))return json(res,400,{state:'INVALID_CHALLENGE',connected:false,authorizesAction:false});
  const status=window.admit(challenge);
  if(status!==200)return json(res,status,{state:status===409?'CHALLENGE_ALREADY_USED':'CHALLENGE_CAPACITY',connected:false,authorizesAction:false});
  try{
   const nowMs=now(),httpMetrics=window.metrics();
   const jobs=readJobs?await readJobs(now,nowMs):null;
   const payload={schema:SYSOP_TELEMETRY_SCHEMA,protocolVersion:'1.2',appId:'rosevear-comms-hub',sourceCommit:commit,eventId:randomUUID().replaceAll('-',''),nonce:randomBytes(16).toString('hex'),challenge,issuedAtMs:nowMs,expiresAtMs:nowMs+60000,state:'UNKNOWN',metricsWindowSeconds:60,
   metrics:{...httpMetrics,jobsCompleted:jobs?.jobsCompleted??null,jobsFailed:jobs?.jobsFailed??null,queueDepth:jobs?.queueDepth??null,activeSessions:null},
   // A newly opened procedure breaker is a local incident observation only.
   sysop:{eventKind:jobs?.incidentObserved===true?'INCIDENT_OBSERVED':'HEARTBEAT',observedAtMs:nowMs,processUptimeSec:Math.floor(process.uptime()),restartCount:null,lastRestartAtMs:null,bootTimeMs:null,rebootIsIndependentlyWitnessed:false},
   dataClass:'NON_SENSITIVE_AGGREGATE',tenantId:null,authorizesAction:false};
   const key=createPrivateKey(pem);
   if(key.asymmetricKeyType!=='ed25519')throw Error('ED25519_REQUIRED');
   const signature=sign(null,Buffer.from(canonical(payload)),key).toString('hex');return json(res,200,{payload,signature});
  }catch{return json(res,503,{state:'HOLD_SIGNER_UNAVAILABLE',connected:false,authorizesAction:false});}
 };
}
export async function startSysopTelemetryServer(options={},{port=8790}={}){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('INVALID_TELEMETRY_PORT');
 const server=createServer(createSysopTelemetryHandler(options));
 server.requestTimeout=5000;server.headersTimeout=5000;server.maxRequestsPerSocket=20;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 return server;
}
