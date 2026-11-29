# QL-515 — Distinct Provider DELIVERED Callback Correlation

**29 November 2026 · Comms Hub only · Follows QL-514 approved one-shot ACCEPTED readback.**

## Implemented source contract

The original signed provider callback is a **different event** from provider ACCEPTED. The verifier requires a QL-514 prior ACCEPTED *claim*, its immutable pilot identity, provider account digest and accepted receipt digest; then checks a separately signed `PROVIDER_DELIVERED` callback with a distinct delivered receipt digest, event ID, exact source app, tenant, test-recipient digest, message ID/version, provider account and a claimed delivery time **after** the accepted-claim time. Source and provider signers must have separate independently pinned identities.

It denies missing accepted claim, delivered-before-accepted, cross-brand/tenant, wrong recipient or message version, revoked/forged provider signer, replayed callback, expired signature, altered timestamp, duplicate receipt digest, authorizing flags and raw customer content. The call takes a separately supplied prior-event digest projection; a caller-owned array **is not an independently durable replay ledger**.

The result `QL515_SIGNED_DELIVERED_CALLBACK_CLAIM_FIELD_HOLD` certifies only a correctly scoped signature and internal order. It deliberately returns `providerDelivered:false` and `independentlyObservedCarrierDelivery:false` because neither a CI signature nor the existence of a callback payload proves that a real provider made a live callback or delivered a message to the handset/mailbox. No HTTP listener, network connection, provider credentials, auto-start, test send or customer information is created by this build.

## Genuine field acceptance — separately authorized

Only a real separately consented test recipient and owner-approved source/provider enrollment can enter a pilot. An original HTTPS/mTLS endpoint must independently capture the provider's true callback, source-address/transport and signature, compare its receipt to the provider's own receipt ledger, persist a replay-resistant immutable event and confirm its scope without exposing PII. A **DELIVERED** callback is still not a human **READ/ACKNOWLEDGED** event.

QL-340C TEST receiver stays OFF/UNAUTHORIZED. All genuine provider/tenant/physical witness prerequisites from #1041 and #1038 remain FIELD HOLD until observed.

## Tests and release

Linux and Windows Node regressions cover positive signed fixture **FIELD HOLD**, forged signatures, wrong signer, accepted vs delivered ordering, tenant/recipient/version mismatch, replay, stale callback and no authorization. Protected `dev`, protected `main` and exact-main Linux/Windows/Worker JS/CSS parity all required for code GREEN.

**Next queued:** QL-516 — Actual Inbound Reply Capture.
