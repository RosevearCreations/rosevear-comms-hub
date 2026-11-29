# QL-517 — Tenant and Staff RLS Acceptance Preflight

**29 Nov 2026 · Comms Hub only · Source-of-Truth and field issue #1041.**

## Verified existing database, no fabricated users

QL-517 uses the existing Supabase Comms Hub tenant grants and scoped delivery history rather than creating a second role system. An **actual read-only inspection** of connected project `gxujcwpktaickcgzyvnu` on 29 November confirmed:
- All four original Comms receipt tables (`ql503_tenant_read_grants`, `ql503_delivery_messages`, `ql503_delivery_evidence`, `ql505_receipt_exceptions`) have RLS **enabled and forced**, and one or more policies.
- `anon` has no readable columns; `authenticated` has read-only selected columns; anonymous/authenticated table or column writes are not granted.
- There are **zero active tenant grants, zero saved message versions, zero evidence records and zero receipt exceptions**. No original account/operator/guest journey can be honestly certified as live today.

## Code result

`ql517-tenant-role-rls-preflight.mjs` checks an externally supplied bounded pg_catalog policy projection and a negative/positive scenario matrix: original signed-in operator, auditor, foreign-tenant and foreign-app denial, anonymous denial, revoked grant and expired session. A missing RLS requirement, an anonymous read, any direct write grant, a duplicated/missing role case or zero active tenant grants fails closed. Signed-in test fixtures can only report `QL517_RLS_METADATA_AND_FIXTURE_MATRIX_FIELD_HOLD`—**never** genuine physical account access. CI does not seed a production grant or fabricate a browser login.

## Remaining real-world field acceptance

An independent original source owner must approve a real test staff operator and auditor identity plus exact active tenant grants. Then a genuine, permanent, independently operated signed-in browser session must verify the RLS owner read and wrong-tenant/anonymous/revoked denial, on desktop and mobile, without service-role privileges. The current database has no eligible users/grants; actual certification remains **FIELD HOLD**. Do not copy private sessions, JWTs or customer data to GitHub or chat. QL-340C stays OFF/UNAUTHORIZED.

Protected `dev`, `main`, CI Linux+Windows safety and exact-main Worker asset SHA-256 parity are required for **code production GREEN**.

**Next queued:** QL-518 — Versioned Customer Communication Timeline.
