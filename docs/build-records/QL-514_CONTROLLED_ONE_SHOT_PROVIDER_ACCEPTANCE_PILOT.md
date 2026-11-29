# QL-514 — Controlled One-Shot Provider Acceptance Pilot

**29 Nov 2026 · Comms-owned · Following QL-513 Source/Provider Signer and Recipient Custody.**

## Code deliverable

QL-514 supplies a **one-shot, read-only, receipt lookup adapter contract** for an owner-approved controlled test recipient, not a live message sender. It reuses the QL-513 signed-claim review, verifies the same source, tenant, test-recipient digest, source packet digest, message version, consent purpose and channel, and creates a short-lived five-minute pilot identity.

A separate owner Ed25519-signed approval binds the exact pilot digest and specifies **`['receipts.read']`** and **one read only**. The injected original-provider credential scope must also be receipt-read-only, unrevoked and unexpired; there is no permission to create/dispatch messages. An externally operated durable atomic replay ledger must claim the pilot and approval digest *before* invoking the injected `readOnlyGateway.lookupAcceptedReceipt` adapter. Without that original provider adapter or ledger, return HOLD and do not attempt anything.

An acceptable reply is the narrowly scoped metadata-only `PROVIDER_ACCEPTED_CLAIM` with provider account digest, receipt digest, matching original source packet digest and bounded observed timestamp. **`PROVIDER_DELIVERED` is not the same event, and is explicitly denied at this stage.** No phone/email address, message body, provider bearer token or runtime key is included in the returned status.

This code includes no provider URL, API credentials, auto startup, network client, provider send command, receiver install or real test recipient. A test gateway may produce a matching claim, but that **never certifies live network evidence**. The successful internal result `QL514_ONE_SHOT_READ_ONLY_ACCEPTED_CLAIM_FIELD_HOLD` must not be called a genuine carrier/SMTP acceptance. The contract intentionally reports independently witnessed provider acceptance as false.

## Preconditions for future real field acceptance — not satisfied by CI

Before an original authorized field test, a real provider owner must independently verify the approved HTTPS endpoint, CA/TLS pin from QL-512, source/provider/owner key enrollment and revocation from QL-513, approved scoped test recipient, channel consent, exact message version and test purpose; store any private provider authentication strictly on the original protected server, not in GitHub or chat. A genuine provider owns the test receipt and must provide an independently verifiable original network receipt/transaction ID. An actual approved test send would require **additional separate explicit authorization and provider-scoped send credentials** outside QL-514; the source does not send.

No non-Comms tenant, staff, provider or source receives blanket authority. QL-340C remains OFF/UNAUTHORIZED; no autonomous sends or provider credentials are provisioned.

## Safety tests and promotion

Linux and Windows Node tests cover prepared source identity, exact digest/consent scope, provider accepted vs delivered distinction, owner signature and expiry, read-only credential permissions, forged signer, replay, stale message, duplicate atomic claims, dropped gateway, malformed provider response, lost/duplicate read and **zero gateway send() invocations**.

Release requires complete protected `dev` CI, protected `main` CI, and post-merge exact-main Linux/Windows/Worker JS/CSS parity success. **Code GREEN never substitutes real provider ACCEPTED.**

## Next build

QL-515 — Distinct Provider Delivered Callback, with replay-safe accepted-then-delivered correlation.
