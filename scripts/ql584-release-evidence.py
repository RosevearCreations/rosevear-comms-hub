#!/usr/bin/env python3
"""Capture local release inputs and compare exact public bytes; never deploys."""
import argparse
import hashlib
import json
import re
import urllib.request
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
    if not dist.resolve().is_relative_to(root.resolve()):
        raise ValueError("unsafe distribution directory")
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



class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_public(path, limit):
    """Fixed HTTPS origin, GET only, no redirects and bounded response."""
    if not (path in {"index.html", "build432-source-commit.json"} or
            ASSET.fullmatch("/" + path)):
        raise ValueError("unexpected public path")
    url = ORIGIN + ("/" if path == "index.html" else "/" + path)
    request = urllib.request.Request(url, headers={
        "User-Agent": "Rosevear-Comms-Release-Evidence/1",
        "Cache-Control": "no-cache", "Accept-Encoding": "identity"})
    with urllib.request.build_opener(NoRedirect()).open(request, timeout=15) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError("unexpected public response")
        if response.headers.get("Content-Encoding", "identity").lower() != "identity":
            raise ValueError("unexpected public content encoding")
        content = response.read(limit + 1)
        if len(content) > limit:
            raise ValueError("public response exceeds bound")
        return content


def compare_public(root, local, fetch=fetch_public):
    """Compare observed bytes with freshly captured local evidence, not caller assertions."""
    fresh = manifest(root, local["source"], local["rollback_candidate"])
    if fresh != local:
        raise ValueError("local release changed since capture")
    dist = root / "app/dist"
    marker = "build432-source-commit.json"
    order = [marker, "index.html",
             *sorted(p for p in local["assets"] if p.startswith("assets/")), marker]
    for path in order:
        limit = (dist / path).stat().st_size
        observed = fetch(path, limit)
        if len(observed) != limit or hashlib.sha256(observed).hexdigest() != local["assets"][path]:
            raise ValueError("public release mismatch: " + path)
    if fresh != manifest(root, local["source"], local["rollback_candidate"]):
        raise ValueError("local release changed during comparison")
    return {**fresh, "state": "PUBLIC_BYTES_MATCH", "production_verified": False,
            "independent_deployment_evidence": "REQUIRED",
            "rollback_verified": False}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--source", required=True)
    parser.add_argument("--rollback", required=True)
    parser.add_argument("--compare-public", action="store_true", help="read canonical public bytes only")
    args = parser.parse_args()
    local = manifest(args.root, args.source, args.rollback)
    result = compare_public(args.root, local) if args.compare_public else local
    print(json.dumps(result, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()

