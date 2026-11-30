import {describe,expect,it} from 'vitest';
import {ql523ConfigurationReadiness} from '../ql523ConfigurationReadiness';
describe('QL-523 nonsecret, never authorizing configuration inventory',()=>{
 const defaults={ownerPortal:{enabled:true,ready:true},
  hostedData:{enabled:false,ready:false,urlConfigured:true,publishableKeyConfigured:true},aal2:true};
 it('shows protected owner auth distinct from disabled hosted customer data',()=>{
  const state=ql523ConfigurationReadiness(defaults);
  expect(state.readyForOwnerLogin).toBe(true);
  expect(state.rows[2].status).toBe('DISABLED_AS_REQUIRED');
  expect(state.readyForCustomerOperations).toBe(false);
  expect(state.mayReadSecrets).toBe(false);
  expect(state.mayEnableProviders).toBe(false);
  expect(state.mayStartReceiver).toBe(false);
 });
 it('fails closed when client flags suggest hosted customer access',()=>{
  const state=ql523ConfigurationReadiness({...defaults,hostedData:{...defaults.hostedData,enabled:true,ready:true}});
  expect(state.rows[2].status).toBe('REVIEW');
  expect(state.readyForCustomerOperations).toBe(false);
 });
 it('cannot leak supplied secret values because it accepts only boolean states',()=>{
  const state=ql523ConfigurationReadiness({...defaults,aal2:false});
  const serialized=JSON.stringify(state);
  for(const secret of ['service_role','sb_publishable_QJIT','password=','smtp_password'])expect(serialized).not.toContain(secret);
  expect(state.rows[3].status).toBe('REVIEW');
 });
});
