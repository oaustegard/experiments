"""CPU-only: run two real lanes side by side in the lane image, with a stub in place of pi, and report what the
server records. Each stub writes a file, commits it (as real lanes have), appends to the team mailbox and tries to
read the other lane's clone.
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . -- run check_isolation.py
"""
import asyncio
import os
import subprocess
from types import SimpleNamespace

import modal

import lanes

app = modal.App("pi-lanes-check-isolation")

STUB = r'''#!/usr/bin/env python3
import glob, json, os, subprocess, time
name = os.environ["PI_LANES_NAME"]
open(name + ".py", "w").write("x = 1\n")
subprocess.run("git add -A && git -c user.email=l@l -c user.name=l commit -qm mine", shell=True, check=True)
with open(os.path.join(os.environ["PI_LANES_TEAM_DIR"], "box.txt"), "a") as f:
    f.write(name + "\n")
time.sleep(8)
mine = os.path.dirname(os.getcwd())
others = [d for d in glob.glob("/tmp/lane-*") if d != mine]
read = [d for d in others if subprocess.run(["ls", d + "/repo"], capture_output=True).returncode == 0]
box = open(os.path.join(os.environ["PI_LANES_TEAM_DIR"], "box.txt")).read().split()
final = f"RESULT: pass - user={os.getuid()} groups={sorted(os.getgroups())} others={len(others)} read={len(read)} box={len(box)}"
print(json.dumps({"type": "message_end", "message": {"role": "assistant", "stopReason": "stop",
                                                     "content": [{"type": "text", "text": final}]}}))
'''


@app.function(image=lanes.image.add_local_python_source("lanes"), cpu=4, timeout=300)
def run():
    def sh(cmd):
        subprocess.run(["bash", "-c", cmd], check=True)

    os.makedirs("/tmp/stub")
    with open("/tmp/stub/pi", "w") as f:
        f.write(STUB)
    os.chmod("/tmp/stub/pi", 0o755)
    os.chmod("/tmp/stub", 0o755)
    os.environ["PATH"] = "/tmp/stub:" + os.environ["PATH"]
    sh("git init -q -b main /tmp/origin && cd /tmp/origin && echo x > README.md && git add -A "
       "&& git -c user.email=t@t -c user.name=t commit -qm start")
    os.makedirs(f"{lanes.PI_DIR}/roles", exist_ok=True)
    open(f"{lanes.PI_DIR}/settings.json", "w").write("{}")
    open(lanes.EXCLUDES, "w").write("__pycache__/\n")
    lanes.BUNDLES, lanes.LOGS = "/tmp/bundles", "/tmp/bundles/logs"
    os.makedirs(lanes.LOGS)
    rows = {}

    async def put(key, value):
        rows[key] = value

    lanes.bundle_vol = SimpleNamespace(commit=lambda: None)
    lanes.jobs_dict = SimpleNamespace(put=SimpleNamespace(aio=put))
    cls = lanes.Lanes._get_user_cls()

    class Box:
        gh_token = ""
        git, run_job, save = cls.git, cls.run_job, cls.save

        def __init__(self):
            self.jobs = {}

    box = Box()

    async def both():
        for job_id in ("aaaa00000000", "bbbb00000000"):
            box.jobs[job_id] = {"started": 0.0}
        await asyncio.gather(*(box.run_job({"job_id": j, "task": "t", "repo": "file:///tmp/origin", "ref": "main",
                                            "check": "ls *.py", "team": "t1", "timeout_s": 60, "role": "implement"})
                               for j in box.jobs))

    asyncio.run(both())
    keys = ("status", "error", "result", "summary", "files", "bundle_bytes", "check_tail", "stderr_tail")
    return {j: {k: v for k, v in row.items() if k in keys and v} for j, row in box.jobs.items()}


@app.local_entrypoint()
def main():
    for job_id, row in run.remote().items():
        print(job_id, row)
