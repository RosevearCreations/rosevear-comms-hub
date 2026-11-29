# QL-516 — Actual Inbound Reply Capture: Exact Sender, Thread and Version Contract

**29 November 2026 · Comms Hub · Following QL-515 signed DELIVERED correlation.**

## Code delivery and source boundaries

QL-516 implements a **signed inbound reply correlation contract** that can be called by a future original, owner-approved provider webhook receiver. The caller provides the original approved QL-514 message/recipient scope and an ACCEPTED readback reference. A separately pre-pinned **provider key** signs an inbound reply event; the owning original application uses a **different pre-pinned source key** to sign the latest version of that same message/thread and the authorized staff queue digest.

Inputs include only SHA-256 digests, source app, tenant, thread, test sender, version, timestamps, signature and message ID. The reply's content digest is safe to correlate; **raw reply bodies, phone numbers, email addresses, provider credential or cross-tenant service data are not accepted or printed**. The function denies unsigned or stale inbound events, wrong sender/test recipient, mismatched tenant/brand/thread, wrong original message version, corrupted signatures, provider/source key reuse, missing current-version source context, duplicate event digests, and any transfer of authority.

When a user replies to **gate instructions version 1** after staff moved to **version 2**, the exact `replyToVersion` remains 1, `currentVersion` is 2 and `staleVersionNeedsStaffReview` is true. Staff must receive the original message context and explicitly decide what to do; the module **never** automatically sends a revised reply or silently updates old text.

## Important field distinction

A signed provider-supplied inbound event and an owning-source-signed current-version packet are **claims**, not an independently observed genuine test guest reply or proof that a staff member can see it. No approved provider receiver, HTTP callback, encrypted original reply storage, authenticated staff RLS or live browser session is installed by this module. A success returns `QL516_SIGNED_INBOUND_REPLY_CLAIM_FIELD_HOLD` and explicitly keeps `liveInboundMessageObserved:false`, `staffQueueWritePerformed:false` and `fieldCertified:false`.

Genuine field closure requires owner-authorized original provider endpoint and signed webhook readback, separately consented test recipient, source tenant membership, durable replay journal, receipt correlation and an authenticated staff account. Provider ACCEPTED and DELIVERED are not human acknowledgement. QL-340C stays OFF.

## Test/release checks

New Linux/Windows fixtures include v1-reply/v2-current, same-version reply, cross-tenant/cross-sender rejection, forged provider and source signatures, stale and replayed event, changed channel/version, staff queue digest mismatch and no customer send. Protected `dev`, protected `main` and exact-main Linux+Windows+Worker JS/CSS SHA-256 must all pass before code GREEN.

**Next:** QL-517 — Live Tenant/Staff Role and RLS Acceptance (no synthetic login claiming production authorization).
