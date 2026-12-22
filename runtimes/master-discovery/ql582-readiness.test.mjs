import test from 'node:test';
import assert from 'node:assert/strict';
import {QL557_APPS,ql557RequiredChecks} from './ql557-seven-app-acceptance.mjs';
import {collectArtifacts} from './ql581-artifacts.mjs';
import {generateKeyPairSync as keygen538,sign as sign538,createHash as hash538} from 'node:crypto';
import {canonicalize as canonical538} from './manifest.mjs';
const key538=()=>keygen538('ed25519'),src538=key538(),a538=key538(),b538=key538();
const pem538=k=>k.publicKey.export({type:'spki',format:'pem'});
const pin538=k=>hash538('sha256').update(k.publicKey.export({type:'spki',format:'der'})).digest('hex');
const packet538=(payload,k)=>({payload,signature:sign538(null,Buffer.from(canonical538(payload)),k.privateKey).toString('base64url')});
const now538=Date.parse('2026-12-04T20:00:00Z');
function fixture557(){
 const scope={campaignRef:'a'.repeat(64),testScopeDigest:'b'.repeat(64)},access=key538(),witness=key538(),sources=Object.fromEntries(QL557_APPS.map(a=>[a,key538()]));
 const policy={...scope,maximumEvidenceAgeMs:3600000,accessPin:pin538(access),accessPublicKeyPem:pem538(access),witnessPin:pin538(witness),witnessPublicKeyPem:pem538(witness),apps:Object.fromEntries(QL557_APPS.map((a,i)=>[a,{revision:String(i+1).repeat(40),sourcePin:pin538(sources[a]),sourcePublicKeyPem:pem538(sources[a])}]))};
 const mode='CONTROLLED_OPERATIONAL_EVIDENCE_REVIEW';
 const grant=packet538({schema:'rosevear.comms.ql557.campaign-grant.v1',...scope,mode,issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},access);
 const checks=app=>ql557RequiredChecks(app).map(kind=>({kind,result:'PASS',artifactDigest:hash538('sha256').update(app+':'+kind).digest('hex'),observedAtMs:now538-100,measurement:kind==='RECOVERY_RTO_RPO'?{rtoMs:1200,rpoMs:0}:null}));
 const evidence=(input,patch={},key=sources[input.app])=>packet538({schema:'rosevear.comms.ql557.app-evidence.v1',...input,deployedRevision:policy.apps[input.app].revision,checks:checks(input.app),issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const review=(input,patch={},key=witness)=>{const {evidence,...data}=input;return packet538({schema:'rosevear.comms.ql557.independent-review.v1',...data,decision:'ORIGINAL_ARTIFACTS_REVIEWED',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key)};
 return {args:{scope,policy,authorization:grant,readEvidence:async input=>evidence(input),reviewEvidence:async input=>review(input),now:()=>now538},checks,evidence,review,sources};
}
const original=({app,kind})=>Buffer.from(app+':'+kind);

import {readiness} from './ql582-readiness.mjs';
function campaign(){
 const {args}=fixture557();
 return {...args,readArtifact:original,readTracker:({url})=>({url,state:'closed',state_reason:'completed'}),
  readRelease:({app,branch})=>({app,branch,sha:args.policy.apps[app].revision,
   deployedSha:args.policy.apps[app].revision,conclusion:'success'})};
}
test('QL582 even complete synthetic data cannot close #1119 or activate anything',async()=>{
 const r=await readiness(campaign());
 assert.equal(r.gaps.length,0);
 assert.equal(r.state,'INDEPENDENT_ACCEPTANCE_REQUIRED');
 assert.equal(r.fieldCertified||r.canActivate||r.canCloseMasterTracker,false);
});
test('QL582 records open tracker, mismatched release and all missing original checks',async()=>{
 const c=campaign();
 const r=await readiness({...c,readTracker:({url})=>({url,state:'open'}),
  readRelease:x=>x.app==='yw'?{...c.readRelease(x),deployedSha:'wrong'}:c.readRelease(x)});
 assert.deepEqual(r.gaps.map(x=>x.check),['TRACKER_1119','PRODUCTION_REVISION']);
 const empty=await readiness();
 assert.equal(empty.gaps.length,8+QL557_APPS.reduce((n,a)=>n+ql557RequiredChecks(a).length,0));
});
