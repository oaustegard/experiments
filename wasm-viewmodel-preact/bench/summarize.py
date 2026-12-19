#!/usr/bin/env python3
"""Reduce the per-run bench files (results/vm-simd-r*.json, results/vm-r*.json) to results/summary.json.

Each value is the median across runs and is rounded to the precision RESULTS.md shows it at.
  python3 bench/summarize.py
"""
import gzip
import json
import statistics as st
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
R = HERE / "results"
SELECTIVE = ["an", "ann", "anna", "oslo", "berg", "graniteworks", "ada berg", "zzz"]  # not "a" (95% match) or ""


def load(prefix):
    return [json.loads(p.read_text()) for p in sorted(R.glob(f"{prefix}-r*.json"))]


simd, plain = load("vm-simd"), load("vm")
med = lambda xs: st.median(xs)
r1 = lambda x: round(x, 1)
r2 = lambda x: round(x, 2)


def per_query(runs, arm):
    """Median across runs of each query's time for one arm."""
    out = {}
    for q in [r["q"] for r in runs[0]["queries"]["rows"]]:
        vals = []
        for run in runs:
            row = next(r for r in run["queries"]["rows"] if r["q"] == q)
            vals.append(row["wasmMs"][arm] if arm in ("contains", "finder", "scan") else row[arm])
        out[q] = med(vals)
    return out


arms = {
    "simd_scan": per_query(simd, "scan"),
    "simd_finder": per_query(simd, "finder"),
    "simd_contains": per_query(simd, "contains"),
    "plain_finder": per_query(plain, "finder"),
    "plain_scan": per_query(plain, "scan"),
    "plain_contains": per_query(plain, "contains"),
    "js_includes": per_query(simd + plain, "jsMs"),
    "js_scan": per_query(simd + plain, "jsScanMs"),
}
sel = {k: [v[q] for q in SELECTIVE] for k, v in arms.items()}
# Ratios are of the selective medians, so they agree with the medians the write-up's table shows.
ratio = lambda a, b: r1(med(sel[a]) / med(sel[b]))

boot = lambda runs, k: med([r["boot"][k] for r in runs])
q0 = simd[0]["queries"]
summary = {
    "runs": {"simd": len(simd), "plain": len(plain), "chromium": simd[0]["chromium"]},
    "book": {
        "rows": simd[0]["boot"]["n"],
        "json_mb": r2(simd[0]["boot"]["bookBytes"] / 1e6),
        "gzip_mb": r2(simd[0]["boot"]["bookGzip"] / 1e6),
        "load_ms": round(boot(simd + plain, "loadMs")),
        "first_paint_ms": round(boot(simd + plain, "firstPaintMs")),
    },
    "wasm_kb": {
        "simd": r1((HERE / "web/vm-simd.wasm").stat().st_size / 1000),
        "plain": r1((HERE / "web/vm.wasm").stat().st_size / 1000),
        "simd_gzip": r1(len(gzip.compress((HERE / "web/vm-simd.wasm").read_bytes(), 9)) / 1000),
        "preact_vendor": r1(sum(p.stat().st_size for p in (HERE / "web/vendor").glob("*.mjs")) / 1000),
    },
    "per_query_ms": {k: {q: r2(x) for q, x in v.items()} for k, v in arms.items()},
    "selective_range_ms": {k: [r2(min(v)), r2(max(v))] for k, v in sel.items()},
    "selective_median_ms": {k: r2(med(v)) for k, v in sel.items()},
    "speedup_selective": {
        "js_includes_over_simd_scan": ratio("js_includes", "simd_scan"),
        "js_scan_over_simd_scan": ratio("js_scan", "simd_scan"),
        "js_includes_over_js_scan": ratio("js_includes", "js_scan"),
        "plain_scan_over_js_scan": ratio("plain_scan", "js_scan"),
        "js_includes_over_simd_finder": ratio("js_includes", "simd_finder"),
        "plain_contains_over_js_includes": ratio("plain_contains", "js_includes"),
        "simd_contains_over_js_includes": ratio("simd_contains", "js_includes"),
        "selective_queries": SELECTIVE,
        "selective_max_match_share": round(max(
            next(r["matched"] for r in simd[0]["queries"]["rows"] if r["q"] == q) for q in SELECTIVE) / simd[0]["boot"]["n"], 3),
    },
    "empty_query_ms": {"simd_scan": r2(arms["simd_scan"][""]), "js_includes": r2(arms["js_includes"][""])},
    "snapshot": {
        "max_ms": r2(max(r["snapshotMs"] for run in simd + plain for r in run["queries"]["rows"])),
        "kb": r1(max(r["snapBytes"] for r in q0["rows"]) / 1000),
        "rows": 26,   # window = ceil(860 px / 56 px per row) + 10, the bench's viewport; checked in the page
    },
    "typing_ms": {
        "simd_median_total": r1(med([r["typing"]["medianTotalMs"] for r in simd])),
        "plain_median_total": r1(med([r["typing"]["medianTotalMs"] for r in plain])),
        "median_render": r1(med([r["typing"]["medianRenderMs"] for r in simd + plain])),
        "simd_median_query": r1(med([r["typing"]["medianQueryMs"] for r in simd])),
        "keys": simd[0]["typing"]["keys"],
    },
    "scroll_ms": {"median_total": r1(med([r["scroll"]["medianTotalMs"] for r in simd + plain]))},
    "command_round_trip_ms": r1(med([r["commands"]["medianRoundTripMs"] for r in simd + plain])),
    "delta_ms": {"median_total": r1(med([r["deltas"]["medianTotalMs"] for r in simd + plain])),
                 "median_query": r1(med([r["deltas"]["medianQueryMs"] for r in simd + plain]))},
    "race": simd[0]["race"],
    "memory_mb": {
        "rust_live": r1(q0["rustHeap"]["live"] / 1e6),
        "rust_peak": r1(q0["rustHeap"]["peak"] / 1e6),
        "wasm_memory": r1(q0["wasmMemoryBytes"] / 1e6),
        "rust_rows": r1(q0["rustParts"]["rows"] / 1e6),
        "rust_hay": r1(q0["rustParts"]["hay"] / 1e6),
        "rust_hay_all": r1(q0["rustParts"]["hay_all"] / 1e6),
        "rust_perms": r1(q0["rustParts"]["perms"] / 1e6),
        "rust_comparable": r1((q0["rustParts"]["rows"] + q0["rustParts"]["hay"] + q0["rustParts"]["perms"] / 3) / 1e6),
        "js_rows_hay_perm": r1(q0["jsHeapBytes"] / 1e6),
        "js_with_buffer": r1(q0["jsHeapWithBufferBytes"] / 1e6),
        "account_struct_bytes": q0["rustParts"]["account_struct"],
    },
    "errors": sorted({e for r in simd + plain for e in r["errors"]}),
}
summary["memory_mb"]["rust_over_js"] = r1(summary["memory_mb"]["rust_comparable"] / summary["memory_mb"]["js_rows_hay_perm"])
(R / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
print(json.dumps(summary, indent=1))
