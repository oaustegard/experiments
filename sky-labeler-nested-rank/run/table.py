"""Collect results/*.json into results/summary.json and a markdown table (mean and range over seeds).

    python3 -I run/table.py

Nested arms come from <label>-s<seed>-nested.json when that file exists (seed-0 reruns), otherwise from
<label>-s<seed>.json; the nested entries in a seed-0 file that has a -nested sibling are the first pass's
mis-scored ones and are ignored.
"""
import json
from pathlib import Path

import numpy as np

RES = Path(__file__).resolve().parent.parent / "results"
LABELS = ["topic", "sentiment", "shitpost", "sarcasm"]
ROWS = [("nested-r1", "nested r1"), ("nested-r2", "nested r2"), ("nested-r4", "nested r4"), ("nested-r8", "nested r8"),
        ("nested-r16", "nested r16"), ("sep-r2", "separate r2"), ("sep-r8", "separate r8"), ("sep-r16", "separate r16"),
        ("svd16-r1", "SVD of sep r16 to r1"), ("svd16-r2", "SVD of sep r16 to r2"), ("svd16-r4", "SVD of sep r16 to r4"),
        ("svd16-r8", "SVD of sep r16 to r8")]


def collect():
    out = {}
    for L in LABELS:
        seeds = {}
        for f in sorted(RES.glob(f"{L}-s*.json")):
            if f.stem.endswith("-nested"):
                continue
            s = int(f.stem.split("-s")[1])
            arms = dict(json.loads(f.read_text())["arms"])
            nf = RES / f"{L}-s{s}-nested.json"
            if nf.exists():
                arms = {k: v for k, v in arms.items() if not k.startswith("nested")}
                arms.update(json.loads(nf.read_text())["arms"])
            seeds[s] = arms
        out[L] = seeds
    return out


def main():
    data = collect()
    summ, lines = {}, []
    hdr = "| Arm | bytes | " + " | ".join(f"{L} ({'AUC' if L in ('shitpost', 'sarcasm') else 'acc'})" for L in LABELS) + " |"
    lines += [hdr, "|" + "---|" * (2 + len(LABELS))]
    for key, name in ROWS:
        cells, nbytes = [], None
        for L in LABELS:
            vals = [a[key]["value"] for a in data[L].values() if key in a]
            if vals:
                nbytes = next(a[key]["spike_bytes"] for a in data[L].values() if key in a)
                summ.setdefault(L, {})[key] = {"mean": float(np.mean(vals)), "min": float(min(vals)), "max": float(max(vals)),
                                               "n": len(vals), "values": vals}
                cells.append(f"{np.mean(vals):.3f} ({min(vals):.3f}-{max(vals):.3f}, n={len(vals)})" if len(vals) > 1 else f"{vals[0]:.3f} (n=1)")
            else:
                cells.append("-")
        lines.append(f"| {name} | {nbytes // 1000 if nbytes else '-'} KB | " + " | ".join(cells) + " |")
    # paired by seed: nested prefix minus separate spike, nested prefix minus SVD cut, at the same rank
    lines += ["", "| Paired difference (same seed) | " + " | ".join(LABELS) + " |", "|" + "---|" * (1 + len(LABELS))]
    pairs = {}
    for r in (2, 8, 16):
        for other, oname in (("sep", "separate"), ("svd16", "SVD cut")):
            if other == "svd16" and r == 16:
                continue
            cells = []
            for L in LABELS:
                d = [a[f"nested-r{r}"]["value"] - a[f"{other}-r{r}"]["value"] for a in data[L].values()
                     if f"nested-r{r}" in a and f"{other}-r{r}" in a]
                pairs.setdefault(L, {})[f"nested-r{r}_minus_{other}-r{r}"] = d
                cells.append(f"{np.mean(d):+.3f} ({', '.join(f'{x:+.3f}' for x in d)})" if d else "-")
            lines.append(f"| nested r{r} - {oname} r{r} | " + " | ".join(cells) + " |")
    (RES / "summary.json").write_text(json.dumps({"by_arm": summ, "paired": pairs}, indent=1) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
