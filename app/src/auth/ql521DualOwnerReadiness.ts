import {ownerEntryTruth,type OwnerEntryRole} from './ql374OwnerEntry';
import type {OwnerProgress,ProgressAttestationState} from './ql370OwnerProgress';

export type Ql521Step = {label:string;state:'VERIFIED'|'PENDING'|'UNVERIFIED'|'STOP';description:string};
export type Ql521Readiness = {
  role:OwnerEntryRole; person:'Ree'|'Jack'; peer:'Ree'|'Jack';
  state:'MFA_REQUIRED'|'READBACK_REQUIRED'|'STOP_REVIEW'|'PENDING_ENROLLMENT'|'RECORDED_HELD';
  steps:readonly Ql521Step[];
  canEnterCustomerOperations:false;
  canActivateConnections:false;
  serverSnapshotAt:string|null;
};

function attestation(state:ProgressAttestationState):Ql521Step['state']{
  return state==='CURRENT'?'VERIFIED':state==='NOT_RECORDED'?'PENDING':'STOP';
}

/** QL-521: explain two distinct owner sessions; only a fresh, matching, protected
 * server readback can substantiate a claim. This does NOT authenticate the peer
 * in the current browser, enroll a factor or perform an owner activation. */
export function ql521DualOwnerReadiness(input:{
  role:OwnerEntryRole;aal2:boolean;enrolled:boolean;progress:OwnerProgress|null;nowMs:number;
}):Ql521Readiness {
  const {role,aal2,enrolled,progress,nowMs}=input;
  const truth=ownerEntryTruth(input);
  const person=role==='source'?'Ree':'Jack';
  const peer=role==='source'?'Jack':'Ree';
  const fresh=truth.held&&Boolean(progress)&&truth.state!=='STOP_REVIEW';
  const complete=truth.state==='MEMBERSHIP_VERIFIED_HOLD' && enrolled;
  const state:Ql521Readiness['state']=truth.state==='MFA_REQUIRED'?'MFA_REQUIRED':
    truth.state==='STOP_REVIEW'?'STOP_REVIEW':
    !fresh?'READBACK_REQUIRED':complete?'RECORDED_HELD':'PENDING_ENROLLMENT';
  const unknown:Ql521Step['state']=state==='STOP_REVIEW'?'STOP':'UNVERIFIED';
  return {
    role,person,peer,state,serverSnapshotAt:fresh?progress!.snapshotAt:null,
    canEnterCustomerOperations:false,canActivateConnections:false,
    steps:[
      {label:person+' personal MFA session',
       state:aal2?'VERIFIED':'PENDING',
       description:aal2?'Current owner browser completed AAL2; this does not establish the other owner.':'Complete this account’s own authenticator challenge.'},
      {label:'Fresh protected owner readback',
       state:fresh?'VERIFIED':unknown,
       description:fresh?'Owner role and HOLD state match the protected server snapshot.':'Readback missing, stale, wrong role or inconsistent. Do not infer approval.'},
      {label:person+' original intent attestation',
       state:fresh?attestation(progress!.ownAttestation.state):unknown,
       description:'Only the protected server can confirm a fresh attestation for the exact original intent.'},
      {label:peer+' independent original intent attestation',
       state:fresh?attestation(progress!.peerAttestation.state):unknown,
       description:'The peer must separately sign in, complete AAL2 and attest the same intent.'},
      {label:'Both signed owner memberships',
       state:complete?'VERIFIED':state==='STOP_REVIEW'?'STOP':'PENDING',
       description:complete?'Two memberships are recorded, but all application connections remain held.':'Two signed original-device decisions and the server’s one-time activation record are still required.'}
    ]
  };
}
