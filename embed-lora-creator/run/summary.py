"""Collect the grid's per-run files into results/summary.json and print the table.

    python3 run/summary.py

One row per run: nDCG@10 on the test queries before training and after 100 and 300 steps, the paired
difference from the base model at 300 steps with a bootstrap 95% interval over queries, and the number of
queries that moved up and down. Runs of the same arm are also paired against the frozen-head run of the
same data, pairs and seed.
"""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
R = HERE / "results"


def boot(d, n=10000, seed=0):
    r = np.random.default_rng(seed)
    m = d[r.integers(0, len(d), (n, len(d)))].mean(1)
    return [round(float(x), 4) for x in np.percentile(m, [2.5, 97.5])]


runs, base = {}, {}
for f in sorted(R.glob("*-r*-s*.json")):
    j = json.loads(f.read_text())
    if "evals" not in j or str(j["args"]["steps"]) not in j["evals"]:
        continue
    runs[f.stem] = j
    if "0" in j["evals"] and not j["args"].get("dense_from"):
        base[j["args"]["data"]] = np.array(j["evals"]["0"]["per_query"])
rows = []
for name, j in runs.items():
    a, e = j["args"], j["evals"]
    b = base.get(a["data"])
    end = str(a["steps"])
    last = np.array(e[end]["per_query"])
    row = {"run": name, "data": a["data"], "pairs": a["pairs"] + ("hard" if a.get("hard") else ""), "head": a["head"], "rank": a["rank"], "seed": a["seed"],
           "trainable": j["trainable"], "adapter_bytes_f16": j["trainable"] * 2,
           "ndcg@10_start": round(e["0"]["ndcg@10"], 4) if "0" in e else None, "ndcg@10_mid": {k: round(v["ndcg@10"], 4) for k, v in e.items() if k not in ("0", end)}, "steps": a["steps"], "ndcg@10": round(e[end]["ndcg@10"], 4), "hit@10": round(e[end]["hit@10"], 4),
           "loss_last20": round(float(np.mean(j["loss"][-20:])), 4)}
    if b is not None:
        d = last - b
        row.update({"base": round(float(b.mean()), 4), "delta": round(float(d.mean()), 4), "delta_ci95": boot(d), "up": int((d > 1e-9).sum()), "down": int((d < -1e-9).sum())})
    fz = runs.get(name.replace(f"-{a['head']}-", "-frozen-"))
    if a["head"] != "frozen" and fz:
        d = last - np.array(fz["evals"][end]["per_query"])
        row.update({"vs_frozen": round(float(d.mean()), 4), "vs_frozen_ci95": boot(d)})
    own = runs.get(name.split("-dense_")[0]) if a.get("dense_from") else None
    if own:   # the same run with the model's own head
        d = last - np.array(own["evals"][end]["per_query"])
        row.update({"vs_own_head": round(float(d.mean()), 4), "vs_own_head_ci95": boot(d)})
    rows.append(row)
# The page's pipeline on the Mac (run/bridge_score.py files): every run, and each arm's mean over seeds.
mac = {}
for f in sorted(R.glob("bridge_*.json")):
    j = json.loads(f.read_text())
    d = mac.setdefault(j["data"], {"base": j["base"]["ndcg@10"], "n_docs": j["n_docs"], "device": j.get("device"), "arms": {}})
    for r in j["runs"]:
        if r.get("error"):
            continue
        arm = r["name"].removesuffix(f"_s{r['seed']}")
        d["arms"].setdefault(arm, {"seeds": {}})["seeds"][str(r["seed"])] = {k: r[k] for k in ("ndcg@10", "delta", "delta_ci95", "msPerStep", "trainMs", "embedMs", "adapter_bytes", "loss_last10")}
for d in mac.values():
    for arm in d["arms"].values():
        v = [x["ndcg@10"] for x in arm["seeds"].values()]
        arm.update({"n": len(v), "mean": round(float(np.mean(v)), 4), "min": min(v), "max": max(v), "mean_delta": round(float(np.mean(v)) - d["base"], 4),
                    "ms_per_step": round(float(np.mean([x["msPerStep"] for x in arm["seeds"].values()])), 1)})
out = {"base": {k: round(float(v.mean()), 4) for k, v in base.items()}, "runs": {r["run"]: r for r in rows}, "mac": mac}
(R / "summary.json").write_text(json.dumps(out, indent=1))
print(f"{'run':58s} {'params':>7s} {'base':>6s} {'end':>6s} {'delta':>7s}  ci95              up/down  vs frozen   (start, mid)")
for r in rows:
    print(f"{r['run']:58s} {r['trainable']:7d} {r.get('base', float('nan')):6.4f} {r['ndcg@10']:6.4f} {r.get('delta', float('nan')):+7.4f}  "
          f"{r.get('delta_ci95', '')!s:17s} {r.get('up', '')}/{r.get('down', '')}  {r.get('vs_frozen', '')} {r.get('vs_frozen_ci95', '')}  {r['ndcg@10_start']} {r['ndcg@10_mid']}")
for data, d in mac.items():
    print(f"\nMac, {data}: base {d['base']}, {d['n_docs']} passages")
    for name, arm in d["arms"].items():
        print(f"  {name:22s} n={arm['n']} mean {arm['mean']:.4f} ({arm['mean_delta']:+.4f})  {[x['ndcg@10'] for x in arm['seeds'].values()]}  {arm['ms_per_step']} ms/step")
