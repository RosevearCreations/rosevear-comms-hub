/** Browser read facade for the QL564 membership projection after verified
 * deployment. Server Auth and database RLS are authoritative, never UI roles.
 * Does not replace existing QL503 UI until migration and enrollment verified.
 */
type Client={auth:{getUser:()=>Promise<{data:{user:null|{id:string;is_anonymous?:boolean}};error?:unknown}>};from:(table:string)=>any};
const H=/^[a-f0-9]{64}$/;
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const denied=(reason:string)=>({state:'DENIED' as const,reason,role:null,canSend:false,canAcknowledge:false,serverWrites:false});
export async function ql564ReadSourceStaffSession(client:Client|null,scope:{sourceApp:string;tenantDigest:string;brandDigest:string}){
 if(!client||!APPS.includes(scope.sourceApp)||!H.test(scope.tenantDigest)||!H.test(scope.brandDigest))return denied('EXACT_SCOPE_REQUIRED');
 try{
  const {data,error}=await client.auth.getUser();const user=data?.user;
  if(error||!user?.id||user.is_anonymous!==false)return denied('PERMANENT_AUTH_REQUIRED');
  const result=await client.from('ql564_source_staff_memberships').select('source_app,tenant_digest,brand_digest,user_id,access_role,expires_at,active')
   .eq('user_id',user.id).eq('source_app',scope.sourceApp).eq('tenant_digest',scope.tenantDigest).eq('brand_digest',scope.brandDigest)
   .eq('active',true).gt('expires_at',new Date().toISOString()).limit(2);
  if(result.error||!Array.isArray(result.data)||result.data.length!==1)return denied('SOURCE_MEMBERSHIP_REQUIRED');
  const m=result.data[0];
  if(!m||m.user_id!==user.id||m.source_app!==scope.sourceApp||m.tenant_digest!==scope.tenantDigest||m.brand_digest!==scope.brandDigest||m.active!==true||!['operator','auditor'].includes(m.access_role)||typeof m.expires_at!=='string'||!Number.isFinite(Date.parse(m.expires_at))||Date.parse(m.expires_at)<=Date.now())return denied('SOURCE_MEMBERSHIP_SCOPE_DENIED');
  // The existing independently granted Comms access is still required.
  const legacy=await client.from('ql503_tenant_read_grants').select('source_app,tenant_digest,access_role,expires_at')
   .eq('user_id',user.id).eq('source_app',scope.sourceApp).eq('tenant_digest',scope.tenantDigest).eq('active',true).gt('expires_at',new Date().toISOString()).limit(2);
  if(legacy.error||!Array.isArray(legacy.data)||legacy.data.length!==1)return denied('EXACT_COMMS_GRANT_REQUIRED');
  const g=legacy.data[0];
  if(!g||g.source_app!==scope.sourceApp||g.tenant_digest!==scope.tenantDigest||!['operator','auditor'].includes(g.access_role)||!Number.isFinite(Date.parse(g.expires_at))||Date.parse(g.expires_at)<=Date.now()||Date.parse(m.expires_at)<=Date.now())return denied('CURRENT_COMMS_GRANT_REQUIRED');
  const role=m.access_role==='operator'&&g.access_role==='operator'?'operator':'auditor';
  return {state:'SCOPED_SESSION_READ_ONLY' as const,role,reason:'Current source membership and exact Comms grant read through RLS.',canSend:false,canAcknowledge:false,serverWrites:false};
 }catch{return denied('SESSION_OR_MEMBERSHIP_UNAVAILABLE')}
}
