"""Summarize the Kaggle sweep (out/kaggle-full/sweep-*.json) into results/sweep_kaggle.json.

Per scheme, against the bf16 arm on the same page: character similarity (1 - normalized Levenshtein), identical
token prefix, pages fully identical, pages that hit the token cap; and a paired bootstrap of the mean similarity
difference against all-int8 (10,000 resamples of pages).
"""
import json, random, statistics as st
from pathlib import Path
from rapidfuzz.distance import Levenshtein

HERE = Path(__file__).resolve().parents[1]
res = {}
for f in sorted((HERE / "out" / "kaggle-full").glob("sweep-*.json")):
    d = json.loads(f.read_text())
    res.update({k: v for k, v in d.items() if k != "_sizes"})
pages = sorted({k.split("|", 1)[1] for k in res if k.startswith("bf16|")})
schemes = []
for k in res:
    s = k.split("|", 1)[0]
    if s not in schemes:
        schemes.append(s)
per = {}
for s in schemes:
    rows = {}
    for p in pages:
        a, b = res.get(f"bf16|{p}"), res.get(f"{s}|{p}")
        if not a or not b or "error" in a or "error" in b:
            continue
        sim = Levenshtein.normalized_similarity(a["text"], b["text"])
        pre = 0
        for x, y in zip(a["ids"], b["ids"]):
            if x != y:
                break
            pre += 1
        rows[p] = {"sim": sim, "prefix": pre, "same": a["ids"] == b["ids"], "cap": b["hit_cap"], "tokens": len(b["ids"]),
                   "seconds": b["seconds"], "fine": b["fine"]}
    per[s] = rows
ref = per["all=r127,tab=r127"]
random.seed(0)
out = {"pages": pages, "schemes": {}}
for s in schemes:
    rows = per[s]
    common = [p for p in rows if p in ref]
    diffs = [rows[p]["sim"] - ref[p]["sim"] for p in common]
    boots = sorted(st.mean(random.choice(diffs) for _ in diffs) for _ in range(10000)) if diffs else []
    out["schemes"][s] = {
        "pages": len(rows), "mean_sim": round(st.mean(r["sim"] for r in rows.values()), 4),
        "median_sim": round(st.median(r["sim"] for r in rows.values()), 4),
        "median_prefix": st.median(r["prefix"] for r in rows.values()),
        "identical": sum(r["same"] for r in rows.values()), "cap_hits": sum(r["cap"] for r in rows.values()),
        "vs_int8_mean_diff": round(st.mean(diffs), 4) if diffs else None,
        "vs_int8_ci95": [round(boots[250], 4), round(boots[9749], 4)] if boots else None,
        "per_page": rows}
(HERE / "results" / "sweep_kaggle.json").write_text(json.dumps(out, indent=1))
print(f"{'scheme':40s} pages  mean   median prefix ident cap  diff vs int8 [95% CI]")
for s, v in out["schemes"].items():
    print(f"{s:40s} {v['pages']:5d} {v['mean_sim']:.4f} {v['median_sim']:.4f} {v['median_prefix']:6} {v['identical']:5d} {v['cap_hits']:3d}  {v['vs_int8_mean_diff']} {v['vs_int8_ci95']}")
