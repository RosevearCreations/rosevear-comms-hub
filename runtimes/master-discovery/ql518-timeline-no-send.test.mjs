import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const model=readFileSync(fileURLToPath(new URL('../../app/src/operator/ql518VersionTimeline.ts',import.meta.url)),'utf8');
const ui=readFileSync(fileURLToPath(new URL('../../app/src/operator/Ql503DurableDeliveryHistory.tsx',import.meta.url)),'utf8');
test('QL518 original authenticated QL503 RLS read is the only timeline data source',()=>{
 assert.match(model,/import type \{Ql503DeliveryMessage,Ql503DeliveryEvent\}/);
 assert.match(model,/ql518BuildVersionTimeline/);
 assert.match(ui,/ql503ReadOwnTenantHistory/);
 assert.match(ui,/ql518BuildVersionTimeline/);
 assert.match(ui,/data-ql518-timeline/);
});
test('QL518 source cannot send, insert or claim human acknowledgement',()=>{
 for(const word of ['SAVED','PROVIDER_ACCEPTED_CLAIM',
  'PROVIDER_DELIVERED_CLAIM','REPLIED_CLAIM','SUPERSEDED',
  'UNRESOLVED_OLD_VERSION_REPLY'])assert.ok(model.includes(word));
 for(const word of ['humanAcknowledged:false','liveProviderDeliveredVerified:false',
  'canSend:false','staffWritePerformed:false'])assert.ok(model.includes(word));
 for(const word of ['service_role','fetch(','.insert(','.update(','.delete(',
  'sendMessage(','messages.send'])assert.equal(model.includes(word),false,word);
});
