/**
 * QL-510 — reversible, supervised Comms worker lifecycle CONTRACT ONLY.
 * Never installs, starts/stops a service, changes an account, or enables receiver.
 * No Windows/network calls. Original-host observations remain untrusted claims.
 */
import {createHash} from 'node:crypto';
import {canonicalize} from './manifest.mjs';
export const QL510_PLAN_SCHEMA='rosevear.comms.ql510.supervised-worker-install-rollback.v1';
const HEX40=/^[a-f0-9]{40}$/;
const SERVICE='Rosevear-CommsHub';
const safeInventory=i=>!!i&&typeof i==='object'&&!Array.isArray(i)&&
 i.build==='QL-509'&&i.state==='LOCAL_INVENTORY_ONLY_FIELD_HOLD'&&
 i.serviceCandidate===SERVICE&&
 i.originalHostNameMatched===true&&
 i.fieldCertified===false&&i.serviceChanged===false&&
 i.serviceStarted===false&&i.receiverStarted===false&&
 i.customerMessageSent===false;
const frozenSteps=Object.freeze([
 {id:'CAPTURE',actor:'ORIGINAL_OWNER_AND_INDEPENDENT_REVIEWER',
  purpose:'Confirm original device, exact source/main SHA, service identity, current process and startup; record redacted immutable snapshot before changes',
  requires:'Independent physical and service-identity evidence; no changes'},
 {id:'PRESERVE',actor:'ORIGINAL_OWNER',
  purpose:'Preserve local source edits, existing service config/account ACL, startup policy, runtime/receipt journals, keys and backups in private protected storage',
  requires:'Readable independently reviewed backup plus verified rollback checkpoint'},
 {id:'APPROVE',actor:'ORIGINAL_OWNER_AND_INDEPENDENT_REVIEWER',
  purpose:'Separately authorize exact Comms-only service artifact, allowed service identity, operator/session, maintenance window and rollback disposition',
  requires:'Written approval for named executable digest and one supervised step; no blanket startup approval'},
 {id:'STAGE',actor:'AUTHORIZED_ONSITE_OPERATOR',
  purpose:'Only in a future separately approved field procedure: stage isolated Comms worker without touching existing service or QL-340C; checkpoint before each action',
  requires:'Service not present or explicitly approved non-destructive migration; do not take over an occupied identity'},
 {id:'OBSERVE',actor:'INDEPENDENT_REVIEWER',
  purpose:'Inspect source to installed binary match, service account custody, exact startup behavior, process identity and read-only logs without sending a message',
  requires:'Independent observed evidence; candidate PID/name alone cannot pass'},
 {id:'ROLLBACK_REVIEW',actor:'ORIGINAL_OWNER_AND_INDEPENDENT_REVIEWER',
  purpose:'For a failed stage, stop future steps, preserve evidence and manually restore original settings/data using the verified checkpoint in a separately approved procedure',
  requires:'Original backup verified, pre-change service state known, restore owner authorized; no automatic rollback'},
 {id:'CLOSE',actor:'INDEPENDENT_REVIEWER',
  purpose:'Compare pre/post snapshots, record exceptions and preserve QL-340C receiver OFF/UNKNOWN and zero customer sends',
  requires:'Independent witness and fresh readback; otherwise FIELD_HOLD'}
]);
const hold={state:'FIELD_HOLD_DRY_RUN_ONLY',codeProductionIsNotFieldCertification:true,
 installExecuted:false,rollbackExecuted:false,serviceStarted:false,
 serviceStopped:false,serviceChanged:false,receiverStarted:false,
 customerMessageSent:false,sendAuthorized:false,autoStartAuthorized:false,
 privateKeysRead:false,networkContacted:false,
 fieldCertified:false,physicalHostAttested:false,independentWitnessRecorded:false,
 providerDeliveryObserved:false};
/**
 * A complete plan is still only informational, never field authority.
 * It MUST NOT accept untrusted service presence or owner booleans as
 * permission to issue Windows service commands.
 */
