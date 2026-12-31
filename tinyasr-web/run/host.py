"""Upload TinyASR's packs and helper models to R2, unchanged, for the page to read through the model-packs Worker.

usage: python3 host.py [--list-only]
The files are the ones in models/ of dkaraush/tinyasr at the commit named in web/vendor/README.md; any not yet in
../cache/packs/ are downloaded from there. Keys are models/tinyasr-web/<commit7>/<file>.gz. The Worker marks them
immutable for a year, so another commit gets another folder. Files already there with the same MD5 are skipped.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
COMMIT = re.search(r"`([0-9a-f]{40})`", (HERE.parent / "web/vendor/README.md").read_text()).group(1)
PREFIX = f"models/tinyasr-web/{COMMIT[:7]}/"
API = "https://api.cloudflare.com/client/v4/accounts/{}/r2/buckets/austegard-media/objects".format(os.environ["CF_ACCOUNT_ID"])


def curl(*args):
    """curl with the token in a private header file, so it never shows in a process list or a traceback."""
    with tempfile.NamedTemporaryFile("w", delete=False) as h:
        os.chmod(h.name, 0o600)
        h.write(f"Authorization: Bearer {os.environ['CF_API_TOKEN']}\n")
    try:
        return subprocess.run(["curl", "-sS", "-m", "300", "-H", f"@{h.name}", *args], capture_output=True, text=True)
    finally:
        os.unlink(h.name)


def names():
    """Every file web/packs.js and web/worker.js can ask for."""
    packs = re.search(r"const PACKS = \{(.*?)\n\};", (HERE.parent / "web/packs.js").read_text(), re.S).group(1)
    helpers = re.findall(r'getGz\("([^"]+)"\)', (HERE.parent / "web/worker.js").read_text())
    return [f"{p}.tzf.gz" for p in re.findall(r'"([a-z-]+)": "', packs)] + [f"{h}.gz" for h in helpers]


def main():
    cache = HERE.parent / "cache/packs"
    cache.mkdir(parents=True, exist_ok=True)
    files = [cache / n for n in names()]
    if "--list-only" in sys.argv:
        return print("\n".join(f.name for f in files))
    for f in files:
        if not f.exists():
            subprocess.run(["curl", "-sSfL", "-o", f"{f}.part", f"https://raw.githubusercontent.com/dkaraush/tinyasr/{COMMIT}/models/{f.name}"], check=True)
            os.replace(f"{f}.part", f)
    listed = json.loads(curl(f"{API}?prefix={PREFIX}&per_page=1000").stdout)
    if not listed.get("success"):
        sys.exit(f"cannot list the bucket: {listed.get('errors')}")
    there = {o["key"]: (o["size"], o["etag"]) for o in listed["result"]}

    def put(f):
        data = f.read_bytes()
        if there.get(PREFIX + f.name) == (len(data), hashlib.md5(data).hexdigest()):
            return f"{f.name} already there"
        for attempt in range(6):   # R2 answers code 971 ("please wait") to bursts
            r = curl("-X", "PUT", "-H", "Content-Type: application/gzip", "--data-binary", f"@{f}", f"{API}/{PREFIX}{f.name}")
            if r.returncode == 0 and json.loads(r.stdout).get("success"):
                return f"{f.name} {len(data) / 1e6:.1f} MB"
            time.sleep(3 * 2 ** attempt)
        raise SystemExit(f"{f.name} failed: {r.stdout[:300]} {r.stderr[:300]}")

    with ThreadPoolExecutor(3) as ex:
        for line in ex.map(put, files):
            print(line, flush=True)
    print(len(files), "files under", PREFIX)


main()
