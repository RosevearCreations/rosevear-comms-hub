# QL-513 — Source/Provider Signer and Test-Recipient Custody

**29 November 2026 · Comms Hub only · Gap issues #1041 and #1038 · follows QL-512 exact-main code GREEN.**

## Goal and actual delivery

This is a **private, no-send, offline custody review** of a test recipient, a consent-receipt hash, distinct source and provider signers, a separately scoped receipt-only service credential and an original owner review signature. It does **not** send test messages, install a service, start QL-340C or approve a live provider.

### Three separately signed metadata-only packets

1. **Source packet:** approved `sourceApp` (`icamp`, `yw`, `rosiedazzlers`, or `devilndove`), exactly scoped tenant and test-recipient SHA-256 digests, consent receipt and message digests, exact original source revision, message version, channel, permitted test purpose and short issue/expiry. No body, address, phone number, email or authorization to send.
2. **Provider packet:** source-packet digest, provider-account digest, matching recipient and channel, separate **service credential public-key SPKI fingerprint**, `['receipts.read']` as the exact credential scope claim, credential expiry, no provider ACCEPTED or DELIVERED claim, and signed freshness. A send/dispatch permission, stale credential or mismatched source is denied.
3. **Owner review packet:** source/provider packet digests, redacted separately approved test-recipient and consent digests, exact brand purpose/channel, consent-current *claim* and null withdrawal timestamp. No transfer of authority and no customer-send approval.

The verifier checks **three different Ed25519 signer fingerprints** (source, provider, owner), plus a **fourth distinct service-credential public fingerprint**, against externally supplied independent trust pins. A supplied revocation list is validated and any matching signer or credential denies the review. A self-supplied revocation list is **not** a durable independent revocation ledger.

Valid self-consistent signatures produce `QL513_SIGNED_SIGNER_RECIPIENT_CUSTODY_CLAIMS_FIELD_HOLD`. Signed evidence shows the packet owners possessed the relevant private keys, **not** that real customers consented, that their contact details match the digests, that the provider actually enrolled the keys, or that the provider's credential exists and can access receipts. Tests using fixture keys cannot certify any live field outcome.

## Field gaps and permissions

**FIELD HOLD** until a separate independently operated enrollment and revocation authority, genuine original source/provider/account identity, approved test-recipient identity and channel-specific opt-in, original tenant/staff authorization and service-account access can be witnessed. No customer message may be sent merely to turn a code status GREEN. QL-340C TEST receiver stays OFF/UNAUTHORIZED. No keys, customer addresses/phone numbers, raw provider API URLs, login identities or service account credentials are stored or printed.

### Optional original-Windows read-only review

On the genuine **DESKTOP-AE894KC** signed in as **Ree**, use PowerShell. Only if the local worktree is clean and the remote is the expected Rosevear Comms Hub repository:

```powershell
Set-Location C:\rc470
git status -sb
git remote -v
git fetch origin main
git switch main
git pull --ff-only origin main
git log -1 --format="%H"
node .\runtimes\master-discovery\ql513-original-host-offline-review-cli.mjs --status
```

**Do not discard local edits or force checkout.** The code-GREEN check above needs no field input or manual owner action.

If an independently authorized private test-provider/source/consent evidence file has already been assembled by actual custodians, the optional **offline** review reads the following local-only file:

```text
C:\Users\Ree\AppData\Local\Rosevear\CommsHub\Private\ql513-signer-recipient-offline-evidence.json
```

This exact JSON envelope contains only 15 keys: `sourcePacket`, `providerPacket`, `ownerPacket`, `sourcePublicKeyPem`, `providerPublicKeyPem`, `ownerPublicKeyPem`, `expectedSourceSignerPin`, `expectedProviderSignerPin`, `expectedOwnerSignerPin`, `expectedServiceCredentialPin`, `revokedSignerFingerprints`, `expectedSourceApp`, `expectedTenantDigest`, `expectedTestRecipientDigest` and `expectedProductionSha`. Each packet has strictly its named schema and one Ed25519 base64url signature. **Do not create pretend evidence or publish private values to GitHub/chat.**

```powershell
node .\runtimes\master-discovery\ql513-original-host-offline-review-cli.mjs --review
```

If the file or independent field witness is missing, the output correctly stays HOLD. No network, recipient contact, credential loading or QL-340C service change is attempted.

## Regression and protected production gates

Node tests cover valid offline signatures that still HOLD, signer key isolation, re-used key and forged signatures, source/brand/tenant/recipient scope, expiry, absent or withdrawn consent, mismatched send channel, wrong revision/version, read-only credential permission, revoked credential/signers and tampering. Linux and Windows CI and exact merged `main` Worker parity must pass before calling **code-production GREEN**.

## Seven-build clearance batch

QL-513 is the first of the next seven roadmap builds QL-513–QL-519. **Next:** QL-514 — Controlled One-Shot Provider Acceptance Pilot. QL-514 cannot claim actual provider ACCEPTED on simulated packets or enroll a real test recipient without independent owner permission. Code release must preserve this distinction.
