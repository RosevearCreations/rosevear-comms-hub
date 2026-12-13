/** QL564 — pure browser-side role projection; NO database client or new
 * query surface until the staged migration and trusted adapter are reviewed.
 * A display verdict is not an authorization grant. */
type Scope={sourceApp:string;tenantDigest:string;brandDigest:string};
type Session={userId:string;verified:boolean;anonymous:boolean};
type Membership={source_app:string;tenant_digest:string;brand_digest:string;user_id:string;access_role:string;expires_at:string;active:boolean};
type Grant={source_app:string;tenant_digest:string;access_role:string;expires_at:string};
const H=/^[a-f0-9]{64}$/;
const APPS=['icamp','yw','devilndove','rosiedazzlers'];
const denied=(reason:string)=>({state:'DENIED' as const,reason,role:null,canSend:false,canAcknowledge:false,serverWrites:false});
export function ql564ReviewSourceStaffSession(scope:Scope,session:Session|null,members:readonly Membership[],grants:readonly Grant[],now=Date.now()){
 if(!APPS.includes(scope.sourceApp)||!H.test(scope.tenantDigest)||!H.test(scope.brandDigest)||!Number.isFinite(now))return denied('EXACT_SCOPE_REQUIRED');
 if(!session?.userId||session.verified!==true||session.anonymous!==false)return denied('PERMANENT_AUTH_REQUIRED');
 if(members.length!==1||grants.length!==1)return denied('SOURCE_AND_COMMS_MEMBERSHIP_REQUIRED');
 const m=members[0],g=grants[0];
 if(m.user_id!==session.userId||m.source_app!==scope.sourceApp||m.tenant_digest!==scope.tenantDigest||m.brand_digest!==scope.brandDigest||m.active!==true||!['operator','auditor'].includes(m.access_role)||!Number.isFinite(Date.parse(m.expires_at))||Date.parse(m.expires_at)<=now)return denied('SOURCE_MEMBERSHIP_SCOPE_DENIED');
 if(g.source_app!==scope.sourceApp||g.tenant_digest!==scope.tenantDigest||!['operator','auditor'].includes(g.access_role)||!Number.isFinite(Date.parse(g.expires_at))||Date.parse(g.expires_at)<=now)return denied('CURRENT_COMMS_GRANT_REQUIRED');
 return {state:'SCOPED_SESSION_DISPLAY_ONLY' as const,role:m.access_role==='operator'&&g.access_role==='operator'?'operator':'auditor',reason:'Role projection only; trusted server and deployed RLS must authorize all access.',canSend:false,canAcknowledge:false,serverWrites:false};
}
