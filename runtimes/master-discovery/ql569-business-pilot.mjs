// Private supervised pilot history only. Inputs come from enrolled server adapters.
import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,realpathSync} from 'node:fs';
import {resolve,isAbsolute,join} from 'node:path';
import {canonicalize} from './manifest.mjs';
const SC=['sourceApp','tenantDigest','brandDigest','queueDigest'];

const T=['issuedAtMs','expiresAtMs','customerDataIncluded','authorityTransfer'];

const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const dig=x=>hash(canonicalize(x));
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const fresh=(p,t)=>ms(t)&&ms(p.issuedAtMs)&&ms(p.expiresAtMs)&&p.issuedAtMs<=t&&p.expiresAtMs>t&&p.expiresAtMs-p.issuedAtMs<=30000&&p.customerDataIncluded===false&&p.authorityTransfer===false;
function pin(pem,fp){const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519'||!hex(fp)||hash(k.export({type:'spki',format:'der'}))!==fp)throw Error('PIN');return k}
function signed(p,k,fields){if(!exact(p,['payload','signature'])||!exact(p.payload,fields)||typeof p.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(p.signature))return false;const s=Buffer.from(p.signature,'base64url');return s.length===64&&s.toString('base64url')===p.signature&&verify(null,Buffer.from(canonicalize(p.payload)),k,s)}
function safeFile(root){
 if(typeof root!=='string'||!isAbsolute(root))throw Error('ROOT');
 const r=resolve(root),st=lstatSync(r);
 if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(r)!==r||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw Error('ROOT');
 const p=join(r,'ql561-outbox.sqlite');
 for(const n of [p,p+'-journal',p+'-wal',p+'-shm']){const f=lstatSync(n,{throwIfNoEntry:false});if(!f){if(n===p)throw Error('MISSING_OUTBOX');continue}if(!f.isFile()||f.isSymbolicLink()||f.nlink!==1||(process.platform!=='win32'&&(f.mode&0o077)!==0))throw Error('FILE')}
 return p;
}

const plans = {
  devilndove: [
    ['COMMISSION_QUOTE','customer'], ['DEPOSIT_NOTICE','customer'],
    ['PROGRESS','customer'], ['PICKUP','customer']
  ],
  rosiedazzlers: [
    ['BOOKING_CHANGE','customer'], ['BOOKING_CHANGE','detailer'],
    ['QUOTE','customer'], ['PRIVATE_PHOTO_LINK','customer'],
    ['HANDOVER','detailer'], ['HANDOVER','customer']
  ],
  yw: [
    ['APPOINTMENT', 'customer'], ['APPOINTMENT', 'crew'],
    ['WEATHER_RESCHEDULE', 'customer'], ['WEATHER_RESCHEDULE', 'crew'],
    ['CANCELLATION', 'customer'], ['CANCELLATION', 'crew']
  ]
};
const flags = {canSend:false, customerWrites:false, financialWrites:false,
  fieldCertified:false, actualProviderDeliveryVerified:false};
const hold = reason => ({...flags, state:'HOLD', reason, steps:[]});
const binding = ['schema', ...SC, 'caseDigest', 'noticesDigest', ...T];

function readNotice(db, scope, notice, at, seen) {
  const {recordDigest,recipientDigest,version,eventRef} = notice;
  const row = db.prepare('SELECT * FROM outbox WHERE record_digest=?').get(recordDigest);
  if (!row) return 'MISSING';
  const {idempotency_digest:idempotencyDigest,content_digest:contentDigest,channel,purpose} = row;
  if (row.version!==version || row.event_ref!==eventRef || row.state!=='HELD_NO_DISPATCH' ||
      purpose!=='CONTROLLED_TEST' || !['email','sms'].includes(channel) ||
      !hex(idempotencyDigest) || !hex(contentDigest) ||
      dig({...scope,eventRef,version,idempotencyDigest,contentDigest,channel,purpose})!==recordDigest)
    throw Error('Record mismatch');
  const receipts = db.prepare('SELECT * FROM ql562_receipts WHERE record_digest=? ORDER BY stage').all(recordDigest);
  if (receipts.length>2) throw Error('Duplicate receipt');
  for (const [i,r] of receipts.entries()) {
    if (r.stage!==['ACCEPTED','DELIVERED'][i] || r.recipient_digest!==recipientDigest ||
        !ms(r.observed_at_ms) || r.observed_at_ms>at ||
        r.preceding_digest!==(i ? receipts[0].receipt_digest : null) ||
        r.observed_at_ms<receipts[0].observed_at_ms) throw Error('Receipt mismatch');
    if (notice.kind==='DEPOSIT_NOTICE' && r.observed_at_ms<notice.approvedAtMs)
      throw Error('Premature deposit notice');
    for (const key of ['packet_digest','receipt_digest','event_digest']) {
      const value = r[key];
      if (!hex(value) || seen.has(value)) throw Error('Duplicate event');
      seen.add(value);
    }
  }
  return ['QUEUED','ACCEPTED','DELIVERED'][receipts.length];
}

// The enrolled access and source signers co-bind the two session references,
// audience and link lifetime through noticesDigest. Never return link material.
function validSessionHistory(notices, at) {
  const sessions = new Map();
  for (const n of notices) {
    if (!hex(n.sessionDigest) || !ms(n.sessionExpiresAtMs) || n.sessionExpiresAtMs<=at ||
        n.sessionStatus!=='ACTIVE' || (sessions.has(n.role) &&
        !same(n,sessions.get(n.role),['sessionDigest','sessionExpiresAtMs']))) return false;
    sessions.set(n.role,n);
    if (n.kind==='PRIVATE_PHOTO_LINK' && (!hex(n.linkDigest) || n.linkStatus!=='PRIVATE' ||
        !ms(n.linkExpiresAtMs) || n.linkExpiresAtMs<=at || n.linkExpiresAtMs>n.sessionExpiresAtMs ||
        n.audienceDigest!==n.recipientDigest)) return false;
  }
  return sessions.get('customer').sessionDigest!==sessions.get('detailer').sessionDigest;
}

// Order revision is independent of delivery sequence. Only a current approval
// for this exact quote and customer can accompany a deposit notice.
function validCommission(notices, issuedAt) {
  const [quote,deposit] = notices;
  return ms(quote.orderRevision) && notices.every(n=>n.orderRevision===quote.orderRevision) &&
    deposit.decision==='APPROVED' && deposit.approvedRevision===quote.orderRevision &&
    deposit.approvedQuoteDigest===quote.recordDigest && deposit.approverDigest===quote.recipientDigest &&
    hex(deposit.approvalReceiptDigest) && !notices.some(n=>n.recordDigest===deposit.approvalReceiptDigest) &&
    ms(deposit.approvedAtMs) && deposit.approvedAtMs<=issuedAt;
}

export function readBusinessPilot(input={}) {
  let db;
  try {
    const {now=Date.now,supervised,root} = input;
    const {scope,policy,source,grant,notices} = structuredClone({
      scope:input.scope,policy:input.policy,source:input.source,grant:input.grant,notices:input.notices
    });
    const at = now();
    if (supervised!==true || !exact(scope,SC) || !Object.hasOwn(plans,scope.sourceApp) ||
        !SC.slice(1).every(k=>hex(scope[k])) || !same(policy,scope,SC) ||
        !hex(policy.providerAccountDigest) ||
        new Set([policy.accessPin,policy.sourcePin,policy.providerPin]).size!==3) return hold('SCOPE');
    const plan = plans[scope.sourceApp];
    const access = pin(policy.accessPublicKeyPem,policy.accessPin);
    const signer = pin(policy.sourcePublicKeyPem,policy.sourcePin);
    pin(policy.providerPublicKeyPem,policy.providerPin);
    if (!signed(grant,access,[...binding,'permission']) ||
        !signed(source,signer,[...binding,'grantDigest','consent','transport'])) return hold('SIGNATURE');
    const g=grant.payload, s=source.payload;
    if (g.schema!=='rosevear.comms.business-pilot-grant.v1' ||
        s.schema!=='rosevear.comms.business-pilot-history.v1' ||
        g.permission!=='READ_CONTROLLED_HISTORY_ONLY' || !same(g,scope,SC) ||
        !same(s,g,[...SC,'caseDigest','noticesDigest']) || !hex(g.caseDigest) ||
        !fresh(g,at) || !fresh(s,at) || s.issuedAtMs<g.issuedAtMs ||
        s.grantDigest!==dig(grant) || s.consent!=='SERVICE_ALLOWED' || s.transport!=='AVAILABLE' ||
        !Array.isArray(notices) || notices.length!==plan.length || dig(notices)!==g.noticesDigest)
      return hold('CURRENT_MAPPING');
    const roles = new Map(), records = new Set();
    for (const [i,[kind,role]] of plan.entries()) {
      const n = notices[i];
      const version = 1+(roles.get(role)?.version ?? 0);
      const fields=['kind','role','version','eventRef','recipientDigest','recordDigest'];
      if (scope.sourceApp==='rosiedazzlers') {
        fields.push('sessionDigest','sessionExpiresAtMs','sessionStatus');
        if (kind==='PRIVATE_PHOTO_LINK') fields.push('linkDigest','linkStatus','linkExpiresAtMs','audienceDigest');
      }
      if (scope.sourceApp==='devilndove') {
        fields.push('orderRevision');
        if (kind==='DEPOSIT_NOTICE') fields.push('decision','approvedRevision','approvedQuoteDigest',
          'approverDigest','approvalReceiptDigest','approvedAtMs');
      }
      if (!exact(n,fields) ||
          n.kind!==kind || n.role!==role || n.version!==version ||
          ![n.eventRef,n.recipientDigest,n.recordDigest].every(hex) || records.has(n.recordDigest) ||
          (roles.has(role) && !same(n,roles.get(role),['eventRef','recipientDigest'])))
        return hold('NOTICE_SCOPE');
      roles.set(role,n);
      records.add(n.recordDigest);
    }
    for (const k of ['eventRef','recipientDigest'])
      if (new Set([...roles.values()].map(n=>n[k])).size!==roles.size) return hold('ROLE_COLLISION');
    if (scope.sourceApp==='devilndove' && !validCommission(notices,s.issuedAtMs))
      return hold('CURRENT_QUOTE_APPROVAL_REQUIRED');
    const rosie=scope.sourceApp==='rosiedazzlers';
    if (rosie && !validSessionHistory(notices,at)) return hold('SESSION_OR_PHOTO_SCOPE');
    db = new DatabaseSync(safeFile(root),{readOnly:true});
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN;');
    const id=db.prepare('SELECT * FROM identity WHERE id=1').get();
    const provider=db.prepare('SELECT * FROM ql562_provider_identity WHERE id=1').get();
    if (id.scope_digest!==dig(scope) || id.access_pin!==policy.accessPin || id.source_pin!==policy.sourcePin ||
        provider.provider_pin!==policy.providerPin || provider.provider_account!==policy.providerAccountDigest)
      return hold('LEDGER_SCOPE');
    for (const n of roles.values())
      if (db.prepare('SELECT 1 FROM outbox WHERE event_ref=? AND version>?').get(n.eventRef,n.version))
        return hold('SUPERSEDED');
    const seen = new Set();
    const steps = notices.map(n=>({kind:n.kind,role:n.role,status:readNotice(db,scope,n,at,seen)}));
    const end=now();
    if ((rosie && !validSessionHistory(notices,end)) || end<at || !fresh(g,end) || !fresh(s,end)) return hold('EXPIRED');
    return {...flags,steps,state:steps.every(x=>x.status==='DELIVERED')?'DELIVERY_HISTORY_COMPLETE':'INCOMPLETE'};
  } catch { return hold('INVALID_OR_UNAVAILABLE'); }
  finally { db?.close(); }
}
