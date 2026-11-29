import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ql517ReviewTenantRoleMatrix,QL517_AUDIT_SCHEMA}
 from './ql517-tenant-role-rls-preflight.mjs';

const now=Date.now()-10000,T='a'.repeat(64),F='b'.repeat(64);
const tableFacts=['ql503_tenant_read_grants','ql503_delivery_messages',
 'ql503_delivery_evidence','ql505_receipt_exceptions'].map(tableName=>({
 tableName,rlsEnabled:true,forceRls:true,policyCount:1,
 anonCanSelectAnyColumn:false,authenticatedCanSelectSomeColumns:true,
 anonCanWrite:false,authenticatedCanWrite:false
}));
const row=(caseId,sourceApp,tenantDigest,role,sessionKind,grantStatus,
 requestedSourceApp,requestedTenantDigest,observedResult,observedRows)=>({
 caseId,sourceApp,tenantDigest,role,sessionKind,grantStatus,
 requestedSourceApp,requestedTenantDigest,observedResult,observedRows,
 observedAtMs:now-200,fixtureOnly:true
});
const scenarioResults=[
 row('case_operatorOwnTenant_ql517','icamp',T,'operator',
  'PERMANENT_SIGNED_IN','ACTIVE','icamp',T,'READY',2),
 row('case_auditorOwnTenant_ql517','icamp',T,'auditor',
  'PERMANENT_SIGNED_IN','ACTIVE','icamp',T,'READY',1),
 row('case_operatorForeignTenant_ql517','icamp',T,'operator',
  'PERMANENT_SIGNED_IN','ACTIVE','icamp',F,'DENIED',0),
 row('case_operatorForeignBrand_ql517','icamp',T,'operator',
  'PERMANENT_SIGNED_IN','ACTIVE','yw',T,'DENIED',0),
 row('case_anonCannotRead_ql517','icamp',T,null,
  'ANONYMOUS','NONE','icamp',T,'AUTH_REQUIRED',0),
 row('case_revokeUser_ql517','icamp',T,'operator',
  'PERMANENT_SIGNED_IN','REVOKED','icamp',T,'NO_GRANT',0),
 row('case_expiredSession_ql517','icamp',T,'operator',
  'EXPIRED_SESSION','ACTIVE','icamp',T,'AUTH_REQUIRED',0)
];
const fixture=()=>({schema:QL517_AUDIT_SCHEMA,tableFacts,scenarioResults,
 productionSourceSha:'c'.repeat(40),activeGrantCount:2,
 genuineWitnessesProvided:true,now});
test('QL517 consistent fixture checks never certify original user sessions',()=>{
 const r=ql517ReviewTenantRoleMatrix(fixture());
 assert.equal(r.state,'QL517_RLS_METADATA_AND_FIXTURE_MATRIX_FIELD_HOLD',
  JSON.stringify(r));
 assert.equal(r.inspectedTableCount,4);
 assert.equal(r.fixtureRoleScenarioCount,7);
 assert.equal(r.fixtureOperatorAuditorAndDenialCasesPassed,true);
 assert.equal(r.authenticatedStaffSessionWitnessed,false);
 assert.equal(r.originalTenantGrantWitnessed,false);
 assert.equal(r.crossTenantDenialWitnessed,false);
 assert.equal(r.realBrowserJourneyVerified,false);
 assert.equal(r.fieldCertified,false);
 assert.equal(r.writesPerformed,false);
 assert.equal(r.receiverStarted,false);
 assert.equal(r.customerMessageSent,false);
});
test('QL517 actual zero active tenant grants cannot claim staff journey',()=>{
 const r=ql517ReviewTenantRoleMatrix({...fixture(),activeGrantCount:0});
 assert.equal(r.state,'HOLD');
 assert.equal(r.reason,'QL517_NO_ACTIVE_ORIGINAL_GRANTS_READY_JOURNEYS_UNPROVABLE');
});
test('QL517 invalid RLS, permissions and missing ledger table deny',()=>{
 for(const patch of [
  {rlsEnabled:false},{forceRls:false},{policyCount:0},
  {anonCanSelectAnyColumn:true},{authenticatedCanSelectSomeColumns:false},
  {anonCanWrite:true},{authenticatedCanWrite:true}
 ]){
  const rows=tableFacts.map((x,i)=>i===0?{...x,...patch}:x);
  const r=ql517ReviewTenantRoleMatrix({...fixture(),tableFacts:rows});
  assert.equal(r.state,'HOLD',Object.keys(patch).join(','));
 }
 for(const rows of [tableFacts.slice(0,3),
  [...tableFacts.slice(0,3),tableFacts[0]]]){
  assert.equal(ql517ReviewTenantRoleMatrix({...fixture(),tableFacts:rows}).state,'HOLD');
 }
});
test('QL517 role escalation and tenant visibility are denied in fixture matrix',()=>{
 const patches=[
  {observedResult:'READY',observedRows:1},
  {observedResult:'NO_GRANT',observedRows:1},
  {fixtureOnly:false},{role:'admin'},
  {observedAtMs:now-900000},
  {sessionKind:'PERMANENT_SIGNED_IN',grantStatus:'REVOKED',observedResult:'READY'},
  {requestedSourceApp:'random-company'}
 ];
 for(const patch of patches){
  const rows=scenarioResults.map((x,i)=>i===2?{...x,...patch}:x);
  const r=ql517ReviewTenantRoleMatrix({...fixture(),scenarioResults:rows});
  assert.equal(r.state,'HOLD',Object.keys(patch).join(','));
 }
});
test('QL517 operator, auditor, unsigned, revoked and expired cases are all required',()=>{
 for(const remove of [0,1,4,5,6]){
  const rows=scenarioResults.filter((_,i)=>i!==remove);
  const r=ql517ReviewTenantRoleMatrix({...fixture(),scenarioResults:rows});
  assert.equal(r.state,'HOLD',String(remove));
 }
});
test('QL517 duplicate test case, wrong SHA or untrusted matrix held without writes',()=>{
 for(const patch of [
  {productionSourceSha:'wrong'},{schema:'wrong'},
  {activeGrantCount:-1},
  {scenarioResults:[...scenarioResults,scenarioResults[0]]},
  {scenarioResults:[]},{tableFacts:null}
 ]){
  const r=ql517ReviewTenantRoleMatrix({...fixture(),...patch});
  assert.equal(r.state,'HOLD');
  assert.equal(r.writesPerformed,false);
  assert.equal(r.customerMessageSent,false);
 }
});
