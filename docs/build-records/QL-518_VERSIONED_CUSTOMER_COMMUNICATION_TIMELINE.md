# QL-518 — Versioned Customer Communication Timeline

**29 November 2026 · Rosevear Comms Hub · Original authenticated QL-503 operator inbox.**

QL-518 adds a source-tenant and thread-scoped version timeline to the existing `Ql503DurableDeliveryHistory` UI, using original RLS-protected saved message versions and signed receipt evidence—not a second database or customer message service.

The timeline presents **Saved**, **Provider ACCEPTED claim**, **Provider DELIVERED claim**, **Inbound reply claim**, **Superseded version**, and **Old-version reply requiring staff review** as distinct events. It displays original version vs latest source version, refuses duplicate/forged signer metadata or a DELIVERED event before ACCEPTED, and does not invent a provider delivery, customer read, acknowledgement, or contact.

A reply to version 1 after version 2 is saved stays tied to version 1; the staff-facing timeline warns that a current-instruction review is needed. The UI remains accessible, read-only, tenant-scoped and no-send; there are no new operator grants or message bodies. No automatic guest response is issued.

Independent connected Comms Supabase read-only checks on Nov 29, 2026 found **zero active QL503 staff grants, zero signed customer message versions and zero provider receipt events**. CI fixtures alone are not real customer delivery, and real signed-in tenant/operator/customer and real provider receipts remain **FIELD HOLD**.

This code release requires protected `dev` and `main` candidate Linux/Vitest and Windows tests, followed by exact-main Linux, Windows, and Worker JS/CSS SHA256 parity. Real-world customer-received evidence is separately necessary.

**Next queued:** QL-519 — Outdated-Instruction Reply Resolution.
