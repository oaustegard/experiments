"""Builds results/shared/table.md: frozen-head r2 arms vs per-label-head sep-r2, mean of seeds and paired gaps."""
import json
from pathlib import Path

import numpy as np

R = Path(__file__).resolve().parent.parent / "results"
LABELS, SEEDS = ("topic", "sentiment", "shitpost", "sarcasm"), (0, 1, 2)
heads = json.loads((R / "shared" / "heads.json").read_text())


def v(label, seed, arm):
    if arm == "sep-r2":
        return json.loads((R / f"{label}-s{seed}.json").read_text())["arms"]["sep-r2"]["value"]
    if arm.startswith("bare-"):
        h = arm[5:]
        return heads[f"{'pool' if h == 'pool' else 'loo-' + label}-s{seed}"]["bare_test"][label]
    a = arm.split("-")[1]
    f = R / "shared" / f"{label}-s{seed}-{a}.json"
    return json.loads(f.read_text())["arms"][arm]["value"] if f.exists() else None


arms = ["sep-r2", "frozen-pool-r2", "frozen-loo-r2", "frozen-rand-r2", "bare-pool", "bare-loo"]
rows, summ = [], {}
for arm in arms:
    cells = []
    for L in LABELS:
        xs = [v(L, s, arm) for s in SEEDS]
        ok = [x for x in xs if x is not None]
        d = [x - v(L, s, "sep-r2") for s, x in zip(SEEDS, xs) if x is not None]
        summ.setdefault(arm, {})[L] = {"mean": float(np.mean(ok)) if ok else None, "n": len(ok),
                                       "paired_vs_sep_r2": float(np.mean(d)) if d else None, "per_seed": xs}
        cells.append(f"{np.mean(ok):.3f} ({np.mean(d):+.3f})" if ok else "-")
    rows.append(f"| {arm} | " + " | ".join(cells) + " |")
out = ["| arm (mean of seeds; paired gap vs sep-r2) | topic acc | sentiment acc | shitpost AUC | sarcasm AUC |",
       "|---|---|---|---|---|", *rows]
(R / "shared" / "table.md").write_text("\n".join(out) + "\n")
(R / "shared" / "summary.json").write_text(json.dumps(summ, indent=1) + "\n")
print("\n".join(out))
