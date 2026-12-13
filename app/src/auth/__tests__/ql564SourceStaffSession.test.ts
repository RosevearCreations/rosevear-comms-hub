import {describe,it,expect} from 'vitest';
import {ql564ReviewSourceStaffSession} from '../ql564SourceStaffSession';
const scope={sourceApp:'icamp',tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64)};
const now=100000,expiry=new Date(now+60000).toISOString();
const session={userId:'user',verified:true,anonymous:false};
const member={source_app:scope.sourceApp,tenant_digest:scope.tenantDigest,brand_digest:scope.brandDigest,user_id:'user',access_role:'operator',active:true,expires_at:expiry};
const grant={source_app:scope.sourceApp,tenant_digest:scope.tenantDigest,access_role:'operator',expires_at:expiry};
describe('QL564 role display projection only',()=>{
 it('intersects source and Comms roles without authorizing writes',()=>{
  for(const [a,b,role] of [['operator','operator','operator'],['auditor','operator','auditor'],['operator','auditor','auditor']]){
   const r=ql564ReviewSourceStaffSession(scope,session,[{...member,access_role:a}],[{...grant,access_role:b}],now);
   expect(r.state).toBe('SCOPED_SESSION_DISPLAY_ONLY');expect(r.role).toBe(role);expect(r.canSend).toBe(false);expect(r.canAcknowledge).toBe(false);
  }
 });
 it('denies anonymous, unverified, missing, foreign, expired and elevated roles',()=>{
  for(const s of [null,{...session,anonymous:true},{...session,verified:false}])expect(ql564ReviewSourceStaffSession(scope,s,[member],[grant],now).state).toBe('DENIED');
  for(const m of [{...member,access_role:'admin'},{...member,tenant_digest:'0'.repeat(64)},{...member,expires_at:new Date(now).toISOString()},{...member,active:false}])expect(ql564ReviewSourceStaffSession(scope,session,[m],[grant],now).state).toBe('DENIED');
  expect(ql564ReviewSourceStaffSession(scope,session,[],[grant],now).state).toBe('DENIED');
  expect(ql564ReviewSourceStaffSession(scope,session,[member],[],now).state).toBe('DENIED');
 });
});
