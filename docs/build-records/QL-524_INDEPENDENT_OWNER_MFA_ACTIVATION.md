# QL-524 — Independent current-AAL2 owner enrollment, no duplicate signing ceremony

**Scope:** owner membership activation only, never private source TEST, six-app integration authority, business data or local Windows device control.

## Why

Ree and Jack each have verified Supabase Auth TOTP and active independent AAL2 sessions. QL-369 previously demanded original Ed25519 signing-key decryption and two rounds of offline signature work even to activate these original owner memberships. This alternative removes repeated signing-key prompts without pretending that MFA is an Ed25519 signature.

## Owner-visible operation

1. The migration and protected Edge function must first be deployed and verified together with the owner portal. Do not deploy the new UI before the database migration.
2. Ree and Jack each use their **existing** individually authenticated Supabase AAL2 session on their own computer to click **Approve my owner membership with MFA** and confirm the narrow purpose. This is not a new MFA enrollment, password reset or privileged service credential. Each approval expires after 30 minutes.
3. The server independently checks both registered original Auth UUIDs, two distinct current AAL2 sessions and verified TOTP factors, exact two inactive owners/principals, exactly six held application shells, single-use activation, and absence of a prior QL-369 receipt. It activates both owners atomically on the second approval and writes an audit receipt explicitly labelled `TWO_DISTINCT_CURRENT_AAL2_OWNER_APPROVALS`.
4. The legacy QL-369 signed-file path stays available as a **separate** optional method, not an interchangeable or forged signature receipt.
5. The progress readback presents either activation provenance truthfully. All six peers remain `DISCONNECTED / HOLD`, no customer, device or private TEST authority is added.

## Required release verification

- Exact protected CI (app tests, negative auth/RLS checks, security review and source audit) and approved `dev` then isolated `main` promotion.
- Transaction-wrapped SQL dry run against intended Comms Supabase project, with clean rollback. **This is not production migration application.**
- Apply migration before Edge deployment; deploy verified Edge function with `verify_jwt=true`, fixed Worker origin and existing service-role server-only boundary. Recheck frontend after migration, and verify an unrelated Auth user cannot approve.
- Test first genuine AAL2 owner's approval remains pending; second distinct AAL2 session activates exactly two membership rows once. Reject stale/revoked sessions, same session, wrong UUID, already activated and mixed legacy receipts. Inspect the audit and original six peer HOLD rows.
- Separate from owner enrollment, establish per-service authenticated issuer/workload identity and genuine signed read-only TEST receipt before any source HOLD changes. Never fabricate keys, signed receipts, owner sessions or synthetic customer data.

## Operational status

This build is a proposed implementation until a protected merge, real deployment, and both distinct owner clicks are confirmed. No live owner membership or source connection should be claimed active merely because the code or SQL compiles.
