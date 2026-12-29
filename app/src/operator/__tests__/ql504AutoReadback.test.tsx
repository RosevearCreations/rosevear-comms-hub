// @vitest-environment jsdom
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {Ql503ReadResult} from '../ql503DeliveryRead';
import Ql530SupportDesk from '../Ql530SupportDesk';
const mocks=vi.hoisted(()=>{
 let authChanged:(()=>void)|null=null;
 const client={
  auth:{onAuthStateChange:vi.fn((cb:()=>void)=>{
   authChanged=cb;
   return {data:{subscription:{unsubscribe:vi.fn()}}};
  })}
 };
 const read=vi.fn(async():Promise<Ql503ReadResult>=>({
  state:'TENANT_GRANT_MISSING',reason:'No source-approved tenant membership.',
  sourceApp:'icamp',tenantDigest:null,accessRole:null,
  messages:[],events:[],allowedTenants:0,
  isLiveProviderConnected:false,customerAcknowledged:false,
  canSend:false,serverWrites:false
 }));
 return {client,read,triggerAuth:()=>authChanged?.()};
});
vi.mock('../../supabase/client',()=>({getSupabaseClient:()=>mocks.client}));
vi.mock('../../supabase/ql367OwnerClient',()=>({getOwnerAuthClient:()=>null}));
vi.mock('../ql503DeliveryRead',async()=>({
 ...await vi.importActual<typeof import('../ql503DeliveryRead')>('../ql503DeliveryRead'),
 ql503ReadOwnTenantHistory:mocks.read,ql503DescribeMessage:vi.fn(()=>({label:'Saved source intent; no provider receipt',replyNeedsReview:false,providerAccepted:false,providerDeliveredClaim:false}))
}));
import {Ql503DurableDeliveryHistory} from '../Ql503DurableDeliveryHistory';
let host:HTMLDivElement,root:Root;
beforeEach(()=>{
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
 host=document.createElement('div');document.body.append(host);
 root=createRoot(host);mocks.read.mockClear();
});
afterEach(async()=>{
 await act(async()=>root.unmount());
 host.remove();vi.useRealTimers();vi.restoreAllMocks();
});
it('QL504 Comms operator reloads RLS-scoped readback automatically on auth-state change and visible tab',async()=>{
 await act(async()=>root.render(<Ql503DurableDeliveryHistory organizationId="icamp"/>));
 expect(mocks.read).toHaveBeenCalledTimes(1);
 await act(async()=>{mocks.triggerAuth();await Promise.resolve()});
 expect(mocks.read.mock.calls.length).toBeGreaterThanOrEqual(2);
 const before=mocks.read.mock.calls.length;
 await act(async()=>{
  document.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
 });
 expect(mocks.read.mock.calls.length).toBeGreaterThan(before);
 expect(host.textContent).toContain('TENANT GRANT MISSING');
 expect(host.querySelector('.ql503-history')?.getAttribute('data-ql503-public-sends')).toBe('false');
 expect(host.querySelector('button')).toBeNull();
});
it('QL504 ordinary UI has no manual refresh button and does not claim delivery for empty scoped membership',async()=>{
 await act(async()=>root.render(<Ql503DurableDeliveryHistory organizationId="icamp"/>));
 expect(host.textContent).toContain('No synthetic receipt is substituted');
 expect(host.textContent).toContain('not proof a human read it');
 expect(host.querySelector('button')).toBeNull();
});

const ready530=(app:Ql503ReadResult['sourceApp']='icamp',role='operator',tenant='a'):Ql503ReadResult=>{
 const h=(c:string)=>c.repeat(64);
 return {state:'READY',grantExpiresAt:Date.now()+60000,reason:'Mock scoped read',sourceApp:app,tenantDigest:h(tenant),accessRole:role,
 messages:[{source_app:app,tenant_digest:h(tenant),thread_digest:h('b'),message_key:'test_'+app+'_arrival',message_version:1,content_digest:h('c'),source_packet_digest:h('d'),issued_at:'2026-12-01T12:00:00Z',recorded_at:'2026-12-01T12:00:01Z'}],events:[],allowedTenants:1,isLiveProviderConnected:false,customerAcknowledged:false,canSend:false,serverWrites:false};
};
const click530=async(label:string)=>{
 const b=[...host.querySelectorAll('button')].find(x=>x.textContent?.includes(label));
 expect(b).toBeTruthy();await act(async()=>b!.click());
};
it('QL530 operator prepares and discards unsent draft; auditor cannot draft',async()=>{
 await act(async()=>root.render(<Ql530SupportDesk data={ready530()}/>));
 await click530('test_icamp_arrival');await click530('Prepare unsent draft');
 expect(host.textContent).toContain('Unsent internal draft:');
 await click530('Discard draft');expect(host.textContent).not.toContain('Unsent internal draft:');
 await act(async()=>root.render(<Ql530SupportDesk key="auditor" data={ready530('yw','auditor','f')}/>));
 expect(host.textContent).not.toContain('test_icamp_arrival');await click530('test_yw_arrival');
 expect(host.textContent).toContain('Auditor access is read-only');
 expect(host.textContent).not.toContain('Prepare unsent draft');
});
it('QL530 source switch clears old scoped data before next grant read completes',async()=>{
 mocks.read.mockImplementationOnce(async()=>ready530());
 await act(async()=>root.render(<Ql503DurableDeliveryHistory organizationId="icamp"/>));
 expect(host.textContent).toContain('test_icamp_arrival');
 let finish!:(v:Ql503ReadResult)=>void;
 mocks.read.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));
 await act(async()=>root.render(<Ql503DurableDeliveryHistory organizationId="yw"/>));
 expect(host.textContent).not.toContain('test_icamp_arrival');
 await act(async()=>finish(ready530('yw','operator','f')));
 expect(host.textContent).toContain('test_yw_arrival');
});
it('QL530 auth change clears old evidence pending reauthorization',async()=>{
 mocks.read.mockImplementationOnce(async()=>ready530());
 await act(async()=>root.render(<Ql503DurableDeliveryHistory organizationId="icamp"/>));
 expect(host.textContent).toContain('test_icamp_arrival');
 let finish!:(v:Ql503ReadResult)=>void;
 mocks.read.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));
 await act(async()=>{mocks.triggerAuth();await Promise.resolve()});
 expect(host.textContent).not.toContain('test_icamp_arrival');
 await act(async()=>finish({...ready530(),state:'AUTH_REQUIRED',messages:[],tenantDigest:null,accessRole:null}));
 expect(host.textContent).toContain('AUTH REQUIRED');expect(host.querySelector('[data-ql530-desk]')).toBeNull();
});

it('clears visible history at grant expiry before the next poll',async()=>{
 vi.useFakeTimers();
 mocks.read.mockResolvedValueOnce({...ready530(),grantExpiresAt:Date.now()+1000});
 await act(async()=>root.render(<Ql503DurableDeliveryHistory organizationId="icamp"/>));
 expect(host.textContent).toContain('test_icamp_arrival');
 await act(async()=>{vi.advanceTimersByTime(1000)});
 expect(host.textContent).not.toContain('test_icamp_arrival');
 expect(host.textContent).toContain('Tenant access expired');
 expect(mocks.read).toHaveBeenCalledTimes(1);
});
