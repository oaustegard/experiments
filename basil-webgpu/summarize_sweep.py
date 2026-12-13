"""Summarize loop_sweep.py output: accuracy with 95% Wilson interval, mean ms/pass,
and paired agreement vs loops=4 per (hf_repo, loops).

    python3 summarize_sweep.py results.jsonl [more.jsonl ...]

Rows with a `variant` (a retrofit) are labelled repo+variant and compared with their own
loops=4 rows if present, else with the plain repo's. A cell that an earlier file already
holds (another seed) is labelled #<file stem> and compared with that earlier cell.
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path


def wilson(k, n, z=1.959964):
    if n == 0:
        return float("nan"), float("nan")
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h


def main(paths, ref=4):
    cells = defaultdict(dict)  # (repo[+variant][#file], loops) -> {idx: row}
    for path in paths:
        mine = defaultdict(dict)
        for line in open(path):
            if line.strip():
                r = json.loads(line)
                label = r["hf_repo"] + (f"+{r['variant']}" if r.get("variant") else "")
                mine[(label, r["loops"])][r["idx"]] = r
        for (label, lp), rows in mine.items():
            if (label, lp) in cells:  # same cell from an earlier file (another seed): keep both
                label = f"{label}#{Path(path).stem}"
            cells[(label, lp)] = rows
    print(f"{'hf_repo':26} {'loops':>5} {'n':>4} {'acc':>6} {'95% Wilson':>15} {'ms/pass':>8} "
          f"{'agree@4':>8} {'same-ans':>8} {'n_pair':>6}")
    for (repo, lp) in sorted(cells):
        rows = cells[(repo, lp)]
        n = len(rows)
        k = sum(r["correct"] for r in rows.values())
        lo, hi = wilson(k, n)
        ms = sum(r["ms_per_pass"] for r in rows.values()) / n
        base = (cells.get((repo.split("#")[0], ref)) if lp != ref or "#" not in repo else None) \
            or cells.get((repo.split("#")[0].split("+")[0], ref), {})
        if "#" in repo and lp == ref:  # a second-seed ref cell: pair it with the first
            base = cells.get((repo.split("#")[0], ref), {})
        common = sorted(set(rows) & set(base))
        if common and rows is not base:
            ag = sum(rows[i]["correct"] == base[i]["correct"] for i in common) / len(common)
            same = sum(rows[i]["pred"] == base[i]["pred"] for i in common) / len(common)
            pr = f"{ag:8.3f} {same:8.3f} {len(common):6d}"
        else:
            pr = f"{'-':>8} {'-':>8} {len(common) if rows is base else 0:6d}"
        print(f"{repo:26} {lp:5d} {n:4d} {k / n:6.3f} [{lo:5.3f},{hi:5.3f}] {ms:8.1f} {pr}")
    print("agree@4: fraction of paired items with the same correct/wrong outcome as loops=4; "
          "same-ans: identical extracted answer")


if __name__ == "__main__":
    main(sys.argv[1:])
