"""results/t4-bench-*.json -> results/t4-summary.json (the median over runs, and each run's value) and the write-up's tables."""
import glob, json, statistics as st
runs = [json.load(open(f)) for f in sorted(glob.glob("results/t4-bench-*.json"))]
assert all(r["same"] and r["colSame"] in (True, None) for d in runs for r in d["rows"]), "an answer differed"
names = {16: "16kb", 64: "64kb", 256: "256kb", 512: "512kb", 1000: "1mb", 2000: "2mb", 4000: "4mb", 16000: "16mb", 64000: "64mb"}
out = {"adapter": runs[0]["adapter"], "chrome": runs[0]["chrome"], "runs": len(runs), "ms": {}}
for i, r in enumerate(runs[0]["rows"]):
    k = r["name"].split(".")[0] if r["name"] != "records" else names[min(names, key=lambda n: abs(n * 1000 - r["bytes"]))]
    rows = [d["rows"][i] for d in runs]
    e = {"bytes": r["bytes"], "tokens": r["tokens"]}
    for a in r["ms"]: e[a] = round(st.median(x["ms"][a] for x in rows), 3); e[a + "_runs"] = [round(x["ms"][a], 3) for x in rows]
    e["shaders"] = round(st.median(sum(x["stages"].values()) for x in rows), 3)
    e["emit"] = round(st.median(x["stages"]["emit"] for x in rows), 3)
    out["ms"][k] = e
def x(a, b): return round(a / b, 2)
for e in out["ms"].values():
    e["index_vs_js"] = x(e["jsTape"], e["gpuTape"]); e["index_vs_parse"] = x(e["jsonParse"], e["gpuTape"]); e["objects_slowdown"] = x(e["gpuObjects"], e["jsonParse"])
    if "gpuColumn" in e: e["column_vs_parse"] = x(e["jsonColumn"], e["gpuColumn"]); e["column_vs_regex"] = x(e["regexColumn"], e["gpuColumn"])
json.dump(out, open("results/t4-summary.json", "w"), indent=1)
f = lambda v: "–" if v is None else f"{v:.2f}" if v < 1 else f"{v:.1f}" if v < 100 else f"{v:.0f}"
cols = ["jsonColumn", "regexColumn", "gpuColumn", "jsTape", "gpuTape", "jsonParse", "gpuObjects", "shaders"]
for k, e in out["ms"].items(): print(f"| {k} | " + " | ".join(f(e.get(c)) for c in cols) + " |", {c: e.get(c) for c in ("index_vs_js", "index_vs_parse", "objects_slowdown", "column_vs_parse", "column_vs_regex")})
