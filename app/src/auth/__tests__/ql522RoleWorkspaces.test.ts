import {describe,expect,it} from 'vitest';
import {OWNER_ENTRY_SECTIONS,ownerEntrySectionsForRole,ownerEntryTruth} from '../ql374OwnerEntry';

describe('QL-522 verified-role navigation does not become authorization',()=>{
 it('only server-assigned master role can see master review navigation',()=>{
  const ree=ownerEntrySectionsForRole('source');
  const jack=ownerEntrySectionsForRole('master');
  expect(ree.map(x=>x.id)).toEqual(['home','sources','it','settings','start']);
  expect(jack.map(x=>x.id)).toEqual(['home','sources','it','review','settings','start']);
  expect(OWNER_ENTRY_SECTIONS).toHaveLength(6);
  expect(ree).not.toContainEqual(expect.objectContaining({id:'review'}));
 });
 it('does not make a missing or unverified status an operational permission',()=>{
  const result=ownerEntryTruth({role:'master',aal2:true,enrolled:true,progress:null,
    nowMs:Date.parse('2026-11-30T15:00:00Z')});
  expect(result.state).toBe('READBACK_REQUIRED');
  expect(result.mayEnterCustomerOperations).toBe(false);
  expect(result.mayActivateSource).toBe(false);
 });
});
