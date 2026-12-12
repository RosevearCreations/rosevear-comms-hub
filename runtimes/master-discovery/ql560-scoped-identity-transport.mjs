/** QL560 — scoped Master-to-Master identity admission probe.
 * Actual TLS client, disabled unless an externally enrolled private policy,
 * signed scoped approval and matching client certificate/key are supplied.
 * No credential creation, registry writes, dispatch, or automatic polling.
 */
import {createHash,createPublicKey,createPrivateKey,X509Certificate,verify,randomBytes} from 'node:crypto';
import {request as httpsRequest} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {canonicalize} from './manifest.mjs';
const PEERS=['ai-data-platform','rosevear-ai-hub'];
const S=['sourceApp','destinationApp','scopeDigest','purpose'];
const G=['schema',...S,'endpointDigest','clientCertificateSha256','peerSigningPin','grantRef','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const R=['schema',...S,'endpointDigest','clientCertificateSha256','peerSigningPin','grantRef','challenge','decision','issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];
const flags={canSend:false,canActivate:false,customerWrites:false,registryWritten:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason});
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const privacy=p=>p.customerDataIncluded===false&&p.authorityTransfer===false;
const fresh=(p,t)=>ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=60000;
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
function endpoint(policy){
 const u=new URL(policy.url);
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/internal/rosevear/comms/identity/v1'||!['','8443'].includes(u.port)||! /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(u.hostname)||/^[0-9.]+$/.test(u.hostname)||u.hostname.endsWith('.localhost')||!hex(policy.serverCertificateSha256)||!hex(policy.clientCertificateSha256))throw Error('ENDPOINT');
 return u;
}
export function ql560EnrollmentEndpointDigest(policy){
 const u=endpoint(policy);return dig({url:u.href,serverCertificateSha256:policy.serverCertificateSha256,clientCertificateSha256:policy.clientCertificateSha256});
}
function grantCheck({scope,policy,grant,now}){
 if(!exact(scope,S)||scope.sourceApp!=='rosevear-comms-hub'||!PEERS.includes(scope.destinationApp)||!hex(scope.scopeDigest)||scope.purpose!=='READ_ONLY_IDENTITY_PROBE'||!same(policy,scope,S)||!ms(now)||policy.accessPin===policy.peerSigningPin)throw Error('SCOPE');
 const u=endpoint(policy),access=pin(policy.accessPublicKeyPem,policy.accessPin),peer=pin(policy.peerSigningPublicKeyPem,policy.peerSigningPin);
 if(!signed(grant,access,G))throw Error('GRANT');
 const g=grant.payload;
 if(g.schema!=='rosevear.comms.ql560.enrollment-grant.v1'||!same(g,scope,S)||g.endpointDigest!==ql560EnrollmentEndpointDigest(policy)||g.clientCertificateSha256!==policy.clientCertificateSha256||g.peerSigningPin!==policy.peerSigningPin||!hex(g.grantRef)||!fresh(g,now)||!privacy(g))throw Error('GRANT_SCOPE');
 return {u,g,peer};
}
export function ql560CheckEnrollmentGrant({scope,policy,grant,now=Date.now()}={}){
 try{grantCheck({scope,policy,grant,now});return {...flags,state:'SCOPED_GRANT_VALID_TRANSPORT_UNOBSERVED'}}catch{return hold('SCOPED_ENROLLMENT_GRANT_DENIED')}
}
/** Pure signed response verifier; never implies actual network observation. */
export function ql560ReviewPeerReceipt({scope,policy,grant,challenge,receipt,startedAtMs,now=Date.now()}={}){
 try{
 const {g,peer}=grantCheck({scope,policy,grant,now}),p=receipt?.payload;
 if(!hex(challenge)||!ms(startedAtMs)||startedAtMs>now||now-startedAtMs>8000||!signed(receipt,peer,R)||p.schema!=='rosevear.comms.ql560.identity-receipt.v1'||!same(p,g,[...S,'endpointDigest','clientCertificateSha256','peerSigningPin','grantRef'])||p.challenge!==challenge||p.decision!=='SCOPED_CLIENT_IDENTITY_OBSERVED'||!fresh(p,now)||p.issuedAtMs<startedAtMs||!privacy(p))return hold('FRESH_PINNED_PEER_RECEIPT_REQUIRED');
 return {...flags,state:'SIGNED_PEER_IDENTITY_RECEIPT_REVIEW_ONLY',receiptDigest:dig(receipt),expiresAtMs:Math.min(g.expiresAtMs,p.expiresAtMs)};
 }catch{return hold('PEER_RECEIPT_OR_GRANT_DENIED')}
}
function certCurrent(cert,now){return Date.parse(cert.validFrom)<=now&&Date.parse(cert.validTo)>now}
function localCredentials(policy,credentials,now){
 if(!exact(credentials,['caPem','clientCertificatePem','clientKeyPem'])||Object.values(credentials).some(v=>typeof v!=='string'||v.length>65536||v.length===0))throw Error('CREDENTIALS');
 const cert=new X509Certificate(credentials.clientCertificatePem),key=createPrivateKey(credentials.clientKeyPem),ca=new X509Certificate(credentials.caPem);
 if(!ca.ca||!certCurrent(ca,now)||!certCurrent(cert,now)||cert.ca||!cert.checkPrivateKey(key)||hash(cert.raw)!==policy.clientCertificateSha256)throw Error('CLIENT_CERT');
}
function fetchReceipt(u,policy,credentials,grant,challenge){
 return new Promise((resolve,reject)=>{
 let settled=false,verified=false;let req,timer;
 const finish=(err,value)=>{if(settled)return;settled=true;clearTimeout(timer);if(err){req?.destroy();reject(Error('TRANSPORT_DENIED'))}else resolve(value)};
 try{
 req=httpsRequest(u,{method:'GET',agent:false,ca:credentials.caPem,cert:credentials.clientCertificatePem,key:credentials.clientKeyPem,rejectUnauthorized:true,minVersion:'TLSv1.3',maxVersion:'TLSv1.3',servername:u.hostname,
 checkServerIdentity:(host,cert)=>{const e=checkServerIdentity(host,cert);if(e)return e;if(!cert.raw||hash(cert.raw)!==policy.serverCertificateSha256)return Error('PIN_MISMATCH');verified=true;return undefined},
 headers:{accept:'application/json','x-rosevear-challenge':challenge,'x-rosevear-enrollment-grant':Buffer.from(canonicalize(grant)).toString('base64url')}},
 res=>{
 if(!verified||res.socket.authorized!==true||res.socket.getProtocol()!=='TLSv1.3'||res.statusCode!==200||!/^application\/json(?:\s*;|$)/i.test(res.headers['content-type']??'')){res.destroy();return finish(true)}
 const chunks=[];let size=0;
 res.on('data',chunk=>{size+=chunk.length;if(size>16384){res.destroy();finish(true)}else chunks.push(chunk)});
 res.on('error',()=>finish(true));res.on('aborted',()=>finish(true));res.on('end',()=>{try{finish(false,JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{finish(true)}});
 });
 timer=setTimeout(()=>finish(true),5000);req.on('error',()=>finish(true));req.end();
 }catch{finish(true)}
 });
}
/** Explicit trusted caller only; never exposes raw response, credentials,
 * endpoints, or headers. No redirects, no retries, no registry mutation. */
export async function ql560ProbeScopedIdentity({scope,policy,grant,credentials,supervised=false,now=()=>Date.now()}={}){
 try{
 if(supervised!==true)return hold('EXPLICIT_SCOPED_PROBE_REQUIRED');
 const start=now(),{u}=grantCheck({scope,policy,grant,now:start});localCredentials(policy,credentials,start);
 const challenge=randomBytes(32).toString('hex'),receipt=await fetchReceipt(u,policy,credentials,grant,challenge),end=now();
 const reviewed=ql560ReviewPeerReceipt({scope,policy,grant,challenge,receipt,startedAtMs:start,now:end});
 if(reviewed.state!=='SIGNED_PEER_IDENTITY_RECEIPT_REVIEW_ONLY')return reviewed;
 return {...reviewed,state:'SCOPED_MTLS_AND_SIGNED_IDENTITY_OBSERVED',transportObserved:true,sourceApp:scope.sourceApp,destinationApp:scope.destinationApp};
 }catch{return hold('SCOPED_TRANSPORT_OR_CREDENTIALS_UNAVAILABLE')}
}
