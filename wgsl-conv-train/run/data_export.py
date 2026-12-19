#!/usr/bin/env python3
"""Export AFHQv2 64/256 pairs as raw uint8 shards to R2, and verify them.

  python3 -I run/data_export.py            build npz (once), write shards, upload to R2
  python3 -I run/data_export.py --verify   check the R2 objects against the R2 manifest

Shard k holds images [400k, 400k+400) in index order: s64 (uint8 NHWC) then s256 (uint8 NHWC).
y.bin holds the labels (uint8). manifest.json lists every file with bytes and sha256, the
holdout (default_rng(0).permutation(n)[:500]) and the train indices (the rest).
"""
import argparse
import hashlib
import json
import shutil
import sys
import urllib.request
from pathlib import Path

WORK = Path("/tmp/claude-0/s/212859057441/scratchpad/wid")
NPZ = WORK / "afhq256.npz"
SHARDS = WORK / "shards"
KAGGLE_DISTILL = Path("/home/user/experiments/wgsl-image-diffusion/run/kaggle_distill.py")
WS_SCRIPTS = "/home/user/claude-workspace/scripts"
# pyarrow is not in the base image; it was installed into the (gitignored) workspace .spokes dir.
PYDEPS = "/home/user/claude-workspace/.spokes/wid-pydeps"
PREFIX = "data/wgsl-conv-train/afhq256-v1/"
PER_SHARD = 400
N_EXPECT = 15803
HOLDOUT = 500
NEED_BYTES = 8 * 10**9
UA = "wgsl-conv-train-export/1.0"

sys.path.insert(0, WS_SCRIPTS)


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def holdout_of(n):
    import numpy as np
    return np.random.default_rng(0).permutation(n)[:HOLDOUT].tolist()


def train_of(n, hold):
    import numpy as np
    return np.setdiff1d(np.arange(n), np.array(hold, dtype=np.int64)).tolist()


def build_npz():
    if NPZ.exists():
        print(f"npz exists, reusing {NPZ}")
        return
    try:
        import pyarrow  # noqa: F401
    except ImportError:
        sys.path.insert(0, PYDEPS)
    sys.path.insert(0, str(KAGGLE_DISTILL.parent))
    import kaggle_distill
    tmp = WORK / "afhq256.tmp.npz"
    print("building npz (13 parquet shards, resize) ...", flush=True)
    kaggle_distill.build_data(str(tmp), with256=True)
    tmp.rename(NPZ)
    print(f"wrote {NPZ}", flush=True)


def write_shards():
    import numpy as np
    d = np.load(NPZ)
    s64, s256, y = d["s64"], d["s256"], d["y"]
    n = int(s64.shape[0])
    assert s64.shape == (n, 64, 64, 3) and s64.dtype == np.uint8, s64.shape
    assert s256.shape == (n, 256, 256, 3) and s256.dtype == np.uint8, s256.shape
    assert y.shape == (n,) and int(y.max()) < 256 and int(y.min()) >= 0, y.shape
    if n != N_EXPECT:
        sys.exit(f"expected n={N_EXPECT}, npz has {n}")
    SHARDS.mkdir(parents=True, exist_ok=True)
    files = []
    k = 0
    for i0 in range(0, n, PER_SHARD):
        i1 = min(n, i0 + PER_SHARD)
        name = f"shard-{k:02d}.bin"
        p = SHARDS / name
        with open(p, "wb") as f:
            f.write(np.ascontiguousarray(s64[i0:i1]).tobytes())
            f.write(np.ascontiguousarray(s256[i0:i1]).tobytes())
        files.append({"file": name, "start": i0, "count": i1 - i0,
                      "bytes": p.stat().st_size, "sha256": sha256_file(p)})
        k += 1
    yb = SHARDS / "y.bin"
    yb.write_bytes(y.astype(np.uint8).tobytes())
    hold = holdout_of(n)
    manifest = {
        "n": n,
        "per_shard": PER_SHARD,
        "shapes": {"s64": [64, 64, 3], "s256": [256, 256, 3], "dtype": "uint8", "layout": "NHWC",
                   "shard_layout": "s64[i0:i1] bytes then s256[i0:i1] bytes"},
        "shards": files,
        "y": {"file": "y.bin", "bytes": yb.stat().st_size, "sha256": sha256_file(yb), "dtype": "uint8"},
        "holdout": hold,
        "train": train_of(n, hold),
    }
    (SHARDS / "manifest.json").write_text(json.dumps(manifest))
    print(f"wrote {len(files)} shards, y.bin, manifest.json to {SHARDS}", flush=True)
    return manifest


def upload(manifest):
    import embstore
    from pathlib import Path as P
    names = [s["file"] for s in manifest["shards"]] + [manifest["y"]["file"]]
    for name in names:
        embstore._put(PREFIX + name, P(SHARDS / name), "application/octet-stream")
        print(f"uploaded {name}", flush=True)
    embstore._put(PREFIX + "manifest.json", P(SHARDS / "manifest.json"), "application/json")
    print("uploaded manifest.json", flush=True)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=900) as r:
        return r.read()


def head_length(url):
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        return int(r.headers["Content-Length"])


def verify():
    import embstore
    base = embstore.PUBLIC + "/" + PREFIX
    m = json.loads(get(base + "manifest.json"))
    problems = []
    entries = [(s["file"], s["bytes"], s["sha256"]) for s in m["shards"]]
    entries.append((m["y"]["file"], m["y"]["bytes"], m["y"]["sha256"]))
    for name, nbytes, _ in entries:
        got = head_length(base + name)
        if got != nbytes:
            problems.append(f"{name}: Content-Length {got} != manifest {nbytes}")
        else:
            print(f"ok size {name} {got}", flush=True)
    import numpy as np
    n = m["n"]
    if n != N_EXPECT or len(m["shards"]) != -(-n // PER_SHARD):
        problems.append(f"n={n} shards={len(m['shards'])}")
    if m["holdout"] != holdout_of(n):
        problems.append("holdout differs from default_rng(0).permutation(n)[:500]")
    else:
        print(f"ok holdout n={n} len={len(m['holdout'])}", flush=True)
    if sorted(m["train"] + m["holdout"]) != list(range(n)):
        problems.append("train + holdout is not a partition of range(n)")
    # re-download first and last shard and check sha256 and length
    for s in (m["shards"][0], m["shards"][-1]):
        body = get(base + s["file"])
        if len(body) != s["bytes"]:
            problems.append(f"{s['file']}: downloaded {len(body)} bytes != {s['bytes']}")
        if hashlib.sha256(body).hexdigest() != s["sha256"]:
            problems.append(f"{s['file']}: sha256 mismatch")
        else:
            print(f"ok sha256 {s['file']} (downloaded)", flush=True)
    yb = get(base + m["y"]["file"])
    if hashlib.sha256(yb).hexdigest() != m["y"]["sha256"]:
        problems.append("y.bin sha256 mismatch")
    else:
        print("ok sha256 y.bin (downloaded)", flush=True)
    if problems:
        for p in problems:
            print("FAIL", p, file=sys.stderr)
        sys.exit(1)
    print(f"VERIFY PASS: {len(entries)} objects, manifest n={n}, {len(m['shards'])} shards", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true")
    a = ap.parse_args()
    if a.verify:
        verify()
        return
    WORK.mkdir(parents=True, exist_ok=True)
    free = shutil.disk_usage(WORK).free
    if free < NEED_BYTES:
        sys.exit(f"need about 8 GB free at {WORK}, have {free / 1e9:.1f} GB")
    build_npz()
    manifest = write_shards()
    upload(manifest)


if __name__ == "__main__":
    main()
