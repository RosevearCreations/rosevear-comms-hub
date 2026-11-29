import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const model=readFileSync(fileURLToPath(new URL('../../app/src/operator/ql519OldInstructionResolution.ts',import.meta.url)),'utf8');
const ui=readFileSync(fileURLToPath(new URL('../../app/src/operator/Ql503DurableDeliveryHistory.tsx',import.meta.url)),'utf8');
const section=readFileSync(fileURLToPath(new URL('../../app/src/operator/Ql519OldInstructionReviewSection.tsx',import.meta.url)),'utf8');
test('QL519 staff cases derive only from original QL503 READY tenant source data',()=>{
 assert.match(model,/import type \{Ql503DeliveryMessage,Ql503DeliveryEvent\}/);
 assert.match(model,/ql518BuildVersionTimeline/);
 assert.match(model,/state!=='READY'/);
 assert.match(model,/accessRole/);
 assert.match(model,/tenant_digest/);
 assert.match(ui,/ql503ReadOwnTenantHistory/);
 assert.match(ui,/lazy\(\(\)=>import\('\.\/Ql519OldInstructionReviewSection'\)\)/);
 assert.match(ui,/<Ql519OldInstructionReviewSection data=\{data\}/);
 assert.match(section,/ql519BuildOldInstructionReviewQueue\(data\)/);
 assert.match(section,/data-ql519-review/);
 assert.match(section,/UNRESOLVED_HUMAN_REVIEW_REQUIRED/);
});
test('QL519 neither writes nor sends or fabricates delivered/acknowledged evidence',()=>{
 for(const token of ['staffQueuePersisted:false',
  'actualGuestReplyIndependentlyVerified:false',
  'providerDeliveredVerified:false','correctionSent:false',
  'customerAcknowledged:false','writePerformed:false','canSend:false',
  'automaticResolution:false'])assert.ok(model.includes(token),token);
 for(const token of ['fetch(','.insert(','.update(','.delete(',
  'sendMessage(','messages.send','service_role','getSupabaseClient()'])
  assert.equal(model.includes(token),false,token);
 assert.equal(ui.includes('ql519Send'),false);
 for(const token of ['fetch(','.insert(','.update(','.delete(','sendMessage('])
  assert.equal(section.includes(token),false,token);
 assert.equal(ui.includes('ql519Create'),false);
});
