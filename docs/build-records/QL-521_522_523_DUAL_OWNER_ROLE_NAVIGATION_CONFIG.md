# QL-521–523 — Dual-owner assurance, role-scoped workspaces and nonsecret settings

**Owner authorization:** 30 November 2026, one coordinated three-build release; dev then scoped main, with one consolidated report.  
**Source of Truth:** `Rosevear_All_Applications_Source_of_Truth.md`, 26 November 2026 — Three Masters, safe tenant separation, independent signed source evidence and separate deployment/field acceptance.

## QL-521 — Dual-Owner Authentication & MFA Completion

The existing `#/master` owner route already checks Supabase server identity, independent Source/Master owner organization records, TOTP factor and AAL2 assurance, and the separately signed QL-369 activation ceremony. QL-521 completes a **clear, current, fail-closed read-only checklist**, using the protected short-lived QL-370 snapshot, with independent steps for Ree, Jack, the matching original intent, and the two owner membership records.

- Unauthenticated, AAL1, stale, forged, cross-role, inconsistent or failed snapshots never become peer approval or customer access.
- Master owner and Source owner use separate accounts. This UI never signs for, enrolls, resets factors for, or impersonates the other owner.
- QL-369 original-device evidence and explicit owner decisions are **still required** to activate owner memberships; this software build does not fake their completion.
- The portal remains inaccessible without prior server-verified owner identity and AAL2.
- Live project aggregate readback at implementation: 2 Supabase Auth users, **0 active master principals, 0 active owner memberships**. This is not proof of account ownership, session MFA or successful activation.

## QL-522 — Operator Shell, Navigation & Role-Based Workspaces

Use existing authenticated Master shell and operator navigation. Keep source-owner sections (overview, six-shell status, I.T., nonsecret readiness, getting started); allow an additional **read-only master review** section only for the server-verified `master` role. Do not simulate unsupported Staff/Senior/Customer authorization. Never use client-side navigation as actual permission for source or tenant data. The existing source app and tenant RLS rules remain authoritative.

The public `#/ ` preview remains separate and disabled, and no customer data or private provider action is exposed.

## QL-523 — Protected Settings, Variables & Secrets Readiness

Add a **read-only nonsecret build inventory** to `#/master`:
- Owner Auth enablement and expected browser-public Supabase Auth URL / publishable-key presence.
- Separate optional hosted customer-read flags, still disabled by the default production environment.
- Auth AAL2 from the current session only; independent peer and original source approvals remain unverified.
- Server/provider credentials and original Windows keys are **not inspectable** in the browser, never entered or requested.
- QL-340C original private receiver OFF, all six source connections HOLD and no customer messaging.

No environment write, secrets read, network scan, provider call, auth enrollment, database migration or original-host change is part of this release.

## Acceptance and evidence

- Vitest QL-521: separate source/master principals, stale or cross-role snapshot denial, AAL1 denial, active dual-membership still cannot activate a connection.
- Vitest QL-522: source cannot see master-only review navigation; role switching in browser is not enabled.
- Vitest QL-523: browser inventory shows **names and states only**, never values or operations; forbidden hosted-data flags cannot authorize customer operations.
- Update QL-374 rendered navigation test for QL-521/522/523, preserving keyboard focus and accessible section labels.
- Python `scripts/ql521_523_guardrail_checks.py` inspects explicit nonsecret/no-send, gate and navigation invariants.
- Full Linux Vite/TypeScript/Vitest/Python, Windows original-host safety CI, Supabase preview and exact-main public Worker asset parity must be GREEN before software release certification. Never use a feature PR build alone as production traffic-serving evidence.

## Explicit field HOLD

A code release is not Ree or Jack's live MFA ceremony; both owner sessions and signed original-device evidence require separately observed owner actions. Do not activate six integrations, QL-340C, private gateway, outbound SMS/email, credentials or tenant privileges; do not invent private provider or original-device witness evidence. A future authorized customer communication pilot must use real independent grants and controlled test recipients.

**Queued after this batch:** proposed QL-524 Release Health, Regression & Evidence Dashboard — not automatically authorized.
