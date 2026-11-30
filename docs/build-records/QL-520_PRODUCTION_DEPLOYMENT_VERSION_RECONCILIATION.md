# QL-520 — Production Deployment & Version Reconciliation

**Source of Truth:** Rosevear_All_Applications_Source_of_Truth.md (26 November 2026), Three Masters / Build order and release evidence.  
**Scope:** Comms Hub only. Read-only investigation and a source-backed visual label correction. No provider, Supabase, Cloudflare, worker, customer or original-device mutation.

## Observed before this change

- GitHub `main` latest QL-519 commit observed: `476eaf32ae79c31cec5b4b519c5b465b0960b03f`.
- Owner Cloudflare screenshot lists a QL-519 Workers Builds entry **Ready**, version prefix `1d247d8a`, main branch; an active deployment card reports **0% traffic**. The screenshot does **not** establish exact commit-to-version equivalence, which version serves requests, or external release acceptance.
- A public application screenshot shows **PREVIEW MODE**, no six-app connections, and a header `◆ Rosevear Comms Hub · QL-313`.
- This header is literal source in `app/src/operator/OperatorShell.tsx` and was a QL-313 *responsive layout milestone*, not a dynamic app release identifier. QL-520 explicitly clarifies that it does **not** report current deployed version.
- GitHub dev and main diverged substantially at inspection. Never fast-forward, force-push, reset, copy the entire branch, or merge unrelated historical changes under QL-520.

## Required evidence for code Production GREEN

1. Record exact GitHub `dev` and `main` commit SHAs and independent successful feature/dev/main checks (Linux app typecheck/build/test, Windows security where applicable, QL-520 regression, existing no-send guards).
2. Record Cloudflare **active traffic-serving** Worker version ID, actual traffic percentage and its build/source SHA, not merely a green build in rollout history.
3. Verify the Worker build's GitHub commit matches the exact intended `main` SHA. Inspect deployment artifact JS/CSS SHA-256 parity with the promoted source build; preserve a redacted readback/receipt or mark **UNVERIFIED**.
4. Open the public Worker and the intended /#/master journey in fresh sessions, record page load and genuine release identifier if available. Do not use the old QL-313 header as release proof or assume that a page load demonstrates authenticated admin access.
5. Keep these states separate: **code CI GREEN**, **Worker built READY**, **traffic-serving version verified**, **authenticated role journey demonstrated**, **independently witnessed original-device or provider result**, **live customer delivery**.
6. If Cloudflare build-minutes are constrained, stop instead of forcing a redeploy. A stopped, skipped, or 0%-traffic build is not independent evidence of production serving.

## Hold conditions

- Private original Windows QL-340C receiver remains OFF.
- All six app-to-app connections and provider/TEST messages remain HOLD pending independent authorization. No DNS, TLS handshake, customer send, secret access, client or service start is authorized.
- Synthetic CI tests, screenshots and local browser samples are **not** owner AAL2 membership, production provider receipts or original-device field witness.
- Until the external Worker traffic/source/artifact readback is available, **QL-520 is not production verified GREEN**, even if GitHub PR CI passes.

## Minimal regression

`cd app && npm run check && npm test -- --run && npm run build`

Focus: `app/src/operator/__tests__/ql520ReleaseClarity.test.ts`.

A clean comparison can use GitHub compare/PR diffs to confirm only the QL-520 header clarification, regression and this note changed. No permission to merge a diverged `dev` history into `main` through this narrow task.

## Future

The planned QL-521 Dual-Owner Authentication & MFA Completion is **not authorized by this build**. Do not start it automatically. Report remaining authorized backlog separately from the proposed QL-521–QL-549 roadmap.
