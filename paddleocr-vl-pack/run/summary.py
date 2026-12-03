"""Collect the numbers RESULTS.md cites into results/summary.json.

    python3 run/summary.py

Reads the parity, preprocessing, detokenizer, layout and sweep results in results/ and, when present, the sharded
pack manifests in out/packs/*/host/ (run/shard.py) for download sizes.
"""
import json
import statistics as st
from pathlib import Path

HERE = Path(__file__).resolve().parent
R = HERE.parent / "results"
PACKS = HERE.parent / "out" / "packs"


def load(name):
    p = R / name
    return json.loads(p.read_text()) if p.exists() else None


def mean(xs):
    xs = list(xs)
    return round(st.mean(xs), 4) if xs else None


out = {}

# pack sizes: raw bytes of weights.bin and the gzip shards the page downloads
out["pack_mb"] = {}
for d in sorted(PACKS.glob("*/manifest.json")):
    m = json.loads(d.read_text())
    e = {"raw": round(m["bytes"] / 1e6, 1)}
    host = d.parent / "host" / "manifest.json"
    if host.exists():
        e["gzip"] = round(sum(s["gzip"] for s in json.loads(host.read_text())["shards"]) / 1e6, 1)
    out["pack_mb"][d.parent.name] = e

# engine parity on the date crop, per pack, against transformers running the same weights
out["parity"] = {}
for f in sorted(R.glob("parity-date-*.json")):
    p = json.loads(f.read_text())
    out["parity"][p["pack"]] = {"tokens": f"{p['gen']['same_prefix']} of {p['gen']['ref_n']}", "same_prefix": p["gen"]["same_prefix"],
                                "ref_n": p["gen"]["ref_n"], "reason": p["gen"]["reason"],
                                "logits_rel": p["prefill_logits"]["rel"], "image_features_rel": p["image_features"]["rel"],
                                "swiftshader_vision_s": round(p["visionMs"] / 1000, 1), "swiftshader_ms_per_token": p["gen"]["msPerToken"]}

pre = load("pre_parity.json")
out["preprocess"] = {"cases": len(pre["cases"]), "failures": pre["failures"]}
det = load("detok.json")
if det:
    out["detok"] = det