export function ql510PlanWorkerLifecycle({inventory,
 expectedProductionSha=null,checkpointBackedUp=false}={}){
 const known=safeInventory(inventory);
 const candidate=known?inventory.serviceQueryState:'UNKNOWN';
 const policy=known?inventory.serviceStartupPolicy:'UNKNOWN';
 const clean=known&&inventory.localRepositoryClean===true;
 const approvedSource=known&&inventory.repositoryOriginRecognized===true&&
  inventory.mainBranchObserved===true&&clean&&
  typeof inventory.localSourceCommit==='string'&&HEX40.test(inventory.localSourceCommit);
 const exactSource=approvedSource&&typeof expectedProductionSha==='string'&&
  HEX40.test(expectedProductionSha)&&
  inventory.localSourceCommit===expectedProductionSha;
 const query=known&&inventory.serviceQuerySucceeded===true;
 const config=known&&inventory.serviceConfigSucceeded===true;
 const present=!!(query&&config&&inventory.serviceImagePresent===true&&
  ['RUNNING','STOPPED'].includes(candidate)&&
  ['DEMAND_START','DISABLED','AUTO_START','BOOT_START','SYSTEM_START'].includes(policy));
 const unsafeBoot=['AUTO_START','BOOT_START','SYSTEM_START'].includes(policy);
 const classification=!known?'INVALID_OR_UNAVAILABLE_ORIGINAL_HOST_INVENTORY':
  !approvedSource?'SOURCE_TREE_OR_MAIN_UNVERIFIED':
  !exactSource?'EXACT_MAIN_RELEASE_SHA_NOT_INDEPENDENTLY_MATCHED':
  present?'PRESERVE_EXISTING_SERVICE_NO_REINSTALL':
  !query||!config?'SERVICE_PRESENCE_UNRESOLVED':
  'UNKNOWN_SERVICE_NO_INSTALL';
 const blockers=[
  ...(!known?['QL509_ORIGINAL_READ_ONLY_INVENTORY_REQUIRED']:[]),
  ...(!approvedSource?['EXPECTED_CLEAN_COMMS_MAIN_SOURCE_REQUIRED']:[]),
  ...(!exactSource?['EXACT_PRODUCTION_SHA_COMPARISON_MISSING']:[]),
  ...(!query||!config?['SERVICE_QUERY_OR_CONFIG_NOT_VERIFIED']:[]),
  ...(unsafeBoot?['EXISTING_STARTUP_POLICY_REQUIRES_INDEPENDENT_REVIEW']:[]),
  ...(present?['EXISTING_SERVICE_MUST_BE_PRESERVED_NOT_REPLACED']:[]),
  ...(!checkpointBackedUp?['ORIGINAL_BACKUP_NOT_INDEPENDENTLY_VERIFIED']:[]),
  'ORIGINAL_DEVICE_AND_SERVICE_IDENTITY_NOT_PHYSICALLY_ATTESTED',
  'INDEPENDENT_OWNER_AND_REVIEWER_APPROVAL_MISSING',
  'NO_LIVE_PROVIDER_OR_RECEIVER_AUTHORITY'
 ];
 const checkpoint={
  observedServiceName:SERVICE,
  serviceState:present?candidate:'UNKNOWN',
  processId:present&&candidate==='RUNNING'&&
   Number.isSafeInteger(inventory.serviceProcessId)&&inventory.serviceProcessId>0?
   inventory.serviceProcessId:null,
  existingStartupPolicy:present?policy:'UNKNOWN',
  existingBinaryPathPresent:present,
  localGitSha:approvedSource?inventory.localSourceCommit:null,
  localWorktreeClean:clean,
  exactProductionCommitMatched:!!exactSource,
  offlineBackupVerificationClaimProvided:checkpointBackedUp===true,
  originalServiceAccount:'NOT_EXPORTED_OR_ATTESTED',
  originalReceiverState:'NOT_ATTESTED'
 };
 const planBody={schema:QL510_PLAN_SCHEMA,build:'QL-510',
  serviceCandidate:SERVICE,classification,
  checkpoint,phases:frozenSteps,blockers,
  futureActivationGate:'SEPARATE_ONSITE_OWNER_AND_INDEPENDENT_REVIEWER_AUTHORITY',
  rollbackGate:'NO_AUTOMATED_ROLLBACK_OR_SERVICE_CHANGES'};
 return {...hold,...planBody,
  planSha256:createHash('sha256').update(canonicalize(planBody)).digest('hex'),
  note:'Informational reversible plan only; no installation or host certification.'};
}
