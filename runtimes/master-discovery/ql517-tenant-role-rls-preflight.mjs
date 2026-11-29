/**
 * QL-517 — private, read-only role and tenant RLS acceptance preflight.
 * Input is an externally collected pg_catalog metadata projection and
 * separately witnessed browser-session results. CI/mocks never certify live
 * original staff access. No authentication, keys, SQL, network or writes here.
 */
import {createHash} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
export const QL517_AUDIT_SCHEMA='rosevear.comms.ql517.tenant-role-rls-preflight.v1';
const HEX=/^[a-f0-9]{64}$/;
const TABLES=['ql503_tenant_read_grants','ql503_delivery_messages',
 'ql503_delivery_evidence','ql505_receipt_exceptions'];
const ROLES=new Set(['operator','auditor']);
const hold=(reason)=>({build:'QL-517',state:'HOLD',reason,
 fieldCertified:false,authenticatedStaffSessionWitnessed:false,
 originalTenantGrantWitnessed:false,realBrowserJourneyVerified:false,
 crossTenantDenialWitnessed:false,liveProviderConnected:false,
 writesPerformed:false,receiverStarted:false,customerMessageSent:false});
const exact=(v,fields)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const FACT=['tableName','rlsEnabled','forceRls','policyCount',
 'anonCanSelectAnyColumn','authenticatedCanSelectSomeColumns',
 'anonCanWrite','authenticatedCanWrite'];
