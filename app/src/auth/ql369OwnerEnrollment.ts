/** QL-369 narrow authenticated owner Edge Function bridge. No direct DB writes,
 * service keys, privileged RPC, signed decisions or automatic enrollment. */
import {parseOwnerProgress,type OwnerProgress} from './ql370OwnerProgress';
export const QL369_SHA256 = /^[a-f0-9]{64}$/;
export const QL369_FUNCTION = 'ql369-owner-enrollment';

export type OwnerCeremonyReply = {
  state: string;
  activated?: boolean;
  ownerRole?: string;
  expiresAt?: string;
};
export type OwnerCeremonyGateway = {
  functions: { invoke: (name: string, options: { body: object }) =>
    Promise<{ data: unknown; error: unknown }> };
};
type Outcome = { ok: boolean; status: string; activated: boolean; expiresAt?: string };
const denied = (): Outcome => ({ok:false,status:'HOLD_QL369_AUTHENTICATED_OWNER_CEREMONY_NOT_COMPLETE',activated:false});

// The single reviewed owner-only Edge call is shared by QL-369 decisions and
// QL-370's strictly read-only snapshot. Never add browser RPC/table mutations.
async function invokeOwner(gateway:OwnerCeremonyGateway,body:object) {
  try {
    return await gateway.functions.invoke(QL369_FUNCTION,{body});
  } catch {return null;}
}

async function call(gateway: OwnerCeremonyGateway,body: object): Promise<Outcome> {
  try {
    const response=await invokeOwner(gateway,body);
    if(!response)return denied();
    const {data,error}=response;
    const reply = data as OwnerCeremonyReply | null;
    if (error || !reply || typeof reply.state!=='string' ||
      !/^(OWNER_AAL2_ATTESTED_PENDING_PEER_AND_ORIGINAL_SIGNATURES|DUAL_ORIGINAL_OWNER_MEMBERSHIPS_ACTIVE)$/.test(reply.state) ||
      (reply.state==='DUAL_ORIGINAL_OWNER_MEMBERSHIPS_ACTIVE' && reply.activated!==true) ||
      (reply.state==='OWNER_AAL2_ATTESTED_PENDING_PEER_AND_ORIGINAL_SIGNATURES' && reply.activated===true))
      return denied();
    const activated = reply.state==='DUAL_ORIGINAL_OWNER_MEMBERSHIPS_ACTIVE' && reply.activated===true;
    return {ok:true,status:reply.state,activated,expiresAt:reply.expiresAt};
  } catch {return denied();}
}

export async function readOwnerProgress(gateway:OwnerCeremonyGateway,
  expectedRole:'source'|'master',intentSha256:string|null=null):
  Promise<{ok:boolean;progress:OwnerProgress|null}>{
  if(intentSha256!==null&&(!QL369_SHA256.test(intentSha256)||
    intentSha256==='0'.repeat(64)))return {ok:false,progress:null};
  const body=intentSha256===null?{action:'status'}:{action:'status',intentSha256};
  const response=await invokeOwner(gateway,body);
  if(!response||response.error)return {ok:false,progress:null};
  const progress=parseOwnerProgress(response.data,expectedRole);
  return {ok:Boolean(progress),progress};
}

// QL-524 server-confirmed independent, current owner AAL2 consent.
// No password, public-candidate JSON, or browser-side database write is used.
export async function approveOwnerAal2(gateway: OwnerCeremonyGateway):Promise<Outcome>{
  const response=await invokeOwner(gateway,{action:'approve-aal2-owner'});
  const reply=response?.data as OwnerCeremonyReply | null;
  if(response?.error||!reply||
    !['QL524_ONE_OWNER_APPROVED_WAITING_FOR_PEER',
      'QL524_DUAL_OWNER_MEMBERSHIPS_ACTIVE'].includes(reply.state)||
    typeof reply.activated!=='boolean')return denied();
  const activated=reply.state==='QL524_DUAL_OWNER_MEMBERSHIPS_ACTIVE';
  if(activated!==reply.activated)return denied();
  return {ok:true,status:reply.state,activated,expiresAt:reply.expiresAt};
}

export function attestOwnerMfa(gateway: OwnerCeremonyGateway,intentSha256:string):Promise<Outcome>{
  if(!QL369_SHA256.test(intentSha256)||intentSha256==='0'.repeat(64))return Promise.resolve(denied());
  return call(gateway,{action:'attest',intentSha256});
}

export async function activateDualOwnerFromFiles(gateway:OwnerCeremonyGateway,
  signed:File|null,source:File|null,master:File|null):Promise<Outcome>{
  if(!signed||!source||!master||
    [signed,source,master].some(f=>f.size<10||f.size>32768||!f.name.toLowerCase().endsWith('.json')))
    return denied();
  try{
    const [signedText,sourceCandidateText,masterCandidateText]=await Promise.all([
      signed.text(),source.text(),master.text()]);
    if(!signedText||!sourceCandidateText||!masterCandidateText)return denied();
    const signedPacket=JSON.parse(signedText) as unknown;
    if(!signedPacket||typeof signedPacket!=='object'||Array.isArray(signedPacket))return denied();
    return call(gateway,{action:'activate',signedPacket,sourceCandidateText,masterCandidateText});
  }catch{return denied();}
}
