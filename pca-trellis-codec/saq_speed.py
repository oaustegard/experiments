"""One-thread time and recall of the SAQ authors' own top-10 search on 100,000 Quora vectors, at several pruning widths.

    python3 saq_speed.py        writes results/saq_speed.json; run it on an otherwise idle machine

run/driver_time is saq/driver.cpp built like run/driver2 (see saq_bench.py) with saq/4-adjustable-pruning.patch applied too. The
patch reads the constant `const_bound` from SAQ_FAST: 0.58 as released, and a larger value discards fewer vectors after the first
bit of each code. SAQ_VARS sets the other width, searcher_vars_bound_m, 4 as released. The timed index keeps each number beside
the codes as a 4-byte float, and `bytes` counts them so. `rotate_ms` is the query's rotation to the principal axes, which the
driver receives already done; add it to `ms`.
"""
import json
import subprocess
import time

import faiss
import numpy as np

from bench import HERE, load, top
from saq_bench import JAIL, RUN, prepare
from speed import CPU


def main():
    X, Q, _ = load("quora-eg2")
    prepare(X, Q, 1)
    T, rows = top(Q @ X.T, 10), []
    faiss.omp_set_num_threads(1)
    rot = faiss.RandomRotationMatrix(X.shape[1], X.shape[1])   # any 768 x 768 matrix costs the same to apply
    rot.init(1)
    t = time.perf_counter()
    for q in Q:
        rot.apply(q[None])
    rotate = round((time.perf_counter() - t) / len(Q) * 1000, 3)
    for fast, wide in (("0.58", "4"), ("0.58", "8"), ("1.0", "4"), ("1.5", "4"), ("2.0", "8"), ("3.0", "8")):
        p = subprocess.run(["sh", JAIL, "-C", str(RUN.parent), "-e", f"SAQ_FAST={fast}", "-e", f"SAQ_VARS={wide}", "--", "run/driver_time", "run/k1", "l2", "time",
                            "0.5", "1.0", "1.25"], capture_output=True, text=True, check=True)
        for ln in p.stdout.splitlines():
            if ln.startswith("TIME "):
                _, b, bits, segs, ms, _, plan = ln.split()
                ids = np.fromfile(RUN / f"k1/time_{b}.ids", np.uint32).reshape(len(Q), 10)
                hit = float(np.mean([len(set(u) & set(v)) / 10 for u, v in zip(ids, T)]))
                rows.append({"fast_bound": float(fast), "vars_bound": float(wide), "code": int(bits) / 8, "bytes": int(bits) / 8 + 4 * (int(segs) + 1),
                             "ms": float(ms), "recall10": round(hit, 4), "plan": plan})
                print(json.dumps(rows[-1]), flush=True)
    (HERE / "results/saq_speed.json").write_text(json.dumps({"cpu": CPU.split("model name")[1].split(":")[1].split("\n")[0].strip(), "threads": 1, "rotate_ms": rotate, "rows": rows}, indent=1))


if __name__ == "__main__":
    main()
