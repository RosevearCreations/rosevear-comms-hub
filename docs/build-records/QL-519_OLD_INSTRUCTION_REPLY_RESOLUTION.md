# QL-519 — Old-Instruction Reply Resolution

**Rosevear Comms Hub · 29 November 2026 · Seventh and final authorized backlog build QL-513–519.**

## Actual operator outcome

The existing authenticated, RLS-protected QL-503 Comms delivery-history page now includes a staff-only **Old instructions — unresolved staff review** section. It groups by exact source application, tenant digest, thread digest and message key. For the Camp Rosevear arrival gate example, a signed `INBOUND_REPLY` event that references version 1 after version 2 exists is shown as **unresolved**, explicitly identifying the old and latest version. The queue is a **read-only projection** of existing signed metadata, not a new persisted database queue.

Staff must review the old response against current instructions in the **owning application** and separately verify guest consent and recipient before any separately authorized follow-up. No provider connection or automatic corrective message is created, and no customer contact or human read is claimed. A missing original RLS grant or absent real inbound evidence displays HOLD/empty rather than manufacturing a reply.

## Bundle-budget repair

The read-only QL-519 review component is **code-split using React.lazy/Suspense**. Its model and UI load only when the existing authenticated QL-503 history is READY. This preserves the existing QL-329 **3,500,000 byte JavaScript asset limit**. We do not raise limits or suppress the legacy QL-336A fail-closed release gate. The initial candidate exceeded the limit by 4,188 bytes; the corrected candidates must pass the unchanged asset budget before merge.

## Safety and acceptance

- Uses only `ql503ReadOwnTenantHistory` with server-side RLS and original authenticated `operator` or `auditor` access. A public brand/organization selector cannot create a grant.
- Fail closed on wrong source/tenant, duplicate message versions, invalid signed-event metadata, malformed timestamps, untrusted source reply signer, unmatched old version, or invalid QL-518 timeline evidence.
- Requires actual original latest source version in the currently loaded 25-message view; gaps remain HOLD, not claimed resolved.
- Maintains separation between saved, provider ACCEPTED claim, provider DELIVERED claim, signed inbound reply claim, and human acknowledgment.
- Results explicitly state `staffQueuePersisted:false`, `actualGuestReplyIndependentlyVerified:false`, `providerDeliveredVerified:false`, `correctionSent:false`, `customerAcknowledged:false`, `writePerformed:false`, `canSend:false`, `automaticResolution:false`.
- No customer details, message bodies, provider secrets, service keys or private original Windows evidence appear in the public UI.
- Windows and Linux CI exercise source/no-send boundaries. Linux Vitest covers Camp Rosevear gate v1/v2, current-version replies, forged/duplicated evidence, denied tenant grants, foreign tenant isolation, and multiple unresolved staff cases.

## Required original field evidence — HOLD

QL-517 and QL-518 established that the real Comms database had **no active staff grants, signed customer messages or inbound provider evidence** at the time of their independent review. Until genuine owner-approved sessions, source grants, consenting recipient and signed real delivery/inbound callbacks exist, **the UI cannot show an actual guest reply**. The code does not silently grant roles, contact a provider, start a worker or enable the QL-340C TEST receiver.

A real durable staff resolution write and authorized corrective send require separate role, provider, recipient consent and physical original-device authority; they are **not** authorized or implemented by QL-519. This keeps customer journey evidence honest.

## Release sequence

QL-519 code production is GREEN only after protected `dev` candidate tests, `dev` merge, protected `main` candidate tests, `main` merge and exact-production-`main` Linux, Windows and Worker JS/CSS SHA-256 parity success. No additional build is authorized by this document.

**Backlog result:** QL-513 through QL-518 already merged and code-verified; QL-519 closes the requested seven-build backlog. **Next proposal remains frozen** pending the owner's next authorization.
