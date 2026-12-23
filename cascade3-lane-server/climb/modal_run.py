"""The tuning job on a Modal L40S: job.py unchanged, with the rounds it is given, then it stops.

From cascade3-lane-server/, with tasks.json and the round files in climb/run/ (not in git):
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out climb/run/ -- run climb/modal_run.py
TIMEOUT_S is the spending limit: 4,800 s at about $2.88/h is $3.84. Results reach the volume after every lane, so a run that
is cut off keeps what it finished: `modal volume get cascade3-lane-server-out climb`.
"""
import glob
import json
import os
import subprocess
import threading
import time
from pathlib import Path

import modal

TIMEOUT_S = 4800
app = modal.App("pi-lanes-climb")
out_vol = modal.Volume.from_name("cascade3-lane-server-out", create_if_missing=True)
image = (modal.Image.debian_slim(python_version="3.12")
         .apt_install("git", "curl", "ca-certificates", "xz-utils", "procps", "util-linux", "build-essential")
         .run_commands("git config --system --add safe.directory '*'"))


def run_job(job, files, out, here="/job"):
    """Lay the job out as on Colab, run it and copy its results to `out` as they appear; returns its exit code."""
    os.makedirs(f"{here}/rounds", exist_ok=True)
    for name, text in {"job.py": job, **files}.items():
        with open(f"{here}/{name}", "w") as f:
            f.write(text)
    p = subprocess.Popen(["python3", "-u", f"{here}/job.py"], env=os.environ | {"CLIMB_IDLE_S": "10"})
    try:
        while p.poll() is None:
            time.sleep(5)
            out(here)
    finally:
        if p.poll() is None:
            p.kill()
        out(here)
    return p.returncode


@app.function(image=image, gpu="L40S", cpu=8, memory=65536, timeout=TIMEOUT_S, retries=0, max_containers=1, volumes={"/out": out_vol})
def climb(job, files, stamp):
    seen, lock = {}, threading.Lock()

    def save(here):
        with lock:
            new = 0
            for p in [*glob.glob(f"{here}/out/*/*.json*"), f"{here}/vllm.log"]:
                if p.endswith(".tmp") or not os.path.exists(p) or seen.get(p) == os.path.getmtime(p):
                    continue
                seen[p] = os.path.getmtime(p)
                to = f"/out/climb/{stamp}/{os.path.relpath(p, here)}"
                os.makedirs(os.path.dirname(to), exist_ok=True)
                Path(to).write_bytes(Path(p).read_bytes())
                new += not p.endswith("vllm.log")
            if new:
                out_vol.commit()

    code = run_job(job, files, save)
    out_vol.commit()
    return code, [json.loads(Path(p).read_text()) for p in sorted(glob.glob("/job/out/*/*.summary.json"))]


@app.local_entrypoint()
def main():
    here = Path(__file__).resolve().parent
    files = {"tasks.json": (here / "run/tasks.json").read_text()}
    files |= {f"rounds/{p.name}": p.read_text() for p in sorted((here / "run/rounds").glob("*.json"))}
    print(climb.remote((here / "job.py").read_text(), files, time.strftime("%Y%m%d-%H%M%S")))
