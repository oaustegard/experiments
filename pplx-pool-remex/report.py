#!/usr/bin/env python3
"""Tables and summary.json for pplx-pool-remex (adapted from lateon-pool-remex/report3.py).

Each quantized arm's score is the per-query mean over rotation seeds 42, 1, 2, 3; float
arms have one row (seed 0). A paired difference is taken on those per-query means, with
a 5,000-resample bootstrap over queries (95% CI); where both arms ran the same seeds, the
number of seeds in which a beat b is listed beside it."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PAIRS = [("none 2-bit", "none 1-bit"), ("st pf2 2-bit", "none 1-bit"), ("st pf4 4-bit", "none 1-bit"),
         ("st pf4 2-bit", "none 1-bit"), ("st pf2 1-bit", "none 1-bit"), ("st pf4 4-bit", "st pf2 2-bit"),
         ("st pf2 4-bit", "none 2-bit"), ("st pf4 4-bit", "none 8-bit"), ("none 8-bit", "none fp32"),
         ("none 2-bit", "none fp32"), ("none 1-bit", "none fp32"),
         ("st pf2 fp32", "none fp32"), ("st pf4 fp32", "none fp32")]


def boot(d, n=5000, seed=0):
    rng = np.random.default_rng(seed)
    m = d[rng.integers(0, len(d), size=(n, len(d)))].mean(1)
    return [round(float(d.mean()), 4), round(float(np.percentile(m, 2.5)), 4), round(float(np.percentile(m, 97.5)), 4)]


def main():
    summary, out = {}, []
    for corpus in ("scifact", "nfcorpus"):
        f = HERE / f"results_{corpus}.jsonl"
        if not f.exists():
            continue
        by = {}
        for r in map(json.loads, open(f)):
            by.setdefault(r["arm"], {})[r["seed"]] = r
        pq = {arm: np.mean([s["perquery"] for s in seeds.values()], axis=0) for arm, seeds in by.items()}
        S = summary[corpus] = {"rows": {}, "pairs": {}}
        out.append(f"### {corpus} (mean over rotation seeds)\n")
        out.append("| arm | tok/doc | B/doc (remex) | B/doc (codes only) | nDCG@10 | seeds | range |")
        out.append("|---|---:|---:|---:|---:|---:|---|")
        for arm, seeds in by.items():
            ms = [s["ndcg10"] for s in seeds.values()]
            r0 = next(iter(seeds.values()))
            S["rows"][arm] = dict(ndcg=round(float(pq[arm].mean()), 4), n=len(ms), range=[min(ms), max(ms)],
                                  tok=r0["tokens_per_doc"], bytes=r0["bytes_per_doc"],
                                  bytes_codes_only=r0["bytes_codes_only"])
            out.append(f"| {arm} | {r0['tokens_per_doc']:.1f} | {r0['bytes_per_doc']:,.0f} | "
                       f"{r0['bytes_codes_only']:,.0f} | {pq[arm].mean():.4f} | {len(ms)} | {min(ms):.4f}–{max(ms):.4f} |")
        out.append("")
        out.append("| a | b | B/doc a / b | Δ a − b [95% CI] | seeds with a > b |")
        out.append("|---|---|---|---|---|")
        for a, b in PAIRS:
            if a not in by or b not in by:
                continue
            ci = boot(pq[a] - pq[b])
            shared = sorted(set(by[a]) & set(by[b]))
            per = [round(by[a][s]["ndcg10"] - by[b][s]["ndcg10"], 4) for s in shared]
            S["pairs"][f"{a} vs {b}"] = dict(delta=ci, per_seed=per)
            wins = f"{sum(p > 0 for p in per)} of {len(per)}" if per else "—"
            out.append(f"| {a} | {b} | {S['rows'][a]['bytes']:,.0f} / {S['rows'][b]['bytes']:,.0f} | "
                       f"{ci[0]:+.4f} [{ci[1]:+.4f}, {ci[2]:+.4f}] | {wins} |")
        out.append("")
    json.dump(summary, open(HERE / "summary.json", "w"), indent=1)
    print("\n".join(out))


if __name__ == "__main__":
    main()
