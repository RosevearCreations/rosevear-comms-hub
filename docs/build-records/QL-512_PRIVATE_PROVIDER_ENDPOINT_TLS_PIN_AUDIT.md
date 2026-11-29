# QL-512 — Private Provider Endpoint and TLS Pin Audit

**29 November 2026 · Rosevear Comms Hub only · Source of Truth and gap register issues #1041 / #1038.**

## Scope and results

QL-512 implements **offline, private, no-send evidence validation**, not a live provider connection. Code review does not establish a real provider URL, approve a customer send or permit QL-340C receiver activation.

- A signed, owner-scoped policy identifies an **explicit owner-approved HTTPS origin and fixed request path**. The audit refuses HTTP, nonstandard ports, credentials in URLs, query strings, fragments, redirects, raw IPs, loopback, dot traversal, ambiguous Unicode/punycode and unapproved source-path changes. It **does not choose or invent a provider URL**.
- A separate independently pinned reviewer signature binds the exact owner policy packet to an **externally supplied certificate snapshot**. Distinct Ed25519 owner and reviewer public-key pins, their claimed enrollment fingerprints, freshness, expiry, role separation and no-authorization scope are validated. Two CI test signers do not count as independent field enrollees.
- Node's `X509Certificate` checks the supplied leaf/CA certificate signature chain, self-signed CA validity, CA flag, hostname SAN match with wildcards disabled, leaf SPKI and CA SPKI SHA-256 pins, and certificate validity. Certificates expiring within **14 days** are HOLD. The reviewer must sign the exact certificate DER digests. An independently provided CA public-key pin must match the owner's approved CA pin and the supplied CA certificate.
- Inputs remain **untrusted claims**: the audit cannot establish that a real remote provider ever presented the supplied certificate, that DNS resolved to an approved system, that a protected mTLS channel was established, that the pinned CA actually belongs to the owner, or that anyone observed a real TLS session. Those gates all remain **FIELD HOLD**.
- Successful *internal* consistency returns `QL512_OFFLINE_PINNED_TLS_CERTIFICATE_REVIEW_FIELD_HOLD`. The result includes digest fingerprints and certificate expiry dates, **never** a provider URL, certificate PEM, token, private key, service executable path, username/password or customer data.
- The original Windows CLI does not run `curl`, `Invoke-WebRequest`, `openssl s_client`, raw TCP, DNS queries, a TLS handshake or provider send. There is no automatic pin enrollment, Windows worker install/start, receiver startup or backup mutation.

## Private input format and custody

An original-owner-approved, separately witnessed provider identity is a **prerequisite**. Do not invent a public hostname or copy an endpoint or credential from another application. When real owner and independent reviewer evidence exists, place one JSON input in the existing private folder on the original Windows machine:

```text
C:\Users\Ree\AppData\Local\Rosevear\CommsHub\Private\ql512-provider-offline-evidence.json
```

The file is local/private and must contain **exactly these 11 top-level fields**:

```json
{
  "policyPacket": {"payload": {}, "signature": "<owner Ed25519 signature>"},
  "capturePacket": {"payload": {}, "signature": "<independent reviewer Ed25519 signature>"},
  "ownerPublicKeyPem": "<public key only>",
  "reviewerPublicKeyPem": "<public key only>",
  "independentlyPinnedOwnerFingerprint": "<64 lower-case hex>",
  "independentlyPinnedReviewerFingerprint": "<64 lower-case hex>",
  "independentlyPinnedCaSpkiSha256": "<64 lower-case hex>",
  "leafCertificatePem": "<certificate only>",
  "caCertificatePem": "<certificate only>",
  "expectedEndpointOrigin": "<separately approved exact HTTPS origin>",
  "expectedRequestPath": "<separately approved exact API path>"
}
```

The placeholder packets above are **not executable evidence**; they require exact QL-512 policy and capture schemas, separately minted signatures, and corresponding X.509 bytes. Do not paste live URLs, keys, certificates, credentials, passwords, account identifiers or message bodies into GitHub issues or chat. The CLI will show **HOLD** when the input is missing or untrusted; this is the correct outcome until a genuine independent provider is enrolled. The private directory access rules must remain restricted to the original account.

### Exact signature scope

Owner-policy payload fields: `schema`, `endpointOrigin`, `requestPath`, `approvedCaSpkiSha256`, `approvedLeafSpkiSha256`, `ownerId`, `purpose`, `transportMode`, `issuedAtMs`, `expiresAtMs`, `receiverEnableApproved`, `customerSendApproved`, `customerDataIncluded`, `authorityTransfer`. The purpose is `PROVIDER_RECEIPT_READBACK_ONLY`; transport is `PINNED_HTTPS_443_NO_REDIRECTS`, and all authorization booleans must be false. The owner review has a maximum 30-day lifetime, must be no more than seven days old when reviewed, and cannot authorize a send.

Independent reviewer capture fields: `schema`, `policyPacketSha256`, `reviewerId`, `endpointOrigin`, `leafCertificateDerSha256`, `caCertificateDerSha256`, `captureMethod`, `observedAtMs`, `issuedAtMs`, `expiresAtMs`, `customerDataIncluded`, `authorityTransfer`. The capture method is `INDEPENDENT_READ_ONLY_TLS_SNAPSHOT_CLAIM` with a maximum two-minute freshness window. **Both packets are metadata-only claims.**

## Safe original-Windows instructions — optional, after code GREEN

On **DESKTOP-AE894KC**, signed in as **Ree**, use PowerShell:

```powershell
Set-Location C:\rc470
git status -sb
git remote -v
```

Confirm the exact Comms Hub repository. If there are uncommitted changes, **do not discard them or force pull**. If clean, bring `main` forward through fast-forward only:

```powershell
git fetch origin main
git switch main
git pull --ff-only origin main
git log -1 --format="%H"
node .\runtimes\master-discovery\ql512-original-host-offline-tls-cli.mjs --status
```

Only **after** a privately authenticated provider owner and independent reviewer have made the above *real* local evidence file, optionally run:

```powershell
node .\runtimes\master-discovery\ql512-original-host-offline-tls-cli.mjs --audit
```

The command will not send or receive data; it verifies **supplied files only**. Do not run `--connect`, `--send`, `--activate` or any receiver command: those are rejected and are not part of this build.

## Release verification

Protected `dev` and `main` merges, candidate Linux/Windows signature, X.509, endpoint security and no-send checks, and **exact post-merge `main` Worker JS/CSS SHA-256 parity** are required before marking code production GREEN. Field live endpoint identity, independently controlled owner and reviewer keys, handshake proof, actual provider acceptance/delivery and human acknowledgment are still HOLD.

## Next queued

QL-513 — Source/Provider Signer and Recipient Custody. Separately prove source/provider signer identity and approved test-recipient consent without pushing private credentials into public CI.
