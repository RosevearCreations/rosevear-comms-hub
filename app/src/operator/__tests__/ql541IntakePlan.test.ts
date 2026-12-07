import {describe,it,expect} from 'vitest';
import {ql541Lanes,ql541Options,ql541Plan,ql541RecordKey} from '../ql541IntakePlan';
import type {Ql503ReadResult} from '../ql503DeliveryRead';
const hex=(x:string)=>x.repeat(64);
function fixture(app:Ql503ReadResult['sourceApp']='icamp'):Ql503ReadResult{
 const m={source_app:app,tenant_digest:hex('a'),thread_digest:hex('b'),message_key:'inquiry_541_001',message_version:1,content_digest:hex('c'),source_packet_digest:hex('d'),issued_at:'2026-12-07T12:00:00Z',recorded_at:'2026-12-07T12:01:00Z'};
 return {state:'READY',reason:'fixture',sourceApp:app,tenantDigest:hex('a'),accessRole:'operator',messages:[m],events:[],allowedTenants:1,isLiveProviderConnected:false,customerAcknowledged:false,canSend:false,serverWrites:false};
}
describe('QL541 authenticated manual intake',()=>{
 it('requires all questions and routes every business only to its own workflow',()=>{
  for(const app of ['icamp','yw','rosiedazzlers','devilndove'] as const){
   const d=fixture(app),key=ql541RecordKey(d.messages[0]);
   for(const l of ql541Lanes[app]){
    expect(ql541Plan(d,key,l.id,{}).state).toBe('INCOMPLETE');
    const a=Object.fromEntries(l.questions.map(f=>[f.id,f.choices[0]]));
    const p=ql541Plan(d,key,l.id,a);expect(p.state).toBe('MANUAL_HANDOFF_READY');expect(p.destination).toBe(l.destination);expect(p.canBook).toBe(false);expect(p.canQuote).toBe(false);expect(p.canSend).toBe(false);expect(p.serverWrites).toBe(false);
    expect(ql541Plan(d,key,l.id,{...a,price:'100'}).state).toBe('HOLD');
   }
  }
 });
 it('denies auditors, unauthorized sessions, foreign tenant, stale version and invalid answer',()=>{
  const d=fixture(),m=d.messages[0],key=ql541RecordKey(m);
  expect(ql541Options({...d,accessRole:'auditor'})).toEqual([]);
  expect(ql541Options({...d,state:'AUTH_REQUIRED'})).toEqual([]);
  expect(ql541Options({...d,messages:[{...m,tenant_digest:hex('f')}]})).toEqual([]);
  const newer={...d,messages:[m,{...m,message_version:2,source_packet_digest:hex('e')}]};
  expect(ql541Options(newer)).toHaveLength(1);
  expect(ql541Plan(newer,key,'stay',{}).state).toBe('HOLD');
  expect(ql541Plan(d,key,'detail',{}).state).toBe('HOLD');
  expect(ql541Plan(d,key,'stay',{stay:'private free text'}).state).toBe('HOLD');
 });
});
