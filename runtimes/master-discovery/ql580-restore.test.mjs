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

import {ql580RestoreDrill as drill} from './ql556-continuity-reconciliation.mjs';
function fixture556(app='icamp'){
 const scope={sourceApp:app,tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64),queueDigest:'c'.repeat(64)};
 const keys=Object.fromEntries(['access','backup','ledger','witness'].map(k=>[k,key538()]));
 const policy={...scope,sourceRevision:'a'.repeat(40),maximumBackupAgeMs:3600000,...Object.fromEntries(Object.entries(keys).flatMap(([k,v])=>[[k+'Pin',pin538(v)],[k+'PublicKeyPem',pem538(v)]]))};
 const row=(n,patch={})=>({eventRef:String(n).repeat(64),version:1,contentDigest:'d'.repeat(64),idempotencyDigest:String(n+4).repeat(64),state:'UNSENT',receiptDigest:null,sequence:n,...patch});
 const rows=[row(1,{state:'DELIVERED',receiptDigest:'e'.repeat(64)}),row(2),row(3,{state:'IN_FLIGHT'})];
 const backup=(patch={})=>packet538({schema:'rosevear.comms.ql556.backup.v1',...scope,backupRef:'f'.repeat(64),sourceRevision:policy.sourceRevision,capturedAtMs:now538-60000,checkpoint:3,rows,customerDataIncluded:false,authorityTransfer:false,...patch},keys.backup);
 const digest=p=>hash538('sha256').update(canonical538(p)).digest('hex');
 const grant=(b,patch={})=>packet538({schema:'rosevear.comms.ql556.drill-grant.v1',...scope,drillRef:'4'.repeat(64),mode:'ISOLATED_READ_ONLY_DRILL',backupDigest:digest(b),issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},keys.access);
 const ledger=(input,patch={})=>packet538({schema:'rosevear.comms.ql556.committed-ledger.v1',...input,sourceRevision:policy.sourceRevision,checkpoint:4,coverage:'COMPLETE_SCOPED_LEDGER',rows:[rows[0],rows[1],rows[2],row(4,{state:'CANCELLED'})],issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},keys.ledger);
 const review=(input,patch={},key=keys.witness)=>{const {plan,...data}=input;return packet538({schema:'rosevear.comms.ql556.plan-review.v1',...data,mode:'ISOLATED_READ_ONLY_DRILL',decision:'REVIEWED_PLAN_ONLY',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key)};
 const b=backup();return {args:{scope,policy,authorization:grant(b),backup:b,readCommitted:async input=>ledger(input),reviewPlan:async input=>review(input),now:()=>now538},row,rows,backup,grant,ledger,review,keys};
}
test('QL580 synthetic isolated SQLite restore reconciles later events and blocks duplicate claims',async()=>{
 const f=fixture556();
 const result=await drill(f.args);
 assert.equal(result.state,'ISOLATED_RESTORE_RECONCILED',JSON.stringify(result));
 assert.equal(result.restoredCount,3);
 assert.equal(result.reconciledCount,4);
 assert.equal(result.duplicateClaimsBlocked,4);
 assert.equal(result.dispatchCount,0);
 assert.equal(result.snapshotAgeAtStartMs,60000);
 assert.equal(result.actualRtoMs,null);
 assert.ok(result.drillElapsedMs>=result.restoreThroughInsertMs);
 assert.equal(result.unresolved,1);
});
test('QL580 refuses changed backups, incomplete ledger or invalid witness',async()=>{
 const f=fixture556();
 for(const patch of [{backup:f.backup({checkpoint:2})},{readCommitted:x=>f.ledger(x,{coverage:'UNKNOWN'})},
    {reviewPlan:x=>f.review(x,{},key538())}]){
  const r=await drill({...f.args,...patch});
  assert.equal(r.state,'HOLD');
  assert.equal(r.restoredCount,undefined);
 }
});
