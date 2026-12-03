/** QL533 metadata-only review. This does not verify a signature or activate
 * a provider. Inputs must be obtained from independent source readbacks. */
const SHA=/^[a-f0-9]{40}$/;
const H=/^[a-f0-9]{64}$/;
const ID=/^[a-zA-Z0-9_-]{8,96}$/;
const roles=new Set(['operator','auditor','guest','staff','customer','owner','crew','detailer','maker']);
const apps=new Set(['icamp','yw','devilndove','rosiedazzlers','rosevear-comms-hub','rosevear-ai-hub','ai-data-platform']);
export function ql533ReviewReleaseJourney({release,observation,expectedScope,now=Date.now()}={}){
 const blockers=[];
 if(!release||!SHA.test(release.mainSha??'')||release.ciSha!==release.mainSha||
  release.ciConclusion!=='success')blockers.push('EXACT_MAIN_CI_REQUIRED');
 if(!release||!SHA.test(release.mainSha??'')||release.deployedSha!==release.mainSha||
  release.providerStatus!=='READY'||!ID.test(release.providerEvidenceId??'')||
  !Number.isSafeInteger(release.providerObservedAtMs)||release.providerObservedAtMs>now||
  now-release.providerObservedAtMs>300000)blockers.push('FRESH_EXACT_PROVIDER_READBACK_REQUIRED');
 if(!expectedScope||!apps.has(expectedScope.sourceApp)||!H.test(expectedScope.tenantDigest??'')||
  !ID.test(expectedScope.journeyId??'')||!roles.has(expectedScope.role)||
  !observation||!['sourceApp','tenantDigest','journeyId','role'].every(k=>observation[k]===expectedScope[k])||
  !release||!SHA.test(release.mainSha??'')||observation.sourceSha!==release.mainSha||
  !['PHYSICAL_DEVICE','EMULATED_DEVICE'].includes(observation.deviceKind)||
  !ID.test(observation.evidenceId??'')||!Number.isSafeInteger(observation.observedAtMs)||
  observation.observedAtMs>now||observation.observedAtMs<(release?.providerObservedAtMs??Infinity)||
  !['PASS','FAIL','UNVERIFIED'].includes(observation.outcome)||
  observation.fixture!==false)blockers.push('SCOPED_NONFIXTURE_JOURNEY_REQUIRED');
 else if(observation.outcome!=='PASS')blockers.push('JOURNEY_NOT_PASSED');
 if(!Number.isSafeInteger(now)||now<=0)blockers.push('INVALID_CLOCK');
 return {state:blockers.length?'HOLD':'CORRELATED_READBACK_REVIEW_ONLY',blockers,
  fieldCertified:false,operationalAckVerified:false,canDeleteBranch:false,canSend:false};
}
