"""Medians over the T4 runs:  python3 run/summary.py results/t4-batch.json results/t4-1.json results/t4-2.json ... > results/t4-summary.json
The first file is a run with {"only": [], "batch": true}; only its `batch` times are used."""
import json, sys
from statistics import median
alone, *runs = [json.load(open(p)) for p in sys.argv[1:]]
assert not any(x["batch"]["differ"] for x in alone["rows"])
alone = {x["sample"]: x["batch"]["ms"] for x in alone["rows"]}
assert all(x["agree"] for r in runs for x in r["rows"]) and not any(r["errors"] for r in runs)
out = {"runs": len(runs), "adapter": runs[0]["adapter"], "cores": runs[0]["cores"], "chrome": runs[0]["chrome"], "columns": runs[0]["rows"][-1]["columns"],
       "compared": sum(x["compared"] for r in runs for x in r["rows"]), "differ": sum(x["differ"] for r in runs for x in r["rows"]), "sizes": {}}
def settled(cold, usual):                                    # ms spent before the first run of 5 steps within 1.3 times the usual
    spent = 0
    for i, t in enumerate(cold):
        if len(cold) >= i + 5 and all(u <= 1.3 * usual for u in cold[i:i + 5]): return spent
        spent += t
    return spent
r3 = lambda v: float(f"{v:.3g}")
names = {x["sample"]: x for r in runs for x in r["rows"]}
for x in sorted(names.values(), key=lambda x: x["rows"]):
    rows = [y for r in runs for y in r["rows"] if y["sample"] == x["sample"]]
    row = {"rows": x["rows"], "runs": len(rows)}
    for f in ("convertMs", "sendMs", "sentMB", "gpuMB"): row[f] = r3(median(y[f] for y in rows))
    row["gpu_alone"] = r3(median(alone[x["sample"]])); row["gpu_alone_range"] = [r3(f(alone[x["sample"]])) for f in (min, max)]
    for j, e in enumerate(x["engines"]):
        name = e["key"] if e["key"] != "js" else "js" + e["detail"].split()[0]
        if all("ms" in y["engines"][j] and y["engines"][j]["ms"] for y in rows):
            row[name] = r3(median(y["engines"][j]["ms"] for y in rows)); row[name + "_range"] = [r3(f(y["engines"][j]["ms"] for y in rows)) for f in (min, max)]
            if name == "gpu":                                  # the GPU after a pause: its first step, and how long until steps take their usual time
                row["gpu_first"] = r3(median(median(y["engines"][j]["cold"][:3]) for y in rows))
                row["gpu_until_ms"] = r3(median(settled(y["engines"][j]["cold"], y["engines"][j]["ms"]) for y in rows))
            row[name + "_p95"] = r3(median(y["engines"][j]["p95"] for y in rows))
            if name != "gpu" and "gpu" in row: row[name + "_vs_gpu"] = r3(row[name] / row["gpu"])
        else: row[name] = None
    out["sizes"][x["sample"].replace("taxi-", "").replace(" ", "-")] = row
print(json.dumps(out, indent=1))
