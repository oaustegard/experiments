"""Check the f32 exact graph against a float64 reference on a row subsample."""
import argparse, json
from pathlib import Path
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--vectors", required=True)
ap.add_argument("--graph", required=True)
ap.add_argument("--rows", type=int, default=512)
ap.add_argument("--k", type=int, default=10)
ap.add_argument("--out", default=None)
a = ap.parse_args()

X = np.ascontiguousarray(np.load(a.vectors), dtype=np.float32)
g = np.load(a.graph)
idx = g["idx"]; sco = g["score"]
n = X.shape[0]
rng = np.random.default_rng(0)
rows = rng.choice(n, size=a.rows, replace=False)

X64 = X.astype(np.float64)
agree = 0; total = 0; set_agree = 0
max_abs = 0.0
for r in rows:
    s = X64 @ X64[r]
    s[r] = -2.0
    top = np.argpartition(-s, a.k)[: a.k]
    top = top[np.argsort(-s[top])]
    ref_scores = s[top]
    got = idx[r][: a.k]
    agree += int((top == got).sum())
    set_agree += len(set(top.tolist()) & set(got.tolist()))
    total += a.k
    max_abs = max(max_abs, float(np.abs(ref_scores - sco[r][: a.k].astype(np.float64)).max()))

rec = {
    "rows_checked": int(a.rows), "k": a.k,
    "ordered_agreement": agree / total,
    "set_agreement": set_agree / total,
    "max_abs_score_error_vs_f64": max_abs,
}
print(json.dumps(rec, indent=1))
if a.out:
    Path(a.out).write_text(json.dumps(rec, indent=1) + "\n")
