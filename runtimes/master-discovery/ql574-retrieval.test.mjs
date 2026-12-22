import test from 'node:test';
import assert from 'node:assert/strict';
import {realpathSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync as keygen538,sign as sign538,createHash as hash538} from 'node:crypto';
import {canonicalize as canonical538} from './manifest.mjs';
const key538=()=>keygen538('ed25519'),src538=key538(),a538=key538(),b538=key538();
const pem538=k=>k.publicKey.export({type:'spki',format:'pem'});
const pin538=k=>hash538('sha256').update(k.publicKey.export({type:'spki',format:'der'})).digest('hex');
const dig538=x=>hash538('sha256').update(canonical538(x)).digest('hex');
const packet538=(payload,k)=>({payload,signature:sign538(null,Buffer.from(canonical538(payload)),k.privateKey).toString('base64url')});
const now538=Date.parse('2026-12-04T20:00:00Z');
import {writeFileSync} from 'node:fs';
import {ql574PrivateAttachment as retrieve} from './ql551-private-evidence-handoff.mjs';
function fixture551(app='icamp'){
 const f=keys(),scanner=key538(),internal=app==='rosevear-ai-hub';
 const scope={sourceApp:app,scopeClass:internal?'INTERNAL_HUB_EVIDENCE':'BUSINESS_TENANT_ATTACHMENT',tenantDigest:internal?null:'a'.repeat(64),operatorDigest:'c'.repeat(64),caseRef:'1'.repeat(64),fileRef:'2'.repeat(64),fileVersion:1,contentDigest:hash538('sha256').update(Buffer.alloc(1024)).digest('hex')};
 const policy={...f.args.policy,sourceApp:app,scopeClass:scope.scopeClass,tenantDigest:scope.tenantDigest,scannerPin:pin538(scanner),scannerPublicKeyPem:pem538(scanner),scannerRevision:'b'.repeat(40)};
 const grantRef='4'.repeat(64);
 const grant=packet538({schema:'rosevear.comms.ql551.attachment-grant.v1',...scope,grantRef,purpose:'PRIVATE_EVIDENCE_REVIEW_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false},f.access);
 const source=(input,patch={})=>{const {grant,...data}=input;return packet538({schema:'rosevear.comms.ql551.source-reference.v1',...data,grantRef,sourceRevision:policy.sourceRevision,currentFileVersion:1,currentContentDigest:scope.contentDigest,referenceState:'ACTIVE',disclosure:'PRIVATE_REVIEW_APPROVED',mime:'application/pdf',byteLength:1024,referenceExpiresAtMs:now538+8000,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},f.source)};
 const scan=(input,patch={},key=scanner)=>packet538({schema:'rosevear.comms.ql551.scan-attestation.v1',...input,scannerRevision:policy.scannerRevision,detectedMime:'application/pdf',byteLength:1024,verdict:'CLEAN',scannedAtMs:now538-10,issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{scope,policy,grant,readReference:async input=>source(input),readScan:async input=>scan(input),now:()=>now538},source,scan,f};
}
function keys(){
 const access=key538(),source=key538();
 return {access,source,args:{policy:{sourceRevision:'a'.repeat(40),accessPin:pin538(access),
  accessPublicKeyPem:pem538(access),sourcePin:pin538(source),sourcePublicKeyPem:pem538(source)}}};
}
function setup(t,app='rosevear-ai-hub'){
 const f=fixture551(app);
 const root=realpathSync(mkdtempSync(join(tmpdir(),'ql574-')));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const file=join(root,'links.sqlite');
 writeFileSync(file,'',{mode:0o600});
 const permit=packet538({...f.args.grant.payload,schema:'rosevear.comms.ql574.retrieval.v1',
  purpose:'ONE_PRIVATE_RETRIEVAL'},f.f.access);
 return {...f,input:{...f.args,file,permit,readBytes:async()=>Buffer.alloc(1024)}};
}
test('QL574 synthetic internal private link is committed and redeemed at most once',async t=>{
 const {input}=setup(t);
 const issued=await retrieve(input);
 assert.equal(issued.state,'PRIVATE_LINK_READY',issued.reason);
 const args={...input,token:issued.token};
 const results=await Promise.all([retrieve(args),retrieve(args)]);
 assert.equal(results.filter(x=>x.bytes?.length===1024).length,1);
 assert.equal((await retrieve(args)).state,'HOLD');
 assert.equal((await retrieve(input)).state,'HOLD');
});
test('QL574 revoked, foreign, expired and review-only requests cannot read bytes',async t=>{
 const {input,source}=setup(t,'yw');
 const {token}=await retrieve(input);
 let calls=0;
 const args={...input,token,readBytes:async()=>{calls++;return Buffer.alloc(1024)}};
 for(const patch of [{permit:input.grant},{token:dig538('other')},{now:()=>now538+9000},
  {scope:{...input.scope,tenantDigest:dig538('foreign')}},{readReference:x=>source(x,{referenceState:'REVOKED'})}]){
  assert.equal((await retrieve({...args,...patch})).state,'HOLD');
 }
 assert.equal(calls,0);
 const changed=await retrieve({...args,readBytes:async()=>{args.revoked=true;return Buffer.alloc(1024)},
   readReference:x=>source(x,args.revoked?{referenceState:'REVOKED'}:{})});
 assert.equal(changed.state,'HOLD');
 assert.equal(changed.bytes,undefined);
});
test('QL574 negative scan and byte substitution persist quarantine across connections',async t=>{
 for(const mode of ['scan','content']){
  const {input,scan}=setup(t,'icamp');
  const {token}=await retrieve(input);
  const bad=mode==='scan'?{readScan:x=>scan(x,{verdict:'MALICIOUS'})}:{readBytes:()=>Buffer.alloc(1024,1)};
  const result=await retrieve({...input,token,...bad});
  assert.equal(result.quarantinePersisted,true,result.reason);
  assert.equal((await retrieve(input)).reason,'QUARANTINED');
 }
});
