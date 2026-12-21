"""CPU-only check that the lane image can launch Chromium as the lane user:
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . -- run browser_check.py
"""
import subprocess

import modal

from lanes import BROWSER_ENV, image

app = modal.App("pi-lanes-browser-check")
JS = ("const {chromium}=require('playwright');chromium.launch().then(async b=>{const p=await b.newPage();"
      "await p.setContent('<h1>ok</h1>');console.log('browser',await p.textContent('h1'));await b.close()})")


@app.function(image=image.add_local_python_source("lanes"), timeout=300)
def check():
    r = subprocess.run(["node", "-e", JS], user="lane", group="lane", cwd="/tmp", capture_output=True, text=True,
                       env={"PATH": "/usr/bin:/bin", "HOME": "/tmp"} | BROWSER_ENV)
    return r.returncode, r.stdout + r.stderr[-1500:]


@app.local_entrypoint()
def main():
    print(check.remote())
