"""CPU-only: run a lane check on a git ref inside the lane image, as the lane user. A gate must be
able to pass on a good solution before a GPU run is spent on it.
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . -- run check_ref.py --ref <sha> --check "<command>"
"""
import subprocess

import modal

from lanes import BROWSER_ENV, image

app = modal.App("pi-lanes-check-ref")


@app.function(image=image.add_local_python_source("lanes"), cpu=8, timeout=480)
def run(ref: str, cmd: str, repo: str = "https://github.com/oaustegard/experiments"):
    env = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": "/tmp"} | BROWSER_ENV
    setup = (f"git init -q /tmp/r && cd /tmp/r && git fetch -q --depth 1 {repo} {ref} && "
             "git checkout -q FETCH_HEAD")
    for c in (setup, f"cd /tmp/r && {cmd}"):
        r = subprocess.run(["bash", "-c", c], user="lane", group="lane", cwd="/tmp", env=env, capture_output=True, text=True)
        if r.returncode:
            break
    return r.returncode, (r.stdout + r.stderr)[-1500:]


@app.local_entrypoint()
def main(ref: str, check: str = ""):
    print(ref, globals()["run"].remote(ref, check))
