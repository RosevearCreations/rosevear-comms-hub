// AIDP 483: isolated provider trust admission only; never authorizes a grant or delivery.
export const TRUST_PATH="/internal/rosevear/master/broker/test-enrollment/v1";
const AUD="https://rosevear-comms-hub.devilndovelive.workers.dev"+TRUST_PATH;
const TEAM="johns-projects-8f256ece",ISS="https://oidc.vercel.com/"+TEAM,ORIGINAL="https://vercel.com/"+TEAM;
const H=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const enc=new TextEncoder(),obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
const hex=v=>Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,"0")).join("");
const digest=async v=>hex(await crypto.subtle.digest("SHA-256",typeof v==="string"?enc.encode(v):v));
const base64=v=>btoa(String.fromCharCode(...new Uint8Array(v)));
const url64=v=>base64(v).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
function bytes(s){if(typeof s!=="string"||!s||!/^[A-Za-z0-9_-]+$/.test(s))throw Error("encoding");const v=Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));if(url64(v)!==s)throw Error("encoding");return v;}
const decode=s=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes(s)));
const configBytes=s=>{if(typeof s!=="string"||s.length>2048||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error("key_config");const v=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(base64(v)!==s)throw Error("key_config");return v;};
const response=(state,status)=>new Response(JSON.stringify({state,grantsCreated:0,operationalAck:false}),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export async function verifyTrustCredential(token,jwks,now=Date.now()){
 try{
 if(typeof token!=="string"||token.length>16000)return null;
 const parts=token.split(".");if(parts.length!==3)return null;
 const [h,p,s]=parts,header=decode(h),c=decode(p),n=Math.floor(now/1000);
 if(!obj(header)||Object.keys(header).some(k=>!["alg","kid","typ"].includes(k))||header.alg!=="RS256"||typeof header.kid!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(header.kid)||typeof header.typ!=="string"||header.typ.toLowerCase()!=="jwt"||!obj(c))return null;
 if(c.iss!==ISS||c.aud!==AUD||c.sub!=="owner:"+TEAM+":project:ai-data-platform:environment:production"||c.owner!==TEAM||c.owner_id!=="team_77mBUmJKBlSKp9TZc9TP04pl"||c.project!=="ai-data-platform"||c.project_id!=="prj_c77qYbWkCLnC2XcfZupHh3ITo1HF"||c.environment!=="production"||c.user_id!==undefined||typeof c.jti!=="string"||!UUID.test(c.jti)||!obj(c.act)||c.act.aud!==ORIGINAL)return null;
 if(![c.iat,c.exp,c.act.iat].every(Number.isSafeInteger)||c.act.iat<=0||c.iat<c.act.iat||c.iat>n||n-c.iat>30||c.exp<=n||c.exp-c.act.iat>3600||(c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf>n||c.nbf>=c.exp)))return null;
 if(!obj(jwks)||!Array.isArray(jwks.keys)||jwks.keys.length>64)return null;
 const keys=jwks.keys.filter(k=>obj(k)&&k.kid===header.kid);if(keys.length!==1)return null;
 const k=keys[0];if(k.kty!=="RSA"||(k.alg!==undefined&&k.alg!=="RS256")||(k.use!==undefined&&k.use!=="sig")||typeof k.n!=="string"||typeof k.e!=="string"||k.d!==undefined||bytes(k.n).length<256)return null;
 const key=await crypto.subtle.importKey("jwk",{kty:"RSA",n:k.n,e:k.e},{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
 if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,bytes(s),enc.encode(h+"."+p)))return null;
 return {exchangeDigest:await digest(token),jtiDigest:await digest(c.jti),expiresAtMs:c.exp*1000,issuedAtMs:c.iat*1000};
 }catch{return null;}
}
async function loadKeys(){
 const r=await fetch(ISS+"/.well-known/jwks",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
 if(!r.ok||!r.body){await r.body?.cancel();return null;}
 const reader=r.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
}
export async function admitTrustProbe(request,env,storage){
 if(env.ROSEVEAR_BUILD483_TRUST_PROBE_ENABLED!=="true")return response("HOLD_TRUST_PROBE_DISABLED",503);
 const u=new URL(request.url),challenge=u.searchParams.get("challenge")??"",source=u.searchParams.get("source_revision")??"",broker=u.searchParams.get("broker_revision")??"";
 if(request.method!=="GET"||u.searchParams.size!==3||!H.test(challenge)||!SHA.test(source)||!SHA.test(broker))return response("DENY_SCOPE",400);
 const auth=request.headers.get("authorization")??"";if(!auth.startsWith("Bearer ")||auth.length>16007)return response("DENY_PROVIDER_CREDENTIAL",401);
 try{
 const p=await verifyTrustCredential(auth.slice(7),await loadKeys());if(!p)return response("DENY_PROVIDER_CREDENTIAL",401);
 const privateKey=await crypto.subtle.importKey("pkcs8",configBytes(env.ROSEVEAR_BUILD483_RECEIVER_KEY_PKCS8),{name:"Ed25519"},false,["sign"]);
 const spki=configBytes(env.ROSEVEAR_BUILD483_RECEIVER_PUBLIC_SPKI),pub=await crypto.subtle.importKey("spki",spki,{name:"Ed25519"},false,["verify"]);
 const now=Date.now();if(now-p.issuedAtMs>30000||p.expiresAtMs<=now)return response("DENY_PROVIDER_CREDENTIAL",401);
 const payload={schema:"rosevear.comms.provider-trust-probe.v1",audience:"ai-data-platform",purpose:"PROVIDER_TRUST_PROBE_ONLY",challenge,sourceRevisionContext:source,brokerRevision:broker,exchangeDigest:p.exchangeDigest,jtiDigest:p.jtiDigest,receiverPin:await digest(spki),receiptId:crypto.randomUUID(),issuedAtMs:now,expiresAtMs:Math.min(now+30000,p.expiresAtMs),grantsCreated:0,customerDataIncluded:false,operationalAck:false};
 const signature=await crypto.subtle.sign("Ed25519",privateKey,enc.encode(canonical(payload)));
 if(!await crypto.subtle.verify("Ed25519",pub,signature,enc.encode(canonical(payload))))return response("HOLD_RECEIVER_KEY_MISMATCH",503);
 const signed={payload,signature:url64(signature)},jtiKey="trust:jti:"+p.jtiDigest,challengeKey="trust:challenge:"+challenge,receiptKey="trust:receipt:"+payload.receiptId;
 // Dedicated Durable Object instance; one atomic uniqueness transaction, no customer data.
 const stored=await storage.transaction(async txn=>{
 if(await txn.get(jtiKey)||await txn.get(challengeKey)||Date.now()>=payload.expiresAtMs)return false;
 await txn.put({[jtiKey]:payload.receiptId,[challengeKey]:payload.receiptId,[receiptKey]:signed});return true;
 });
 if(stored!==true)return response("DENY_REPLAY_OR_EXPIRED",409);
 const read=await storage.get(receiptKey);if(!read||canonical(read.payload)!==canonical(payload)||read.signature!==signed.signature)return response("HOLD_COMMIT_READBACK",503);
 return new Response(JSON.stringify(read),{status:200,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return response("HOLD_RECEIVER_TRUST_UNAVAILABLE",503);}
}
