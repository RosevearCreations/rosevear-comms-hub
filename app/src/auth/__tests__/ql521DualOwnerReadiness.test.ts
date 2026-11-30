import {describe,expect,it} from 'vitest';
import {ql521DualOwnerReadiness} from '../ql521DualOwnerReadiness';
import type {OwnerProgress} from '../ql370OwnerProgress';
const now=Date.parse('2026-11-30T15:00:00Z');
const pending=(role:'source'|'master'='source'):OwnerProgress=>({
 state:'ORIGINAL_OWNER_PROGRESS_READ_ONLY',organizationId:'rosevear-creations',ownerRole:role,
 sessionAal2Verified:true,ownerMembershipActive:false,
 organizationEnrollmentState:'PENDING_VERIFIED_AUTH_USERS',activeOwnerMemberships:0,
 ownAttestation:{state:'NOT_RECORDED',expiresAt:null},
 peerAttestation:{state:'NOT_RECORDED',expiresAt:null},
 offlineApprovalState:'NOT_OBSERVABLE_UNTIL_FINAL_SIGNED_SUBMISSION',
 audit:{activationRecorded:false,activationAt:null,verifiedActivationEvents:0,lastVerifiedEventAt:null},
 heldApplicationShells:6,totalApplicationShells:6,connectionsState:'DISCONNECTED / HOLD',
 privateTestAuthorized:false,snapshotAt:new Date(now).toISOString()
});
describe('QL-521 dual-owner evidence without invented activation',()=>{
 it('requires current AAL2 and protected readback, not a mere project-wide MFA switch',()=>{
  const a=ql521DualOwnerReadiness({role:'source',aal2:false,enrolled:false,progress:pending(),nowMs:now});
  expect(a.state).toBe('MFA_REQUIRED');expect(a.canActivateConnections).toBe(false);
  const b=ql521DualOwnerReadiness({role:'source',aal2:true,enrolled:false,progress:null,nowMs:now});
  expect(b.state).toBe('READBACK_REQUIRED');expect(b.steps[3].state).toBe('UNVERIFIED');
 });
 it('shows two independent owners and no false peer AAL2 claim',()=>{
  const r=ql521DualOwnerReadiness({role:'source',aal2:true,enrolled:false,progress:pending(),nowMs:now});
  expect(r.state).toBe('PENDING_ENROLLMENT');expect(r.person).toBe('Ree');expect(r.peer).toBe('Jack');
  expect(r.steps[3].label).toContain('Jack');expect(r.steps[3].state).toBe('PENDING');
  expect(r.canEnterCustomerOperations).toBe(false);
 });
 it('rejects cross-role, stale and drifted snapshots',()=>{
  for(const progress of [{...pending(),'ownerRole':'master' as const},
    {...pending(),snapshotAt:new Date(now-180000).toISOString()},
    {...pending(),heldApplicationShells:5}]){
    const r=ql521DualOwnerReadiness({role:'source',aal2:true,enrolled:false,progress,nowMs:now});
    expect(['READBACK_REQUIRED','STOP_REVIEW']).toContain(r.state);
    expect(r.steps[3].state).not.toBe('VERIFIED');
  }
 });
 it('records genuine two-owner evidence but never unlocks customer operations',()=>{
  const p={...pending('master'),ownerMembershipActive:true,
    organizationEnrollmentState:'VERIFIED' as const,activeOwnerMemberships:2,
    audit:{activationRecorded:true,activationAt:new Date(now).toISOString(),
      verifiedActivationEvents:1,lastVerifiedEventAt:new Date(now).toISOString()}};
  const r=ql521DualOwnerReadiness({role:'master',aal2:true,enrolled:true,progress:p,nowMs:now});
  expect(r.state).toBe('RECORDED_HELD');expect(r.peer).toBe('Ree');
  expect(r.steps[4].state).toBe('VERIFIED');expect(r.canActivateConnections).toBe(false);
 });
});
