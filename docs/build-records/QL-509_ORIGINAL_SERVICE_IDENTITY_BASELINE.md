# QL-509 — Original-Host Service Identity Baseline

**28 November 2026 · Rosevear Comms Hub only · Source: QL-509 roadmap, issues #1041 and #947 and Source of Truth.**

## What is implemented in source

- Original-Windows-only `ql509-original-host-cli.mjs --inspect` performs read-only `sc.exe queryex Rosevear-CommsHub` and `sc.exe qc Rosevear-CommsHub` plus read-only Git source checks in the existing `C:\rc470` checkout.
- The output is restricted to the observed service candidate state, PID, start policy, whether a binary path exists, 40-character local commit, branch, worktree cleanliness and whether the expected GitHub origin matched. Neither executable path nor Windows service login, raw Git remote, uncommitted file names, private credentials or customer data are printed.
- Service not present, nonoriginal PC, unknown state, unusual start policy, dirty/missing/wrong checkout or failed Git commands report **UNKNOWN/HOLD**. An observed RUNNING PID is not process-image authentication, physical device attestation or proof of provider send.
- `--status` is safe on every machine; **all unrecognized arguments, activation, restart and send flags are explicitly denied**. QL-340C remains OFF. No Windows service is started, installed, queried over the network, altered or granted credentials.
- Linux and Windows Node unit tests exercise real Windows `sc` text formats and negative cases (wrong service, missing PID, dirty checkout, fake/credential-bearing Git origins, altered start type, simulated CI activation). CI includes the tests; exact `main` Worker parity remains mandatory.

## Code release vs real field status

**Code GREEN:** scoped protected `dev` and `main` merges and exact-main Linux, Windows and public Worker JS/CSS SHA-256 checks pass.

**Real original Windows field HOLD:** GitHub CI cannot independently observe DESKTOP-AE894KC, validate its original installed service credentials, match its local checked-out commit to the actual service binary/process, or prove a provider delivery. The inventory is local *observation only*. Any original owner/third-party service witness, account enrollment or supervised pilot needs its own separately authorized evidence.

## Safe, optional, complete read-only owner check (after code GREEN)

On original **DESKTOP-AE894KC**, under Ree's Windows sign-in, open PowerShell. No administrator privilege, secrets or Windows reboot are required for this code inventory:

```powershell
Set-Location C:\rc470
git status -sb
git remote -v
```

Confirm this is the existing Rosevear Comms Hub repository, not AI Hub. If local modifications are reported, **stop before pulling or switching** and preserve them. If clean:

```powershell
git fetch origin main
git switch main
git pull --ff-only origin main
git log -1 --format="%H"
node .\runtimes\master-discovery\ql509-original-host-cli.mjs --status
node .\runtimes\master-discovery\ql509-original-host-cli.mjs --inspect
```

Compare the `git log` commit and the read-only CLI's `localSourceCommit` with the **exact QL-509 production merge SHA** reported in its acceptance message. Do **not** reset, force-push, reconfigure service start, modify the receiver, share the private service command-line or post Git remote URLs if they include tokens.

The optional inspection is **not required for source-code production GREEN**. If the report says `UNKNOWN` or `HOLD`, that is a valid diagnostic result; it is not a failed software deployment. It indicates exactly which original-host evidence remains missing.

## Next planned build

**QL-510 — Supervised Worker Install and Rollback Contract**: a dry-run, reversible Comms-only worker lifecycle contract. No QL-340C autostart, live provider send or unsafe Windows service changes.
