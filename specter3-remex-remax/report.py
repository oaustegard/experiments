"""Tables and paired-bootstrap CIs from bench.py output.

    python3 report.py OUT_PREFIX [REF_ARM]

Each arm against REF_ARM (default bin1024, SPECTER3's production 128 B format): macro delta over
sets with a 95% CI from 2,000 paired bootstrap draws, resampling queries (rows) within each set
and re-averaging over sets, as the report's paired bootstrap over queries.
"""
import json
import sys

import numpy as np

B = 2000


def boot(a: dict, b: dict, sets, col=None, seed=0):
    rng = np.random.default_rng(seed)
    draws = np.zeros(B)
    point = []
    for s in sets:
        x, y = a[s], b[s]
        if col is not None:
            x, y = x[:, col], y[:, col]
        d = x - y
        point.append(d.mean())
        idx = rng.integers(0, len(d), (B, len(d)))
        draws += d[idx].mean(1)
    draws /= len(sets)
    return float(np.mean(point)), float(np.percentile(draws, 2.5)), float(np.percentile(draws, 97.5))


def main():
    pre = sys.argv[1]
    ref = sys.argv[2] if len(sys.argv) > 2 else "bin1024"
    res = json.load(open(pre + ".json"))
    z = np.load(pre + "_perquery.npz")
    per = {}
    for k in z.files:
        arm, kind, st = k.split("|")
        per.setdefault(arm, {}).setdefault(kind, {})[st] = z[k]
    sets, deep = res["meta"]["sets"], res["meta"]["deep_sets"]
    print(f"{len(sets)} sets ({len(deep)} deep for recall); ref = {ref}\n")
    print("| arm | B/vec | rank nDCG@10 | Δ vs ref [95% CI] | R@100 | Δ vs ref [95% CI] | R@1000 | Δ vs ref [95% CI] |")
    print("|---|---:|---:|---|---:|---|---:|---|")
    rows = sorted(res["results"], key=lambda r: (float(str(r["bytes"]).split(" ")[0]) if r["bytes"] else 0, r["arm"]))
    for r in rows:
        a = r["arm"]
        cells = [a, str(r["bytes"])]
        if "rank_ndcg10" in r:
            m, lo, hi = boot(per[a]["rank"], per[ref]["rank"], sets)
            cells += [f"{r['rank_ndcg10']:.4f}", f"{m:+.4f} [{lo:+.4f}, {hi:+.4f}]"]
        else:
            cells += ["—", "—"]
        for col, key in ((0, "ret_r100"), (1, "ret_r1000")):
            m, lo, hi = boot(per[a]["ret"], per[ref]["ret"], deep, col)
            cells += [f"{r[key]:.4f}", f"{m:+.4f} [{lo:+.4f}, {hi:+.4f}]"]
        print("| " + " | ".join(cells) + " |")


if __name__ == "__main__":
    main()
