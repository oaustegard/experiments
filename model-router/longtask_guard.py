#!/usr/bin/env python3
"""PreToolUse hook for longtask.py children: Bash runs offline in scripts/jail.sh with the
real repo hidden, and the file tools may not name a path outside the checkout (the real repo holds the answer). Any error denies."""
import json, os, shlex, sys

ROOT = os.path.realpath(os.environ["LONGTASK_DIR"])
JAIL = "/home/user/claude-workspace/scripts/jail.sh"


def out(**k):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", **k}})); sys.exit(0)


deny = lambda why: out(permissionDecision="deny", permissionDecisionReason=why)
try:
    d = json.load(sys.stdin); t, i = d["tool_name"], d["tool_input"]
    if t == "Bash":
        i = {k: v for k, v in i.items() if k != "run_in_background"}
        q = shlex.quote
        # Inside a private mount namespace: keep the checkout, empty the folders that hold the real repo, the other
        # attempts and any credentials, then drop to the offline jail. set -e: a mount that fails runs nothing.
        i["command"] = "unshare -m sh -c " + q(
            f"set -e; mount --make-rprivate /; K=$(mktemp -d); cp {JAIL} $K/jail.sh; mkdir $K/w; mount --bind {q(ROOT)} $K/w; "
            f"for d in /home/user /mnt /tmp/jail; do mount -t tmpfs -o mode=755 none $d; done; mkdir -p {q(ROOT)}; mount --bind $K/w {q(ROOT)}; "
            f"cd {q(ROOT)}; exec sh $K/jail.sh -C {q(ROOT)} -e HOME=/tmp -- bash -c {q(i['command'])}")
        out(permissionDecision="allow", updatedInput=i)
    p = i.get("file_path") or i.get("path") or ROOT
    p = os.path.realpath(p if os.path.isabs(p) else os.path.join(ROOT, p))
    if p != ROOT and not p.startswith(ROOT + os.sep) or ".." in str(i.get("pattern", "")) and t == "Glob" or str(i.get("pattern", "")).startswith("/") and t == "Glob":
        deny("Work only inside the current checkout.")
    out(permissionDecision="allow")
except SystemExit:
    raise
except BaseException as e:  # noqa: BLE001  fail closed
    deny(f"guard error: {type(e).__name__}")
