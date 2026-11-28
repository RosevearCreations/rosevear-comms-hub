# Rosevear Comms Hub — Gap-driven QL-509–QL-533 Build Roadmap
28 November 2026 • 25 proposed builds following QL-508 • Comms-owned scope

Evidence: 26 Nov Rosevear_All_Applications_Source_of_Truth (2)(3).md, current repo issues #1041, #1038, #967, #972, #947, #893, and QL-507 source/CI. A proposal is not an implemented feature or verified field outcome.

## Build selection and authorization
Select the first broken workflow step with operator/customer benefit. For every build, test app, role, tenant, device and source SHA; record mock vs genuine, exact CI, redacted outcome and remaining field witness. Run tests autonomously using permitted sample tenants. Do not wait for other application releases. The owning business keeps PII, pricing, ledger and consent decisions.
GitHub main GREEN is code acceptance only. Real provider send/delivery, independent Windows host witness and human acknowledgment each need their own genuine evidence. QL-340C TEST receiver remains OFF until independently authorized. No secrets in source/issue/CI logs.

| Build | Deliverable | Minimum measurable acceptance | Open gap |
|---|---|---|---|
| QL-509 | Original-host service identity baseline | Verify Windows worker service name, PID, startup policy and exact repo SHA without changes; missing service reports UNKNOWN/HOLD. | #1041 #947 |
| QL-510 | Supervised worker install and rollback contract | Dry-run and reversible installation checklist for Comms worker ONLY; never arm QL-340C. | #947 #1041 |
| QL-511 | Independent device witness custody | Record witness identity, signed snapshot provenance and expiry; CI/mock cannot count as physical proof. | #1041 |
| QL-512 | Private provider endpoint and TLS pin audit | Validate owner-approved endpoint, CA pin and expiry without sending a message. | #1041 #1038 |
| QL-513 | Source/provider signer and recipient custody | Reconcile distinct signers, test-recipient consent, service credential scope and revocation without publishing secrets. | #1041 #1038 |
| QL-514 | Controlled one-shot provider acceptance pilot | Record real approved test recipient and genuine provider ACCEPTED network evidence, no invented delivery. | #1038 |
| QL-515 | Distinct provider delivered callback | Correlate provider DELIVERED callback with accepted request using replay-safe identifiers. | #1038 |
| QL-516 | Actual inbound reply capture | Link genuine test reply to original sender and version without crossing tenants. | #1038 |
| QL-517 | Live tenant/staff role and RLS acceptance | Verify original staff account and tenant grants in separate browser sessions, deny other tenants. | #1041 #1038 |
| QL-518 | Versioned customer communication timeline | Separate saved, accepted, delivered, acknowledged, superseded, replied and unresolved. | Source of Truth |
| QL-519 | Old-instruction reply resolution | Camp Rosevear arrival gate v1/v2: old reply reaches current-version staff queue. | Source of Truth #1038 |
| QL-520 | Tenant-specific consent and preferred channel | Server checks preference, purpose, brand, expiry and opt-out at send and retry. | Source of Truth |
| QL-521 | Cancellation and filled-slot suppression | Cancelled add-on and filled offer cannot escape stale queue. | Source of Truth |
| QL-522 | Disputed invoice-line reminder holds | Hold disputed amount reminders; allow eligible undisputed approved notices. | Source of Truth |
| QL-523 | Version-aware delayed retry recovery | Recheck status, version, sender rights and expiry following provider outage. | Source of Truth |
| QL-524 | Dead-letter recovery and operator disposition | Durable exception to assigned case, review and bounded retry with no automatic resend. | #1041 |
| QL-525 | Signed aggregate Sysop telemetry producer | Publish measured non-PII queue, ACK/failure, latency and freshness; null unknowns. | #967 |
| QL-526 | Independent Master receiver ACK and replay proof | Require separately verified genuine ACK, no inferred seven-app connections. | #967 #972 |
| QL-527 | Tenant-safe source sampling and protocol 1.1 | Independently signed per-source status and purpose; no lockstep across apps. | #972 |
| QL-528 | Comms incident correlation and aging | Associate provider outage, delayed replies and failed receipts with operator incidents. | #1041 #967 |
| QL-529 | Master and operator permission-separated dashboards | Shell views technical health; staff see own tenant communications only. | Source of Truth #1041 |
| QL-530 | Accessible cross-device customer support desk | Signed-in tablet/mobile/desktop reply triage, keyboard and error recovery. | Source of Truth |
| QL-531 | Branded domain and mailbox onboarding witness | Verify real external enquiry and reply under owner-controlled domain and tenant. | Source of Truth |
| QL-532 | True end-to-end Site 12 communication rehearsal | Mobile guest plus staff tablet, gate v1/v2, old reply, cancellation, opt-out and outage. | Source of Truth #1038 |
| QL-533 | Release-to-journey evidence and safe branch cleanup | Match code SHA to observed customer outcome; recheck merged-only branches, preserve unknown heads. | #893 Source of Truth |

## Phases and stop conditions
QL-509–513: Original Windows runtime evidence and independent custody; physical approval remains HOLD until observed.
QL-514–519: First real approved provider receipt, reply and Site 12 old-version operator case.
QL-520–524: Consent, version and outage-safe message suppression and recovery.
QL-525–529: Fresh aggregate-only, signed cross-Master telemetry and tenant-safe operations.
QL-530–533: Usable case desk, branded mailbox trial, Site 12 journey and evidence/branch quality.

## Exact release gate
Candidate dev and main PRs must each pass Windows, Linux and new scope tests. Merge dev, then main, then require exact main GitHub CI Linux/Windows and public Worker JS/CSS SHA-256 parity before code production GREEN. Do not mark original service or provider delivery operationally GREEN based on a signed claim, unit test, GitHub PR or CI.

Queue after QL-508: 25 proposed builds. Reassess sequence against the first verified failure; no feature count or percentage is accepted without the named baseline and observed sample.