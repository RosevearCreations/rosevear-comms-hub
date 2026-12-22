import {ql543DraftReply} from './ql543-source-grounded-drafting.mjs';
import {ql544ReviewDecision} from './ql544-customer-decision-tracking.mjs';

const flags={canSend:false,orderWrites:false,financialWrites:false,fieldCertified:false};
const hold=reason=>({...flags,state:'HOLD',reason});

// An operator reviews reply wording. The customer decides on the source offer,
// never on the wording. Both require the same conversation and work revision.
export async function ql576ReviewOffer(input={}){
 try{
  const {now=Date.now,readCurrent,authorizeDisclosure,selectTone,reviewDraft,readDecision}=input;
  const {scope,policy,grant,request,decisionPolicy,reviewPolicy}=structuredClone({
   scope:input.scope,policy:input.policy,grant:input.grant,request:input.request,
   decisionPolicy:input.decisionPolicy,reviewPolicy:input.reviewPolicy
  });
  const start=now();
  if(!Number.isSafeInteger(start)||new Set([policy.accessPin,policy.sourcePin,
     decisionPolicy.pin,reviewPolicy.pin]).size!==4)return hold('INDEPENDENT_REVIEW_REQUIRED');
  const {threadRef,workRef,workVersion}=request;
  const safe=fn=>async data=>structuredClone(await fn(structuredClone(data)));
  const args={scope,policy,grant,readCurrent:safe(readCurrent),now};
  const reviewed=await ql543DraftReply({...args,request:{threadRef,workRef,workVersion},
   reviewPolicy,authorizeDisclosure:safe(authorizeDisclosure),selectTone:safe(selectTone),
   reviewDraft:safe(reviewDraft)});
  if(reviewed.state!=='HUMAN_REVIEWED_DRAFT_ONLY')return hold('REVIEW_REQUIRED');
  const decision=await ql544ReviewDecision({...args,request,decisionPolicy,readDecision:safe(readDecision)});
  const end=now();
  if(!Number.isSafeInteger(end)||end<start||decision.state!=='SOURCE_COMMITTED_DECISION_CLAIM'||
     end>=Math.min(reviewed.expiresAtMs,decision.expiresAtMs)||
     decision.sourceRevision!==reviewed.draft.citations[0].sourceRevision)
    return hold('CURRENT_SOURCE_RECEIPT_REQUIRED');
  return {...flags,state:'REVIEWED_REPLY_AND_SOURCE_DECISION',text:reviewed.draft.text,
   draftDigest:reviewed.draftDigest,reviewEvidenceDigest:reviewed.reviewEvidenceDigest,
   workRef,workVersion,threadRef,offerRef:decision.offerRef,offerVersion:decision.offerVersion,
   decision:decision.sourceDecisionClaim,decisionDigest:decision.decisionDigest,
   receiptRef:decision.receiptRef,sourceEvidenceDigest:decision.sourceEvidenceDigest,
   expiresAtMs:Math.min(reviewed.expiresAtMs,decision.expiresAtMs)};
 }catch{return hold('PRIVATE_REVIEW_UNAVAILABLE')}
}
