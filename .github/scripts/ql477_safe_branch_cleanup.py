#!/usr/bin/env python3
"""QL533 read-only branch census. Never deletes a reference.
GitHub ancestry alone does not prove provider deployment/rollback safety.
"""
import json, os
from urllib.request import Request, urlopen
from urllib.parse import quote

REPO = "RosevearCreations/rosevear-comms-hub"
BASE = "https://api.github.com/repos/" + REPO
KEEP = {"dev", "main"}

def get(path):
    req = Request(BASE + path, headers={
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Rosevear-CommsHub-branch-audit"})
    with urlopen(req, timeout=30) as res:
        return json.load(res)

def pages(path):
    rows = []
    for page in range(1, 22):
        part = get(path + ("&" if "?" in path else "?") + f"per_page=100&page={page}")
        if not isinstance(part, list):
            raise RuntimeError("Invalid inventory page")
        rows.extend(part)
        if len(rows) > 2000:
            raise RuntimeError("Inventory bound exceeded")
        if len(part) < 100:
            return rows
    raise RuntimeError("Incomplete inventory")

def classify(branches, pulls, deployments, merged):
    names = [b["name"] for b in branches]
    if len(names) != len(set(names)) or not KEEP.issubset(names):
        raise RuntimeError("Inconsistent branch inventory")
    refs = {p[k]["ref"] for p in pulls for k in ("head", "base")}
    shas = {p[k]["sha"] for p in pulls for k in ("head", "base")}
    deployed_refs = {d["ref"].removeprefix("refs/heads/") for d in deployments}
    deployed_shas = {d["sha"] for d in deployments}
    merged_tips = {(p["head"]["ref"], p["head"]["sha"]) for p in merged
        if p.get("merged_at") and p["base"]["ref"] in KEEP
        and p["head"].get("repo", {}).get("full_name") == REPO}
    result = []
    for b in branches:
        n, sha = b["name"], b["commit"]["sha"]
        if n in KEEP or b.get("protected") is not False:
            state = "PRESERVE_PROTECTED"
        elif n in refs or sha in shas:
            state = "PRESERVE_OPEN_PR"
        elif n in deployed_refs or sha in deployed_shas:
            state = "PRESERVE_GITHUB_DEPLOYMENT"
        elif (n, sha) in merged_tips:
            state = "MERGED_PR_TIP_PROVIDER_REVIEW_REQUIRED"
        else:
            state = "PRESERVE_UNPROVEN"
        result.append({"name": n, "sha": sha, "state": state})
    return result

def main():
    if not (os.environ.get("GITHUB_REPOSITORY") == REPO and
            os.environ.get("GITHUB_EVENT_NAME") == "push" and
            os.environ.get("GITHUB_REF") == "refs/heads/main" and
            os.environ.get("GITHUB_TOKEN")):
        raise RuntimeError("Authenticated main push required")
    before = get("/branches/main")["commit"]["sha"]
    if before != os.environ.get("GITHUB_SHA"):
        raise RuntimeError("Main advanced")
    branches = pages("/branches")
    pulls = pages("/pulls?state=open")
    deployments = pages("/deployments")
    merged = pages("/pulls?state=closed")
    rows = classify(branches, pulls, deployments, merged)
    if get("/branches/main")["commit"]["sha"] != before:
        raise RuntimeError("Main changed during audit")
    print(json.dumps({"deleted": 0, "provider_reference_inventory_verified": False,
        "automatic_delete_authorized": False, "rows": rows}, indent=2))
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as f:
        f.write("# QL533 read-only branch review\n")
        f.write("No branch deleted. External provider/rollback references require independent review.\n")
        for row in rows:
            f.write(f"- {row['name']}: {row['state']}\n")
if __name__ == "__main__":
    main()
