# QL-510 — Supervised Worker Installation and Rollback Contract

**28 November 2026 · Comms Hub only · Source-of-Truth 26 Nov and issues #947 / #1041 · Previous protected main QL-509.**

## Source implementation and acceptance

This build adds an **informational, fail-closed lifecycle plan**, not a service installer.

1. A private, pure Node module validates QL-509's original-host, read-only service and Git snapshot against an explicit 40-character expected production source SHA. No raw Windows executable paths, service account, credentials, uncommitted file names, raw Git remotes, personal data or customer messages may be embedded in the plan.
2. The plan distinguishes existing service preservation, missing/ambiguous service, wrong/dirty source, unverified startup policy and missing original-owner evidence. Existing workers are **NEVER automatically reinstalled, replaced, restarted or configured**. Existing AUTO_START/SYSTEM_START/BOOT_START must be separately reviewed; the tool never changes startup.
3. The seven accountable steps are CAPTURE → PRESERVE → APPROVE → STAGE → OBSERVE → ROLLBACK_REVIEW → CLOSE. Each states a specific independent witness or owner gate. Rollback means a **future separately approved, human-supervised restore procedure** from verified original-service snapshots and backups, not a hidden automatic `sc.exe` command or an unauthorized reboot.
4. `ql510-original-host-plan-cli.mjs --status` is safe everywhere and reports code-only HOLD. `--plan <40-character exact main SHA>` runs **only** under Ree on DESKTOP-AE894KC; it invokes the existing read-only QL-509 inventory, builds and prints a safe plan. All `--install`, `--rollback`, `--start`, `--stop`, `--send`, `--receiver-enable` and `--reboot` flags fail closed. No actor has installation authority through this program.
5. Linux and Windows CI test positive/negative fixture contracts, service-preservation, unknown-state and dirty-source handling, refusal of unsafe flags and nonoriginal CI hosts. Final main-push Worker JS/CSS SHA-256 parity is mandatory.

## Read-only original Windows steps — optional; after code GREEN only

Only on **DESKTOP-AE894KC** signed in as Ree. PowerShell, ordinary user is enough for an initial query. Do not paste service logon credentials or actual executable paths in chat. This is **not** authorization to start a Windows service.

```powershell
Set-Location C:\rc470
git status -sb
git remote -v
```

Confirm the existing repository is RosevearCreations/rosevear-comms-hub. **If files are modified, stop before checkout/pull**. A clean worktree may be safely fast-forwarded without reset or force:

```powershell
git fetch origin main
git switch main
git pull --ff-only origin main
git log -1 --format="%H"
node .\runtimes\master-discovery\ql510-original-host-plan-cli.mjs --status
```

**After QL-510's full production commit is reported**, run the dry-run command with that **exact full** GitHub `main` SHA (not the previous QL-509 SHA):

```powershell
$mainSha = Read-Host 'Paste QL-510 complete 40-character main production commit'
node .\runtimes\master-discovery\ql510-original-host-plan-cli.mjs --plan $mainSha
```

The result is `FIELD_HOLD_DRY_RUN_ONLY` even when the source matches and the service appears present. A named service, PID, source SHA or self-reported backup cannot prove original physical custody or install authority. The tool neither saves nor reads private service configuration, keys, business/customer records or provider credentials.

## Rollback contract that must exist *before* any future authorised installation

| Phase | Stop or acceptance gate | Reversal disposition |
|---|---|---|
| 1. Capture | Independent original-host identity plus exact source and service image identity are actually witnessed | Preserve pre-change service account, startup, PID/status and untouched runtime files in private custody |
| 2. Preserve | Original Windows worktree, receipt journal and service state are recoverable; independently **verify** backup readability | Do not delete keys, source edits, history or service secrets; no automatic overwrite |
| 3. Approve | Original owner and independent reviewer authorise one specific Comms worker binary/build, service identity, maintenance window and rollback operator | If any authority is missing, stop without staging |
| 4. Stage | Only a distinct future owner-approved field procedure may do a non-destructive staging step; **do not replace an existing service** | Stop immediately on identity collision, unexpected startup or unexpected diff |
| 5. Observe | Review actual source-to-binary match, service account/access rights, process/run evidence and OFF-state receiver independently | If mismatch, preserve logs and request supervised restore |
| 6. Rollback review | Separately approve restored exact original executable/config/startup and credentials from verified checkpoint; never auto-stop unrelated services | Validate original state and independent readback; escalate any failure |
| 7. Close | Document redacted pre/post, exceptions, runtime status and original QL-340C OFF/UNKNOWN; no unsanctioned customer send | Unresolved original fields remain HOLD |

## Production vs physical field

Source `dev` and `main` are GREEN **only after** protected merge + exact-main Linux, Windows and public Worker parity SUCCESS. Actual service installation, original physical identity, independently witnessed service credentials, provider delivery and human acknowledgement are **not** claimed by a signed or simulated review. `QL-340C` receiver stays OFF/UNAUTHORIZED.

## Next proposed build

QL-511 — Independent Device Witness Custody, keyed to #1041 and original-device signed evidence. Continue customer journey improvements independently where live provider access is unavailable.
