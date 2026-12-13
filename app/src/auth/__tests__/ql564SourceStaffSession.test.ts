import {describe,it,expect,vi} from 'vitest';
import {ql564ReadSourceStaffSession} from '../ql564SourceStaffSession';
const scope={sourceApp:'icamp',tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64)};
const expiry=()=>new Date(Date.now()+60000).toISOString();
function client(role='operator',legacyRole='operator'){
 const member={source_app:scope.sourceApp,tenant_digest:scope.tenantDigest,brand_digest:scope.brandDigest,user_id:'user',access_role:role,active:true,expires_at:expiry()};
 const grant={source_app:scope.sourceApp,tenant_digest:scope.tenantDigest,access_role:legacyRole,expires_at:expiry()};
 const responses:Record<string,any>={ql564_source_staff_memberships:[member],ql503_tenant_read_grants:[grant]};
 const auth={getUser:vi.fn(async()=>({data:{user:{id:'user',is_anonymous:false}}}))};
 const from=vi.fn((name:string)=>{const query={select:vi.fn(()=>query),eq:vi.fn(()=>query),gt:vi.fn(()=>query),limit:vi.fn(async()=>({data:responses[name]}))};return query});
 return {api:{auth,from},responses};
}
describe('QL564 source session read facade',()=>{
 it('requires both roles and intersects them at least privilege',async()=>{
  for(const [a,b,role] of [['operator','operator','operator'],['auditor','operator','auditor'],['operator','auditor','auditor']]){
   const f=client(a,b);const r=await ql564ReadSourceStaffSession(f.api,scope);expect(r.state).toBe('SCOPED_SESSION_READ_ONLY');expect(r.role).toBe(role);expect(r.canAcknowledge).toBe(false);expect(r.canSend).toBe(false);
  }
 });
 it('denies missing membership, admin assertion, foreign scope and missing existing grant',async()=>{
  for(const mutate of [(f:ReturnType<typeof client>)=>{f.responses.ql564_source_staff_memberships=[]},(f:ReturnType<typeof client>)=>{f.responses.ql564_source_staff_memberships[0].access_role='admin'},(f:ReturnType<typeof client>)=>{f.responses.ql564_source_staff_memberships[0].tenant_digest='0'.repeat(64)},(f:ReturnType<typeof client>)=>{f.responses.ql503_tenant_read_grants=[]}]){
   const f=client();mutate(f);expect((await ql564ReadSourceStaffSession(f.api,scope)).state).toBe('DENIED');
  }
  const f=client();f.api.auth.getUser.mockResolvedValue({data:{user:{id:'user',is_anonymous:true}}});expect((await ql564ReadSourceStaffSession(f.api,scope)).state).toBe('DENIED');expect(f.api.from).not.toHaveBeenCalled();
 });
});
