"""Divide the WebGPU result by the Metal one, test by test.

    python3 metal-calib/compare.py [metal.json] [webgpu.json]     (defaults: results/ beside this file)

Prints a Markdown table of median times and the ratio WebGPU / Metal for each row both results
have, and writes results/ratio.json (ratio-safe.json for metal-safe.json). A ratio above 1 is what the browser's WebGPU layer costs on
top of native Metal. GPU time is compared where both sides have it, wall time otherwise.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load(path):
    d = json.load(open(path))
    return d.get("outputs", d)


def med(stats):
    return (stats or {}).get("median")


def rows(tests):
    """(section, label) -> {"gpu": ms, "wall": ms} for every timed row of one result."""
    out = {}
    d = tests.get("dispatch") or {}
    for mode in ("bound_once", "rebind"):
        us = (d.get(mode) or {}).get("us_per_dispatch") or {}
        out[("dispatch", mode + " (us per dispatch)")] = {"gpu": us.get("gpu"), "wall": us.get("wall")}
    rt = d.get("roundtrip") or {}
    out[("dispatch", "round trip (ms)")] = {"gpu": med(rt.get("gpu_ms")), "wall": med(rt.get("wall_ms"))}
    for r in tests.get("bandwidth") or []:
        if "kernel" in r and "gpu_ms" in r:
            out[("bandwidth", f"{r['kernel']} {r['mb_per_buffer']} MB")] = {"gpu": med(r["gpu_ms"]), "wall": med(r["wall_ms"])}
    for r in tests.get("alu") or []:
        if "gpu_ms" in r:
            out[("alu", r["kernel"])] = {"gpu": med(r["gpu_ms"]), "wall": med(r["wall_ms"])}
    for r in (tests.get("threadgroup") or {}).get("rows") or []:
        for k in ("alu_f32", "copy_f32"):
            out[("threadgroup", f"{k} at {r['threads_per_group']}")] = {"gpu": med(r[k]["gpu_ms"]), "wall": med(r[k]["wall_ms"])}
    for r in (tests.get("matvec") or {}).get("runs") or []:
        if "gpu_ms" in r:
            out[("matvec", f"{r['type']} x{r['width']}")] = {"gpu": med(r["gpu_ms"]), "wall": med(r["wall_ms"])}
    return out


def main():
    metal_path = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "results" / "metal.json"
    web_path = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "results" / "webgpu.json"
    metal, web = load(metal_path), load(web_path)
    m, w = rows(metal["tests"]), rows(web["tests"])
    table = []
    print(f"Metal: {metal.get('device', {}).get('name')}, math {metal.get('math_mode')} | WebGPU: {web.get('device', {}).get('machine') or web.get('device', {}).get('adapter', {}).get('architecture')}\n")
    print("| test | row | clock | Metal | WebGPU | WebGPU / Metal |\n|---|---|---|---|---|---|")
    for key in m:
        if key not in w:
            continue
        clock = "gpu" if m[key]["gpu"] and w[key]["gpu"] else "wall"
        a, b = m[key][clock], w[key][clock]
        ratio = b / a if a and b is not None else None
        table.append({"test": key[0], "row": key[1], "clock": clock, "metal": a, "webgpu": b, "ratio": ratio})
        f = lambda x: "n/a" if x is None else f"{x:.4g}"
        print(f"| {key[0]} | {key[1]} | {clock} | {f(a)} | {f(b)} | {f(ratio)} |")
    missing = sorted(set(m) ^ set(w))
    if missing:
        print(f"\nIn only one result: {missing}")
    stem = metal_path.stem
    out = HERE / "results" / ("ratio" + (stem[len("metal"):] if stem.startswith("metal") else "-" + stem) + ".json")
    json.dump({"metal": str(metal_path.name), "webgpu": str(web_path.name), "rows": table}, open(out, "w"), indent=1)
    print(f"\nwrote {out}")


main()
