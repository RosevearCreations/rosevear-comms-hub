# QL-511 — Independent Device Witness Custody

**28 Nov 2026 · Rosevear Comms Hub only · Grounded in Source of Truth, QL-510 protected baseline and issue #1041.**

## Objective and actual implementation

QL-511 prepares a **private, metadata-only chain of custody** for original Windows device evidence. It does not create a physical witness or certify a running installed service.

- The read-only original-host CLI creates a unique 256-bit random *unsigned* five-minute challenge tied to the exact QL-510 source release SHA and canonical QL-510 plan digest, only for the original `DESKTOP-AE894KC` Windows account Ree. The challenge cannot override QL-510 HOLD, install anything, enable service startup or send messages. Its purpose and receiver state explicitly remain **NOT INDEPENDENTLY OBSERVED**.
- A private verifier requires **two different, independently pre-pinned Ed25519 public keys**, one for an independent on-site observer's *claim*, one for the original owner's *custody review claim*. It rejects reused keys, forged signatures, wrong host/service/source SHA, mismatched observer/owner digest chains, extra packet fields, stale claims, altered scopes, claimed send/receiver authorization and recent challenge/witness replay digests.
- Only **redacted evidence SHA-256**, case digests, signer fingerprints, challenge/packet digests, source SHA and metadata are returned. No executable paths, owner private keys, raw images, employee/service credentials, service logon identities, customer data or private original-device files are written or included.
- A passing signed fixture returns `QL511_TWO_SIGNED_CUSTODY_CLAIMS_FIELD_HOLD`, **NOT** `FIELD_CERTIFIED`. Signing a claim is not proof of human attendance, physical hardware identity, service process binary authenticity, provider delivery, independent key enrollment or independent durable replay readback. All those gates remain **HOLD**. A caller-provided prior-digest list is only a local duplicate check, **not** a trusted durable anti-replay registry.
- CI runs positive/negative test fixtures on Linux and Windows; the CI-created sample signatures and fabricated simulated original-host observations **MUST NOT be counted as independent field proof**.

## Field prerequisites — not inferred from source tests

1. **Independent reviewer:** an actual observer who is not the process owner, source signer, provider signer or service identity, and whose *public key fingerprint* is independently enrolled and recorded via a separately approved, private owner channel. A second separately enrolled owner public key is required. CI fixture keys do not qualify.
2. **Original device:** an actual, supervised read-only look at the physical `DESKTOP-AE894KC` host and the genuine `Rosevear-CommsHub` service, its image/process and credentials **without exposing secrets**. Names or a PID alone do not prove this.
3. **Private custody:** privately protected immutable evidence, timestamps, independent evidence provenance, reviewer enrollment/refutation, key revocation and a durable nonce/replay ledger **outside GitHub CI and public issues**. A signed digest must be matched to the actual witnessed privately retained evidence. The QL-511 source does *not* provide this storage or enrollment; only the review contract.
4. **Safety:** existing service configuration, startup, backups and original owner keys remain untouched. QL-340C TEST receiver stays OFF/UNAUTHORIZED. No customer message, remote reboot, automated startup or delivery claim is permitted.

## Read-only owner procedure — optional after QL-511 code GREEN

On the **actual Windows computer DESKTOP-AE894KC**, sign in as **Ree**. Open PowerShell. Verify the repository:

```powershell
Set-Location C:\rc470
git status -sb
git remote -v
```

The remote must be `RosevearCreations/rosevear-comms-hub`. **If there are local changes, stop**. Do not reset, discard, or force-pull. If it is clean:

```powershell
git fetch origin main
git switch main
git pull --ff-only origin main
git log -1 --format="%H"
node .\runtimes\master-discovery\ql511-original-host-challenge-cli.mjs --status
```

After this QL-511 source build reaches **exact-main GREEN**, paste its *complete 40-character production commit* in the following read-only command. Do not use the QL-510 commit:

```powershell
$mainSha = Read-Host 'QL-511 full 40-character main production SHA'
node .\runtimes\master-discovery\ql511-original-host-challenge-cli.mjs --challenge $mainSha
```

`--challenge` produces metadata only; it **does not** enroll a signer, scan hardware, save a photo, write a journal, acquire credentials or grant permission. Valid challenges are short-lived and cannot be accepted after expiry. Any missing service/source metadata remains HOLD; **stop and preserve the original installation**. No service installation or receiver start is necessary or appropriate to execute this check.

### Proper future supervised physical witness ceremony (requires separate original-owner authorization)

The owner first authorizes the reviewer and exact observation window through a private channel. The independent person physically checks machine identifiers and the genuine Comms *worker* executable/process against a signed previously approved inventory (with sensitive original data kept local), independently records an observation, and calculates its redacted evidence digest. The reviewer signs the exact challenge and evidence digest using their **own** externally enrolled private key. Separately the owner signs a *review-only* acknowledgment over that observer packet digest with an independently enrolled owner key.

An independently controlled private evidence ledger must then perform key enrollment and revocation checks, challenge nonce consumption, signature freshness checks, actual evidence readback and owner/reviewer role separation. **This ledger and ceremony are not implemented by QL-511, so physical field status is still HOLD.** No private keys, executable paths, personal identifiers or original evidence photos belong in GitHub issues or chat. Neither signer can authorize service startup, receiver activation, a provider send or a restart via QL-511.

## Code release acceptance vs field proof

**Protected `dev` and `main` and exact-main Linux/Windows/Worker SHA-256 checks** certify QL-511 *source code*. **Independent original-device custody, human observation and real provider delivery** require separate real-world evidence; no synthetic test fixture can become live proof.

## Next queued

**QL-512 — Private Provider Endpoint and TLS Pin Audit:** audit owner-approved endpoint, CA pin and expiry without a live send or invented DELIVERED acknowledgment.
