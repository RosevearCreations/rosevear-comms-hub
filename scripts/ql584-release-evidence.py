#!/usr/bin/env python3
"""Offline deterministic release input/asset manifest; does not deploy or certify production."""
import argparse
import hashlib
import json
import re
from pathlib import Path

INPUTS = ("package.json", "app/package.json", "app/package-lock.json",
          "app/vite.config.ts", "wrangler.jsonc", "worker/build432-sysop-telemetry.js")
SHA = re.compile(r"[0-9a-f]{40}")
ASSET = re.compile(r"/assets/index-[A-Za-z0-9_-]+\.(?:js|css)")
ORIGIN = "https://rosevear-comms-hub.devilndovelive.workers.dev"


def revision(value):
    if not isinstance(value, str) or not SHA.fullmatch(value) or value == "0"*40:
        raise ValueError("invalid revision")
    return value


def digest(root, name):
    path = root / name
    if not path.resolve().is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError("missing or unsafe release file: " + name)
    return hashlib.sha256(path.read_bytes()).hexdigest()


def manifest(root, expected, rollback):
    expected, rollback = revision(expected), revision(rollback)
    if expected == rollback:
        raise ValueError("rollback target must be distinct")
    dist = root / "app/dist"
    digest(dist, "build432-source-commit.json")
    digest(dist, "index.html")
    marker = json.loads((dist / "build432-source-commit.json").read_text())
    if marker != {"commit": expected}:
        raise ValueError("built revision does not match expected source")
    refs = sorted(set(ASSET.findall((dist / "index.html").read_text())))
    if len(refs) != 2 or {Path(p).suffix for p in refs} != {".js", ".css"}:
        raise ValueError("expected exactly one JS and one CSS entry asset")
    files = ["index.html", "build432-source-commit.json", *[p[1:] for p in refs]]
    # Root lockfile is optional in the existing application. Its absence is explicit.
    inputs = {name: digest(root, name) for name in INPUTS}
    inputs["package-lock.json"] = digest(root, "package-lock.json") if (root / "package-lock.json").exists() else None
    return {"schema": "comms.release-evidence.v1", "source": expected,
            "rollback_candidate": rollback, "origin": ORIGIN,
            "inputs": inputs, "assets": {p: digest(dist, p) for p in files},
            "state": "LOCAL_BUILD_EVIDENCE_ONLY", "production_verified": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--source", required=True)
    parser.add_argument("--rollback", required=True)
    args = parser.parse_args()
    print(json.dumps(manifest(args.root, args.source, args.rollback), sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
