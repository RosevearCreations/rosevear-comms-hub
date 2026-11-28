# QL-508 — Original Windows Worker Presence and Controlled Pilot Authority Review

28 November 2026. Comms Hub only. Starting protected main baseline: QL-507.

## Implemented in source

- A safe original-Windows-only manual --inspect command invokes exactly sc.exe queryex Rosevear-CommsHub and reports candidate Windows service status and PID. It does not install, start, stop, enable, repair, configure or grant a service. Missing or denied query yields UNKNOWN, not installed. --status is offline everywhere; all activation/send flags return HOLD.
- A private, pure review verifier checks prior QL-507 five distinct Ed25519 issuer/signing keys and a sixth distinct original-owner review key. Prior issuer/tenant/version/provider ACCEPTED and signed observer packets must be current, exact scope and unexpired.
- The new owner review signature binds original source, tenant, message version, witnessed observation digest and a fresh, sanitised local service candidate snapshot. It is strictly REVIEW_ONLY_NO_ACTIVATION with customerSendApproved=false and receiverEnableApproved=false. Replay, altered tenant, forged/expired/reused keys, unknown/stopped service and unrecognised modes fail closed.
- Positive isolated fixture tests return QL508_SIGNED_PREPARATORY_AUTHORITY_REVIEW_FIELD_HOLD. A signed payload does not physically attest an original PC, running service credentials, provider delivery or human read. In CI even RUNNING/PID observations are fixtures, not actual original-host proof.
- Tests on Linux and Windows and the QL508 offline CLI are appended to the existing protected application CI; public Worker assets require exact-main JS/CSS parity.
- A 25-build QL-509–QL-533 gap-driven roadmap is committed under docs/roadmaps/QL-509_QL-533_GAP_DRIVEN_COMMS_ROADMAP.md. It centres real Site 12 versioned customer communications, incident and provider delivery outcomes rather than signing-only milestones.

## Physical field remains HOLD

The original Windows service name, process/runtime identity, independently witnessed physical custody, private service-role credential custody, actual independently operated provider endpoint, accepted/delivered callback, inbound guest reply and supervised customer/test-recipient consent have not been verified by source CI. QL-340C TEST receiver must remain OFF unless separately authorised.

## Optional owner read-only Windows check (not needed for code GREEN)

Only on DESKTOP-AE894KC under Ree's original Windows session, in PowerShell, if no pending local edits:

    Set-Location C:\rc470
    git status --short
    git fetch origin main
    git switch main
    git pull --ff-only origin main
    node .\runtimes\master-discovery\ql508-original-host-cli.mjs --status
    node .\runtimes\master-discovery\ql508-original-host-cli.mjs --inspect

If git status shows any edits, stop before git switch/pull. No force/reset, no secret paste, no receiver start, no equipment restart.

## Release acceptance

Dev candidate Linux+Windows GREEN, dev merge, main candidate Linux+Windows GREEN, main merge, and post-merge exact main Linux/Windows plus Worker JS/CSS SHA-256 GREEN. Report field HOLD separately from source Production GREEN.

## Evidence sources

- 26 Nov 2026 Rosevear_All_Applications_Source_of_Truth (2)(3).md, Three Masters, Comms and distinct customer journey.
- Live Comms issues #1041, #1038, #947, #967, #972, #893.
- QL-507 original worker preflight and QL-506 enrolment and signed readback source.
