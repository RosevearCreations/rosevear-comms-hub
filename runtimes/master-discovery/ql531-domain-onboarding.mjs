/** QL531 private operator domain onboarding preflight.
 * Public DNS only: no SMTP, mailbox login, DNS mutation, customer contact,
 * enrollment or authorization. A matching DNS record is not ownership proof.
 * Caller must supply a source-approved exact domain, tenant and DKIM selector
 * from the owning application's verified configuration, not an enquiry form.
 */
import {Resolver} from 'node:dns/promises';
const apps=new Set(['icamp','yw','devilndove','rosiedazzlers']);
const domainOk=v=>typeof v==='string'&&v.length<=253&&v===v.toLowerCase()&&
 v.split('.').length>=2&&v.split('.').every(l=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))&&
 /^[a-z]{2,63}$/.test(v.split('.').at(-1))&&!['local','localhost','internal','example','test','invalid','onion'].includes(v.split('.').at(-1));
const base=()=>({state:'HOLD',dnsOnly:true,ownershipVerified:false,mailboxLoginVerified:false,
 inboundEnquiryVerified:false,recipientObservedReply:false,renewalHandoverVerified:false,
 canSend:false,dnsChanged:false,providerActivated:false,fieldCertified:false});
const missing=new Set(['ENODATA','ENOTFOUND','NXDOMAIN']);
async function observe(fn){try{return {status:'OBSERVED',values:await fn()}}catch(e){return {status:missing.has(e?.code)?'MISSING':'UNAVAILABLE',values:[]}}}
function txtRecords(rows){return Array.isArray(rows)?rows.filter(r=>Array.isArray(r)&&r.every(s=>typeof s==='string')).map(r=>r.join('')).filter(s=>s.length<=4096):[]}
const result=(status,reason)=>({status,reason});
function inspectTxt(observation,prefix,check){
 if(observation.status!=='OBSERVED')return result(observation.status,'DNS_RECORD_NOT_VERIFIED');
 const matches=txtRecords(observation.values).filter(s=>prefix.test(s));
 if(matches.length!==1)return result(matches.length?'CONFLICT':'MISSING','EXPECTED_ONE_POLICY_RECORD');
 return check(matches[0])?result('PRESENT','RECORD_PRESENT_NOT_AUTHENTICATION_PROOF'):result('REVIEW','POLICY_FORMAT_OR_VALUE_REQUIRES_REVIEW');
}
export async function ql531AuditDomain({scope,expectedScope,resolver,now=Date.now()}={}){
 const out=base();
 if(!scope||!expectedScope||!apps.has(scope.sourceApp)||!domainOk(scope.domain)||
  !/^[a-f0-9]{64}$/.test(scope.tenantDigest??'')||
  !['INBOUND_ONLY','TWO_WAY'].includes(scope.mode)||
  (scope.mode==='TWO_WAY'&&!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(scope.dkimSelector??''))||
  (scope.mode==='INBOUND_ONLY'&&scope.dkimSelector!==null)||
  !['sourceApp','tenantDigest','domain','mode','dkimSelector'].every(k=>scope[k]===expectedScope[k])||
  !Number.isSafeInteger(now)||now<=0)return {...out,reason:'EXACT_SOURCE_APPROVED_DOMAIN_SCOPE_REQUIRED',checks:{}};
 const r=resolver??new Resolver({timeout:2500,tries:1});
 const [mx,spf,dmarc,dkim]=await Promise.all([
  observe(()=>r.resolveMx(scope.domain)),observe(()=>r.resolveTxt(scope.domain)),
  observe(()=>r.resolveTxt('_dmarc.'+scope.domain)),
  scope.mode==='TWO_WAY'?observe(()=>r.resolveTxt(scope.dkimSelector+'._domainkey.'+scope.domain)):Promise.resolve(null)]);
 const validMx=Array.isArray(mx.values)?mx.values.filter(v=>v&&Number.isInteger(v.priority)&&v.priority>=0&&v.priority<=65535&&domainOk(v.exchange?.toLowerCase().replace(/\.$/,''))):[];
 const checks={
  mx:mx.status!=='OBSERVED'?result(mx.status,'MX_NOT_VERIFIED'):
   validMx.length&&validMx.length===mx.values.length?result('PRESENT','MAIL_ROUTING_RECORD_PRESENT_NOT_MAILBOX_PROOF'):result('REVIEW','NO_USABLE_OR_CONFLICTING_MX'),
  spf:inspectTxt(spf,/^v=spf1(?:\s|$)/i,s=>/^v=spf1\s+.+/i.test(s)&&/(?:^|\s)[~+?-]?all\s*$/i.test(s)&&!/(?:^|\s)\+?all\s*$/i.test(s)),
  dmarc:inspectTxt(dmarc,/^v=DMARC1(?:\s*;|$)/i,s=>/(?:^|;)\s*p\s*=\s*(?:none|quarantine|reject)\s*(?:;|$)/i.test(s)),
  dkim:dkim?inspectTxt(dkim,/^v=DKIM1(?:\s*;|$)|^k=|^p=/i,s=>/(?:^|;)\s*p\s*=\s*[A-Za-z0-9+/]{16,}={0,2}\s*(?:;|$)/.test(s)):result('NOT_APPLICABLE','INBOUND_ONLY_NO_OUTBOUND_SENDER_APPROVAL')
 };
 const required=scope.mode==='TWO_WAY'?['mx','spf','dmarc','dkim']:['mx'];
 return {...out,sourceApp:scope.sourceApp,mode:scope.mode,observedAtMs:now,checks,
  reason:required.every(k=>checks[k].status==='PRESENT')?'DNS_PREFLIGHT_PRESENT_OWNERSHIP_AND_LIVE_MAILBOX_WITNESS_REQUIRED':'DNS_PREFLIGHT_REVIEW_REQUIRED'};
}
