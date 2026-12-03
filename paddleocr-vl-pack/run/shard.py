"""Cut a pack's weights.bin into gzip shards at tensor boundaries, and optionally upload the pack to R2.

    python3 run/shard.py out/packs/NAME [--mb 48] [--upload models/paddleocr-vl-pack/NAME]

Each shard holds whole tensors (a tensor larger than --mb gets a shard of its own), so the page can upload a
shard's tensors to the GPU as soon as it arrives and drop the bytes. The hosted manifest lists
shards: [{file, offset, bytes, gzip}]. Shards are stored with Content-Encoding: gzip so the browser inflates them.
Upload follows whisper-pack/run/shard.py (token in a 0600 header file, never in argv).
"""
import argparse
import gzip
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

BUCKET = "austegard-media"
PUBLIC = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev"


def tensors(o, out):
    if isinstance(o, dict):
        if "offset" in o and "length" in o:
            out.append((o["offset"], o["length"]))
        else:
            for v in o.values():
                tensors(v, out)
    elif isinstance(o, list):
        for v in o:
            tensors(v, out)
    return out


def put(path, key, ctype, encoding=None):
    url = f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CF_ACCOUNT_ID']}/r2/buckets/{BUCKET}/objects/{key}"
    with tempfile.NamedTemporaryFile("w", delete=False) as h:
        os.chmod(h.name, 0o600)
        h.write(f"Authorization: Bearer {os.environ['CF_API_TOKEN']}\n")
    try:
        cmd = ["curl", "-sS", "--retry", "3", "-X", "PUT", "-H", f"@{h.name}", "-H", f"Content-Type: {ctype}"]
        if encoding:
            cmd += ["-H", f"Content-Encoding: {encoding}"]
        r = subprocess.run(cmd + ["--data-binary", f"@{path}", url], capture_output=True, text=True, check=False)
    finally:
        os.unlink(h.name)
    if r.returncode != 0 or '"success":true' not in r.stdout.replace(" ", ""):
        sys.exit(f"PUT {key} failed: {r.stdout[:300]} {r.stderr[:300]}")


ap = argparse.ArgumentParser()
ap.add_argument("pack")
ap.add_argument("--mb", type=int, default=48)
ap.add_argument("--upload")
a = ap.parse_args()
pack = Path(a.pack)
host = pack / "host"
if host.exists():
    shutil.rmtree(host)
host.mkdir()
m = json.loads((pack / "manifest.json").read_text())
ts = sorted(tensors(m, []))
limit = a.mb * 1_000_000
cuts, start, end = [], 0, 0
for off, ln in ts:
    if off + ln - start > limit and end > start:
        cuts.append((start, end))
        start = off
    end = off + ln
cuts.append((start, m["bytes"]))
shards = []
with open(pack / "weights.bin", "rb") as f:
    for i, (s, e) in enumerate(cuts):
        f.seek(s)
        chunk = f.read(e - s)
        name = f"weights-{i:03d}.bin.gz"
        with gzip.open(host / name, "wb", compresslevel=6) as g:
            g.write(chunk)
        shards.append({"file": name, "offset": s, "bytes": len(chunk), "gzip": (host / name).stat().st_size})
m["shards"] = shards
(host / "manifest.json").write_text(json.dumps(m))
shutil.copy(pack / "vocab.json", host / "vocab.json")
raw, gz = sum(s["bytes"] for s in shards), sum(s["gzip"] for s in shards)
print(f"{pack.name}: {len(shards)} shards, {raw / 1e6:.1f} MB raw, {gz / 1e6:.1f} MB gzip, largest {max(s['bytes'] for s in shards) / 1e6:.1f} MB", flush=True)
if a.upload:
    if not os.environ.get("CF_ACCOUNT_ID") or not os.environ.get("CF_API_TOKEN"):
        sys.exit("CF_ACCOUNT_ID / CF_API_TOKEN not set")
    for s in shards:
        put(host / s["file"], f"{a.upload}/{s['file']}", "application/octet-stream", "gzip")
        print("  up", s["file"], flush=True)
    vz = host / "vocab.json.gz"
    with open(host / "vocab.json", "rb") as src, gzip.open(vz, "wb", compresslevel=9) as g:
        g.write(src.read())
    put(vz, f"{a.upload}/vocab.json", "application/json", "gzip")
    put(host / "manifest.json", f"{a.upload}/manifest.json", "application/json")
    print(f"{PUBLIC}/{a.upload}/manifest.json")
