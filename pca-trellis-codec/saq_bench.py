"""SAQ (arXiv 2509.12086), run with its authors' code, on the collections and with the recall judge used for the other codecs.

    python3 saq_bench.py quora-eg2 fiqa-bge ...      appends one JSON line per arm to results/saq.jsonl

The authors' code runs in a network-less jail (claude-workspace scripts/jail.sh). saq/driver.cpp is the only file added to it.
Setup, from a clone of github.com/howarlii/SAQ (commit 2163ebc) in the jail directory: copy saq/driver.cpp to run/, apply
saq/1-keep-1-bit-codes.patch, which fixes a bug (a segment at 1 bit per axis lost its codes), then build inside the jail with
    g++ -std=c++20 -O3 -march=native -ffp-contract=off -Isaqlib run/driver.cpp -o run/driver -lglog -lfmt -lgflags -lpthread
run/driver1 is the same with patch 2 applied too: the planner charges one byte for a segment's numbers instead of eight, so it is
free to use more segments. run/driver2 also has patch 3: the planner divides a segment's variance by 4^b instead of 2^b, which is
how squared rounding error falls with b bits.
"""
import json
import subprocess
import sys
from pathlib import Path

import faiss
import numpy as np

from bench import HERE, Judge, load

JAIL, RUN = "/home/user/claude-workspace/scripts/jail.sh", Path("/tmp/jail/saq/run")
SIZES = (24, 32, 40, 48, 64, 80, 96, 112, 128, 160, 192, 224, 256)
ARMS = (("SAQ", "driver", "l2", "float", 1), ("SAQ 1-byte factors", "driver", "l2", "byte", 1),
        ("SAQ 1-byte factors, more segments", "driver1", "l2", "byte", 1), ("SAQ 1-byte factors, 4^b planner", "driver2", "l2", "byte", 1),
        ("SAQ inner product", "driver", "ip", "float", 1), ("SAQ 1-byte factors, 256 clusters", "driver", "l2", "byte", 256),
        ("SAQ 1-byte factors, more segments, 256 clusters", "driver1", "l2", "byte", 256),
        ("SAQ 1-byte factors, 4^b planner, 256 clusters", "driver2", "l2", "byte", 256))


def write(name, A):
    with open(f"{name}.bin", "wb") as f:
        np.array(A.shape, np.int64).tofile(f)
        np.ascontiguousarray(A, np.float32).tofile(f)


def prepare(X, Q, K):
    """Principal axes as in the authors' python/pca.py, and K centroids: the corpus mean for K = 1, k-means otherwise."""
    mu = X.mean(0)
    R = X - mu
    var, V = np.linalg.eigh((R.T @ R / len(R)).astype(np.float64))
    V, var = V[:, ::-1].astype(np.float32), np.maximum(var[::-1], 0)
    C, which = mu[None], np.zeros((len(X), 1))
    if K > 1:
        km = faiss.Kmeans(X.shape[1], K, niter=20, seed=1)
        km.train(X)
        C, which = km.centroids, km.index.search(X, 1)[1]
    (RUN / f"k{K}").mkdir(exist_ok=True)
    (RUN / f"k{K}").chmod(0o777)
    for name, A in (("x", X @ V), ("q", Q @ V), ("c", C @ V), ("v", var[None]), ("a", which)):
        write(RUN / f"k{K}/{name}", A)


def arm(binary, dist, side, K, sizes, d):
    B = [f"{8 * s / d:.6f}" for s in sizes]
    p = subprocess.run(["sh", JAIL, "-C", str(RUN.parent), "--", f"run/{binary}", f"run/k{K}", dist, side, *B], capture_output=True, text=True, check=False)
    if p.returncode:
        raise SystemExit(p.stderr[-2000:])
    for ln in p.stdout.splitlines():
        if ln.startswith("OUT "):
            _, b, bits, dims, segs, enc, plan = ln.split()
            yield RUN / f"k{K}/out_{dist}_{side}_{b}", int(bits), int(dims), int(segs), float(enc), plan


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("--")]
    quick, only = "--quick" in sys.argv, [a[7:] for a in sys.argv[1:] if a.startswith("--only=")]   # --only='256 clusters' keeps the arms whose name ends so
    todo = [a for a in ARMS if not only or a[0].endswith(tuple(only))]
    for name in names:
        X, Q, rel = load(name)
        judge, (n, d) = Judge(X, Q, rel), X.shape
        for K in {a[4] for a in todo}:
            prepare(X, Q, K)
        for label, binary, dist, side, K in todo:
            seen = set()
            for out, bits, dims, segs, enc, plan in arm(binary, dist, side, K, SIZES[1::4] if quick or dist == "ip" else SIZES, d):
                if plan in seen:
                    continue
                seen.add(plan)
                ids, sco = (np.fromfile(f"{out}.{e}", t).reshape(len(Q), -1) for e, t in (("ids", np.int32), ("sco", np.float32)))
                S = np.full((len(Q), n), -np.inf, np.float32)
                np.put_along_axis(S, ids.astype(np.int64), sco, 1)
                numbers = segs + (dist == "l2")   # a scale factor per segment, and one squared distance to the centroid
                by = bits / 8 + numbers * (4 if side == "float" else 1) + (K > 1)
                shared = 2 * d + d * dims + 2 * dims + (d * K if K > 1 else 0)
                r = {"data": name, "n": n, "d": d, "codec": label, "code": bits / 8, "bytes": by, "shared": shared, "total": round(by + shared / n, 1),
                     **judge(S), "segments": segs, "plan": plan, "encode_s": enc}
                print(json.dumps(r), flush=True)
                if not quick:
                    with open(HERE / "results/saq.jsonl", "a") as f:
                        f.write(json.dumps(r) + "\n")


if __name__ == "__main__":
    main()
