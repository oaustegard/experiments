#!/usr/bin/env python3
"""Export AFHQv2-64 and its tag matrix as raw uint8 files on R2 for the browser tag trainer, and verify them.

  python3 -I run/tag_data_export.py [--npz PATH]   write shards locally, upload to R2 (claude-workspace scripts/embstore.py _put)
  python3 -I run/tag_data_export.py --verify       download every object and check bytes + sha256 against the R2 manifest

data/wgsl-image-diffusion/afhq64-v1/: shard-NN.bin (400 images each, uint8 NHWC 64x64x3, in afhq64.npz order), tags.bin
(uint8 [n, T] row-major, results/tags/afhq_tags.npz's multi-hot matrix, row i = photo i), manifest.json (files with bytes and
sha256, per_shard, the tag names and slot of every column from results/tags/vocab.json).
"""
import argparse
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
WORK = Path("/tmp/claude-0/s/212859057441/scratchpad/wid/tagdata")
NPZ = Path("/tmp/claude-0/s/212859057441/scratchpad/wid/legB2/afhq64.npz")
PREFIX = "data/wgsl-image-diffusion/afhq64-v1/"
PER_SHARD = 400
UA = "wid-tag-export/1.0"
sys.path.insert(0, "/home/user/claude-workspace/scripts")


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for c in iter(lambda: f.read(1 << 20), b""):
            h.update(c)
    return h.hexdigest()


def build(npz):
    d = np.load(npz)
    s64 = d["s64"]
    n = int(s64.shape[0])
    assert s64.shape == (n, 64, 64, 3) and s64.dtype == np.uint8, s64.shape
    voc = json.loads((HERE / "results/tags/vocab.json").read_text())
    M = np.load(HERE / "results/tags/afhq_tags.npz")["tags"]
    T = len(voc["names"])
    assert M.shape == (n, T) and M.dtype == np.uint8 and int(M.max()) <= 1, (M.shape, M.dtype)
    WORK.mkdir(parents=True, exist_ok=True)
    files = []
    for k, i0 in enumerate(range(0, n, PER_SHARD)):
        i1 = min(n, i0 + PER_SHARD)
        name = f"shard-{k:02d}.bin"
        (WORK / name).write_bytes(np.ascontiguousarray(s64[i0:i1]).tobytes())
        files.append({"file": name, "start": i0, "count": i1 - i0, "bytes": (WORK / name).stat().st_size, "sha256": sha256_file(WORK / name)})
    (WORK / "tags.bin").write_bytes(np.ascontiguousarray(M).tobytes())
    manifest = {"n": n, "per_shard": PER_SHARD, "shapes": {"img": [64, 64, 3], "dtype": "uint8", "layout": "NHWC"}, "shards": files,
                "tags": {"file": "tags.bin", "shape": [n, T], "bytes": (WORK / "tags.bin").stat().st_size, "sha256": sha256_file(WORK / "tags.bin"), "dtype": "uint8"},
                "names": voc["names"], "slots": voc["slots"], "slot_order": voc["slot_order"]}
    (WORK / "manifest.json").write_text(json.dumps(manifest))
    print(f"wrote {len(files)} shards, tags.bin ({n} x {T}), manifest.json to {WORK}", flush=True)
    return manifest


def upload(m):
    import embstore
    for name in [s["file"] for s in m["shards"]] + [m["tags"]["file"]]:
        embstore._put(PREFIX + name, WORK / name, "application/octet-stream")
        print("uploaded", name, flush=True)
    embstore._put(PREFIX + "manifest.json", WORK / "manifest.json", "application/json")
    print("uploaded manifest.json", flush=True)


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=900) as r:
        return r.read()


def verify():
    import embstore
    base = embstore.PUBLIC + "/" + PREFIX
    m = json.loads(get(base + "manifest.json"))
    entries = [(s["file"], s["bytes"], s["sha256"]) for s in m["shards"]] + [(m["tags"]["file"], m["tags"]["bytes"], m["tags"]["sha256"])]
    bad = 0
    for name, nbytes, sha in entries:
        b = get(base + name)
        ok = len(b) == nbytes and sha256_bytes(b) == sha
        bad += not ok
        print(("ok  " if ok else "FAIL"), name, len(b), sha256_bytes(b)[:16], flush=True)
    n, T = m["tags"]["shape"]
    if sum(s["count"] for s in m["shards"]) != n:
        bad += 1
        print("FAIL shard counts do not add up to n")
    print(f"{'VERIFY PASS' if not bad else 'VERIFY FAIL'}: {len(entries)} objects, n={n}, T={T}, {len(m['shards'])} shards")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true")
    ap.add_argument("--npz", default=str(NPZ))
    a = ap.parse_args()
    if a.verify:
        verify()
    upload(build(a.npz))