# layout model: ONNX Runtime Web against the reference, and the JS pre/post-processing against transformers
out["layout_ort"] = {}
for ep in ("wasm", "webgpu"):
    d = load(f"layout-ort-{ep}.json")
    if d:
        out["layout_ort"][ep] = {"kept": d["kept"], "kept_ref": d["kept_ref"], "same_classes": d["same_classes"], "same_order": d["same_order"],
                                 "max_quad_px": d["max_quad_px"], "adapter": d["adapter"], "run_ms_median": sorted(d["runMs"])[len(d["runMs"]) // 2]}
js = load("layout_js_parity.json")
out["layout_js"] = {"pages": len(js["pages"]), "failures": js["failures"]}

# the layout study: recall, recognizers on matched regions, recognizers on ground-truth crops
ls = load("layout_study.json")
rec = {}
for p in ls["pages"].values():
    for c, (hit, n) in p["recall"].items():
        r = rec.setdefault(c, [0, 0])
        r[0] += hit
        r[1] += n
out["layout_study"] = {"pages": len(ls["pages"]), "recall": rec,
                       "recall_text": round(rec["text_block"][0] / rec["text_block"][1], 3),
                       "layout_cpu_s_median": round(st.median(sum(p["layout_ms"].values()) for p in ls["pages"].values()) / 1000, 1)}
gt = {}
for lang, key in (("english", "en"), ("simplified_chinese", "zh")):
    xs = [v for v in ls["gt_crops"].values() if v["lang"] == lang]
    gt[key] = {"n": len(xs), "tiny": mean(x["tiny"]["score"] for x in xs), "small": mean(x["small"]["score"] for x in xs)}
out["layout_study"]["gt_crops"] = gt

h = load("layout_hybrid.json")
rows = [r for r in h["rows"] if r["matched"]]
split = {}
for name, val in (("plain", False), ("math", True)):
    xs = [r for r in rows if r["gt_has_math"] == val]
    split[name] = {"n": len(xs), **{k: mean(r["score"][k] for r in xs) for k in ("tiny", "small", "vl", "hybrid")}}
out["hybrid"] = {"elements": h["elements"], "matched": h["matched"], "routed_to_vl": h["routed_to_vl"],
                 "routing_vs_gt_math": h["routing_vs_gt_math"], "score_matched": h["score_matched"], "score_all": h["score_all"],
                 "ms_per_region_cpu": h["ms_per_region_cpu"], "split": split,
                 "hybrid_time_share": round(h["ms_per_region_cpu"]["hybrid"] / h["ms_per_region_cpu"]["vl"], 3)}

# the layout model quantized (run/layout_quant.py, run/layout_quant_eval.py): agreement with fp32 on 40 pages
lq = load("layout_quant.json")
if lq:
    gz = {"fp32": HERE.parent / "out" / "layout_ort" / "layout4_webgpu.onnx.gz", "int8": HERE.parent / "out" / "layout_q" / "int8.onnx.gz"}
    out["layout_quant"] = {"pages": lq["pages"], "median_ms_cpu": lq["median_ms_cpu"], "variants": {}}
    for v, d in lq["variants"].items():
        tb = d["gt_recall"]["text_block"]
        e = {k: d[k] for k in ("regions", "matched", "precision", "recall", "f1", "mean_iou", "order_pairs_same", "pages_same_labels")}
        e["text_block_recall"] = f"{tb[0]} of {tb[1]}"
        e["raw_mb"] = round(d["bytes"] / 1e6, 1)
        if v in gz and gz[v].exists():
            e["gzip_mb"] = round(gz[v].stat().st_size / 1e6, 1)
        out["layout_quant"]["variants"][v] = e
    for ep in ("wasm", "webgpu"):
        d = load(f"layout-ort-int8-{ep}.json")
        if d:
            out["layout_quant"]["ort_int8_" + ep] = {"kept": d["kept"], "kept_ref": d["kept_ref"], "same_classes": d["same_classes"],
                                                     "same_order": d["same_order"], "max_quad_px": d["max_quad_px"],
                                                     "matched_to": d.get("matched_to")}

# real-GPU timings from the GPU bridge (bridge/page-job.js on Oskar's Mac); each image's second, warm run
mac = load("bridge-job-mac.json")
if mac:
    o = mac["outputs"]
    out["mac"] = {"adapter": mac["adapter"], "errors": len(o["errors"]), "packs": {}, "layout": {}}
    for pk, v in o["packs"].items():
        e = {}
        for im in v["images"]:
            r = im["runs"][-1]
            e[im["task"]] = {k: r[k] for k in ("totalMs", "visionMs", "prefillMs", "decodeMs", "tokens", "promptTokens", "tokPerS")}
            e[im["task"]]["total_s"] = round(r["totalMs"] / 1000, 1)
            e[im["task"]]["vision_s"] = round(r["visionMs"] / 1000, 1)
            e[im["task"]]["vision_share"] = round(r["visionMs"] / r["totalMs"], 2)
        out["mac"]["packs"][pk] = e
    for k, v in o["layout"].items():
        warm = [x["run_ms"] for x in v["runs"][1:]]
        out["mac"]["layout"][k.replace(".onnx", "").replace(" ", "_")] = {
            "run_ms_warm": round(sum(warm) / len(warm)), "pre_ms_warm": round(sum(x["pre_ms"] for x in v["runs"][1:]) / len(warm)),
            "regions": v["runs"][-1]["regions"], "labels": v["labels"]}
    L = out["mac"]["layout"]
    out["mac"]["layout_same_labels"] = len({tuple(v["labels"]) for v in L.values()}) == 1

# the quantization sweep (run/score.py output)
sw = load("sweep.json")
if sw:
    out["sweep"] = {}
    for scheme, t in sw.items():
        a = t["agg"]
        out["sweep"][scheme] = {c: {k: a[c].get(k) for k in ("n", "score", "same_ids", "sim_base", "diff_base", "hit_cap", "teds_s") if k in a[c]}
                                for c in a}
    # the shipped packs by name
    PACK_SCHEME = {"int8": "all=r127", "q4": "all=g32r7", "g64": "all=g64r7,tab=g32r7"}   # g64: tested, not built
    out["packs"] = {}
    for name, scheme in PACK_SCHEME.items():
        a = sw.get(scheme, {}).get("agg", {}).get("all")
        if a and "diff_base" in a:
            d = a["diff_base"]
            out["packs"][name] = {"scheme": scheme, "score": a["score"], "same_ids": a["same_ids"], "sim_base": a["sim_base"],
                                  "diff": d[0], "diff_lo": d[1], "diff_hi": d[2], "drop": -d[0], "drop_max": -d[1], "n": a["n"]}
    if "bf16" in sw:
        out["packs"]["bf16"] = {"score": sw["bf16"]["agg"]["all"]["score"], "n": sw["bf16"]["agg"]["all"]["n"],
                                **{c: sw["bf16"]["agg"][c]["score"] for c in ("text_block", "title", "equation_isolated", "table")},
                                "table_teds_s": sw["bf16"]["agg"]["table"].get("teds_s")}
    base = sw.get("bf16")
    if base:
        sel = {s["id"]: s for s in json.loads((HERE.parent / "out" / "odb" / "selection.json").read_text())} \
            if (HERE.parent / "out" / "odb" / "selection.json").exists() else None
        if sel:
            vl = {}
            for lang, key in (("english", "en"), ("simplified_chinese", "zh")):
                xs = [e["score"] for cid, e in base["crops"].items()
                      if e["category"] in ("text_block", "title") and sel[cid]["lang"] == lang and "score" in e]
                vl[key] = {"n": len(xs), "vl": mean(xs)}
            out["layout_study"]["gt_crops_vl_bf16"] = vl

(R / "summary.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(json.dumps(out, ensure_ascii=False, indent=1)[:4000])
