import {openQl561PrivateOutbox} from './ql561-private-durable-outbox.mjs';
import {openQl562ReceiptIntake} from './ql562-controlled-receipt-intake.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {realpathSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readBusinessPilot as read} from './ql569-business-pilot.mjs';
import {generateKeyPairSync as keygen538,sign as sign538,createHash as hash538} from 'node:crypto';
import {canonicalize as canonical538} from './manifest.mjs';
const key538=()=>keygen538('ed25519'),src538=key538(),a538=key538(),b538=key538();
const pem538=k=>k.publicKey.export({type:'spki',format:'pem'});
const pin538=k=>hash538('sha256').update(k.publicKey.export({type:'spki',format:'der'})).digest('hex');
const dig538=x=>hash538('sha256').update(canonical538(x)).digest('hex');
const packet538=(payload,k)=>({payload,signature:sign538(null,Buffer.from(canonical538(payload)),k.privateKey).toString('base64url')});
const now538=Date.parse('2026-12-04T20:00:00Z');
function fixture561(root,app='icamp',capacity=3){
 const access=key538(),source=key538(),scope={sourceApp:app,tenantDigest:'a'.repeat(64),brandDigest:'b'.repeat(64),queueDigest:'c'.repeat(64)};
 const policy={...scope,capacity,accessPin:pin538(access),accessPublicKeyPem:pem538(access),sourcePin:pin538(source),sourcePublicKeyPem:pem538(source)};
 const grant=(patch={},key=access)=>packet538({schema:'rosevear.comms.ql561.queue-grant.v1',...scope,grantRef:'d'.repeat(64),permission:'ENQUEUE_CONTROLLED_TEST_METADATA_ONLY',issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 const g=grant(),intent=(patch={},key=source,approval=g)=>packet538({schema:'rosevear.comms.ql561.source-intent.v1',...scope,grantDigest:hash538('sha256').update(canonical538(approval)).digest('hex'),eventRef:'1'.repeat(64),version:1,idempotencyDigest:'2'.repeat(64),contentDigest:'3'.repeat(64),channel:'email',purpose:'CONTROLLED_TEST',issuedAtMs:now538,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false,...patch},key);
 return {args:{root,scope,policy,supervised:true,now:()=>now538},g,grant,intent,access,source};
}
function fixture562(root,app){
 const f=fixture561(root,app,16),outbox=openQl561PrivateOutbox(f.args),record=outbox.enqueue({grant:f.g,intent:f.intent()});outbox.close();
 assert.equal(record.state,'DURABLE_HELD_OUTBOX_COMMITTED');
 const provider=key538(),scope=f.args.scope,policy={...f.args.policy,providerPin:pin538(provider),providerPublicKeyPem:pem538(provider),providerAccountDigest:'a'.repeat(64)};
 const binding={recordDigest:record.recordDigest,eventRef:'1'.repeat(64),version:1,channel:'email',recipientDigest:'b'.repeat(64),providerAccountDigest:policy.providerAccountDigest};
 const common={...scope,...binding,issuedAtMs:now538-10,expiresAtMs:now538+10000,customerDataIncluded:false,authorityTransfer:false};
 const grant=(patch={},key=f.access)=>packet538({schema:'rosevear.comms.ql562.receipt-grant.v1',...common,permission:'RECORD_CONTROLLED_TEST_RECEIPT_ONLY',...patch},key);
 const consent=(patch={},key=f.source)=>packet538({schema:'rosevear.comms.ql562.test-recipient-consent.v1',...common,decision:'CONTROLLED_TEST_RECIPIENT_CONSENTED',...patch},key);
 const packet=(stage='ACCEPTED',patch={},key=provider)=>packet538({schema:'rosevear.comms.ql562.provider-receipt.v1',...common,issuedAtMs:now538,observedAtMs:now538,stage,eventDigest:(stage==='ACCEPTED'?'4':'5').repeat(64),receiptDigest:(stage==='ACCEPTED'?'6':'7').repeat(64),precedingAcceptanceDigest:stage==='ACCEPTED'?null:'6'.repeat(64),...patch},key);
 return {args:{...f.args,policy},grant,consent,packet,f,provider};
}

function pilot(t,app,events){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pilot-')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const f=fixture562(root,app);
  const notices=[];
  const q=openQl561PrivateOutbox(f.f.args);
  try {
    for(const [i,[kind,role]] of events.entries()){
      const version=1+notices.filter(n=>n.role===role).length;
      const eventRef=i===0 || role==='customer'?'1'.repeat(64):dig538(role);
      const intent=f.f.intent(i?{eventRef,version,idempotencyDigest:dig538(['key',i]),contentDigest:dig538(['content',i])}:{});
      const {recordDigest}=q.enqueue({grant:f.f.g,intent});
      assert.ok(recordDigest);
      notices.push({kind,role,eventRef,version,recordDigest,recipientDigest:dig538(['recipient',role])});
    }
  } finally {q.close()}
  if(app==='rosiedazzlers') for(const n of notices){
    Object.assign(n,{sessionDigest:dig538(['session',n.role]),sessionStatus:'ACTIVE',sessionExpiresAtMs:now538+8000});
    if(n.kind==='PRIVATE_PHOTO_LINK') Object.assign(n,{linkDigest:dig538('private-photo'),linkStatus:'PRIVATE',
      linkExpiresAtMs:now538+2000,audienceDigest:n.recipientDigest});
  }
  if(app==='devilndove'){
    for(const n of notices) n.orderRevision=7;
    Object.assign(notices[1],{decision:'APPROVED',approvedRevision:7,approvedQuoteDigest:notices[0].recordDigest,
      approverDigest:notices[0].recipientDigest,approvalReceiptDigest:dig538('approval'),approvedAtMs:now538});
  }
  function args(list=notices,patch={}){
    const shared={...f.args.scope,caseDigest:dig538('case'),noticesDigest:dig538(list),
      issuedAtMs:now538,expiresAtMs:now538+5000,customerDataIncluded:false,authorityTransfer:false};
    const grant=packet538({...shared,schema:'rosevear.comms.business-pilot-grant.v1',
      permission:'READ_CONTROLLED_HISTORY_ONLY'},f.f.access);
    const source=packet538({...shared,schema:'rosevear.comms.business-pilot-history.v1',
      grantDigest:dig538(grant),consent:'SERVICE_ALLOWED',transport:'AVAILABLE',...patch},f.f.source);
    return {...f.args,grant,source,notices:list};
  }
  const intake=openQl562ReceiptIntake(f.args);
  try {
    for(const [i,{recordDigest,eventRef,version,recipientDigest}] of notices.entries()){
      const b={recordDigest,eventRef,version,recipientDigest};
      for(const stage of ['ACCEPTED','DELIVERED']){
        const packet=f.packet(stage,{...b,eventDigest:dig538(['event',stage,i]),receiptDigest:dig538([stage,i]),
          precedingAcceptanceDigest:stage==='ACCEPTED'?null:dig538(['ACCEPTED',i])});
        const request={packet,grant:f.grant(b),consent:f.consent(b)};
        assert.equal(intake.intake(request).state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED');
        assert.notEqual(intake.intake(request).state,'SIGNED_CONTROLLED_RECEIPT_COMMITTED');
        if(stage==='ACCEPTED')assert.equal(read(args()).state,'INCOMPLETE');
      }
    }
  } finally {intake.close()}
  const result=read(args());
  assert.equal(result.state,'DELIVERY_HISTORY_COMPLETE',JSON.stringify(result));
  assert.equal(result.canSend,false);
  assert.equal(result.fieldCertified,false);
  assert.deepEqual(read(args()),result);
  for(const patch of [{consent:'OPTED_OUT'},{transport:'OUTAGE'},{tenantDigest:dig538('foreign')},{expiresAtMs:now538}])
    assert.equal(read(args(notices,patch)).state,'HOLD');
  for(const patch of [{role:'other'},{version:9},{recipientDigest:dig538('foreign')},{recordDigest:notices[1].recordDigest}]){
    const list=structuredClone(notices);
    Object.assign(list[0],patch);
    assert.equal(read(args(list)).state,'HOLD');
  }
  const forged=args();
  forged.source.signature=forged.grant.signature;
  assert.equal(read(forged).state,'HOLD');
  return {args,notices};
}

test('QL569 synthetic YW appointment, weather revision and cancellation for customer and crew',t=>{
  pilot(t,'yw',['APPOINTMENT','WEATHER_RESCHEDULE','CANCELLATION'].flatMap(k=>[[k,'customer'],[k,'crew']]));
});

test('QL570 synthetic booking, quote, private photograph and handover require distinct scoped sessions',t=>{
  const {args,notices}=pilot(t,'rosiedazzlers',[
    ['BOOKING_CHANGE','customer'],['BOOKING_CHANGE','detailer'],['QUOTE','customer'],
    ['PRIVATE_PHOTO_LINK','customer'],['HANDOVER','detailer'],['HANDOVER','customer']
  ]);
  for(const patch of [{sessionStatus:'REVOKED'},{sessionExpiresAtMs:now538},{linkExpiresAtMs:now538},
      {linkStatus:'PUBLIC'},{audienceDigest:notices[1].recipientDigest},{url:'synthetic'}]){
    const list=structuredClone(notices);
    Object.assign(list[3],patch);
    assert.equal(read(args(list)).state,'HOLD');
  }
  const shared=notices.map(n=>({...n,sessionDigest:notices[0].sessionDigest}));
  assert.equal(read(args(shared)).state,'HOLD');
  let clock=now538;
  assert.equal(read({...args(),now:()=>clock+=1100}).state,'HOLD');
  assert.ok(!JSON.stringify(read(args())).includes(notices[3].linkDigest));
});

test('QL571 synthetic commission approval is bound to the current quote before a deposit notice',t=>{
  const {args,notices}=pilot(t,'devilndove',
    ['COMMISSION_QUOTE','DEPOSIT_NOTICE','PROGRESS','PICKUP'].map(k=>[k,'customer']));
  for(const patch of [{approvedRevision:6},{decision:'DECLINED'},{approvedQuoteDigest:notices[2].recordDigest},
      {approverDigest:dig538('other')},{approvedAtMs:now538+1},{approvalReceiptDigest:null},{payment:true}]){
    const list=structuredClone(notices);
    Object.assign(list[1],patch);
    assert.equal(read(args(list)).state,'HOLD');
  }
  const stale=structuredClone(notices);
  stale[3].orderRevision++;
  assert.equal(read(args(stale)).state,'HOLD');
  assert.equal(read(args()).financialWrites,false);
});