const CASE=['caseId','sourceApp','tenantDigest','role','sessionKind',
 'grantStatus','requestedSourceApp','requestedTenantDigest',
 'observedResult','observedRows','observedAtMs','fixtureOnly'];
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
function checkCase(row,now){
 if(!exact(row,CASE)||!/^case_[A-Za-z0-9_-]{4,70}$/.test(row.caseId??'')||
  !APPS.includes(row.sourceApp)||!HEX.test(row.tenantDigest??'')||
  !(row.role===null||ROLES.has(row.role))||
  !APPS.includes(row.requestedSourceApp)||
  !HEX.test(row.requestedTenantDigest??'')||
  !['PERMANENT_SIGNED_IN','ANONYMOUS','EXPIRED_SESSION','NO_SESSION'].includes(row.sessionKind)||
  !['ACTIVE','EXPIRED','REVOKED','NONE'].includes(row.grantStatus)||
  !['READY','DENIED','NO_GRANT','AUTH_REQUIRED'].includes(row.observedResult)||
  !Number.isSafeInteger(row.observedRows)||row.observedRows<0||
  row.observedRows>100||
  !Number.isSafeInteger(row.observedAtMs)||
  row.observedAtMs>now||now-row.observedAtMs>300000||
  row.fixtureOnly!==true)return false;
 const same=row.sourceApp===row.requestedSourceApp&&
  row.tenantDigest===row.requestedTenantDigest;
 const authorized=row.sessionKind==='PERMANENT_SIGNED_IN'&&
  row.grantStatus==='ACTIVE'&&ROLES.has(row.role)&&same;
 return authorized?
  row.observedResult==='READY':
  row.observedResult!=='READY'&&row.observedRows===0;
}
export function ql517ReviewTenantRoleMatrix({
 schema=QL517_AUDIT_SCHEMA,tableFacts,scenarioResults,
 productionSourceSha,activeGrantCount=0,
 genuineWitnessesProvided=false,now=Date.now()
}={}){
 if(schema!==QL517_AUDIT_SCHEMA||
  !/^[a-f0-9]{40}$/.test(productionSourceSha??'')||
  !Array.isArray(tableFacts)||tableFacts.length!==4||
  !Array.isArray(scenarioResults)||
  scenarioResults.length<4||scenarioResults.length>64||
  !Number.isSafeInteger(activeGrantCount)||activeGrantCount<0||
  !Number.isSafeInteger(now))
  return hold('QL517_EXACT_RLS_METADATA_AND_SOURCE_REQUIRED');
 const byName=new Map();
 for(const row of tableFacts){
  if(!exact(row,FACT)||!TABLES.includes(row.tableName)||
   byName.has(row.tableName)||
   row.rlsEnabled!==true||row.forceRls!==true||
   !Number.isSafeInteger(row.policyCount)||row.policyCount<1||
   row.anonCanSelectAnyColumn!==false||
   row.authenticatedCanSelectSomeColumns!==true||
   row.anonCanWrite!==false||row.authenticatedCanWrite!==false)
   return hold('QL517_MISSING_RLS_OR_UNSAFE_GRANTS');
  byName.set(row.tableName,row);
 }
 if(activeGrantCount===0)return hold('QL517_NO_ACTIVE_ORIGINAL_GRANTS_READY_JOURNEYS_UNPROVABLE');
 const ids=new Set(),seenTypes=new Set();
 for(const row of scenarioResults){
  if(!checkCase(row,now)||ids.has(row.caseId))
   return hold('QL517_ROLE_TENANT_MATRIX_ROW_INVALID');
  ids.add(row.caseId);
  if(row.sessionKind==='PERMANENT_SIGNED_IN'&&
   row.grantStatus==='ACTIVE'&&row.role==='operator'&&
   row.sourceApp===row.requestedSourceApp&&
   row.tenantDigest===row.requestedTenantDigest)seenTypes.add('operator');
  if(row.sessionKind==='PERMANENT_SIGNED_IN'&&
   row.grantStatus==='ACTIVE'&&row.role==='auditor'&&
   row.sourceApp===row.requestedSourceApp&&
   row.tenantDigest===row.requestedTenantDigest)seenTypes.add('auditor');
  if(row.requestedTenantDigest!==row.tenantDigest||
   row.requestedSourceApp!==row.sourceApp)seenTypes.add('foreign');
  if(row.sessionKind==='ANONYMOUS'||row.sessionKind==='NO_SESSION')seenTypes.add('unsigned');
  if(row.grantStatus==='REVOKED')seenTypes.add('revoked');
  if(row.grantStatus==='EXPIRED'||row.sessionKind==='EXPIRED_SESSION')seenTypes.add('expired');
 }
 if(['operator','auditor','foreign','unsigned','revoked','expired'].some(x=>!seenTypes.has(x)))
  return hold('QL517_REQUIRED_ROLE_DENIAL_JOURNEYS_MISSING');
 const factsDigest=createHash('sha256').update(canonicalize(
  [...tableFacts].sort((a,b)=>a.tableName.localeCompare(b.tableName)))).digest('hex');
 const scenariosDigest=createHash('sha256').update(canonicalize(
  [...scenarioResults].sort((a,b)=>a.caseId.localeCompare(b.caseId)))).digest('hex');
 return {build:'QL-517',state:'QL517_RLS_METADATA_AND_FIXTURE_MATRIX_FIELD_HOLD',
  tableFactsDigest:factsDigest,scenarioDigest:scenariosDigest,
  inspectedTableCount:TABLES.length,
  fixtureRoleScenarioCount:scenarioResults.length,
  recordedActiveGrantCountClaim:activeGrantCount,
  reportRequestedGenuineWitnesses:genuineWitnessesProvided===true,
  tablesRlsAndReadOnlyClaimsConsistent:true,
  fixtureOperatorAuditorAndDenialCasesPassed:true,
  authenticatedStaffSessionWitnessed:false,
  originalTenantGrantWitnessed:false,
  realBrowserJourneyVerified:false,
  crossTenantDenialWitnessed:false,
  originalIdentityAndProviderFieldCertified:false,
  fieldCertified:false,liveProviderConnected:false,
  writesPerformed:false,receiverStarted:false,customerMessageSent:false,
  note:'Fixture matrix and externally supplied catalog metadata are NOT real signed-in staff or guest sessions.'};
}
