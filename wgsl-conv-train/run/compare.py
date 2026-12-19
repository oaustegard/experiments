"""Compare a gradcheck result of web/gradcheck.js with the float64 PyTorch reference (fixtures/gradcheck).

    node run/headless.mjs gradcheck:network results/gradcheck_swiftshader.json
    python3 -I run/compare.py results/gradcheck_swiftshader.json

The result file's "kind" picks the check: network (loss, per-tensor gradient, forward output, one Adam step),
layers (per-block output, input gradient, parameter gradients) or forward. Each number is printed next to
torch float32's error against the same float64 reference. Exit 1 past the tolerances:
  loss rel <= 1e-6, every gradient tensor rel L2 <= 1e-4 (layers: also the input gradient), forward rel L2 <= 1e-5,
  Adam update rel L2 <= 1e-3 (sign flips are listed; tiny-gradient elements may flip).
"""
import base64
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
FIX = HERE / "fixtures" / "gradcheck"
TOL_LOSS, TOL_GRAD, TOL_FWD, TOL_ADAM = 1e-6, 1e-4, 1e-5, 1e-3


def dec(s, dt=np.float32):
    return np.frombuffer(base64.b64decode(s), dtype=dt)


def ld(name, dt):
    return np.fromfile(FIX / name, dtype=dt)


def rel(x, ref):
    x = np.asarray(x, np.float64)
    ref = np.asarray(ref, np.float64)
    den = np.linalg.norm(ref)
    return float(np.linalg.norm(x - ref) / den) if den else float(np.linalg.norm(x))


fails = []
worst = []   # (rel, label)


def check(label, r, tol, r32=None):
    ok = r <= tol
    extra = f"   torch f32 {r32:.2e}" if r32 is not None else ""
    print(f"  {'ok  ' if ok else 'FAIL'} {label:<28} {r:.2e}{extra}")
    if not ok:
        fails.append(f"{label} {r:.2e} > {tol:.0e}")
    worst.append((r, label, tol))


def network(res, meta):
    for key, r in res["nets"].items():
        m = meta["networks"][key]
        print(f"{key}  (batch {m['batch']}, {m['lo']} -> {m['hi']}, {m['numel']} params, step {r['stepMs']:.0f} ms)")
        y = dec(r["y"])
        check(f"{key} forward output", rel(y, ld(m["files"]["y"]["f64"], np.float64)), TOL_FWD, rel(ld(m["files"]["y"]["f32"], np.float32), ld(m["files"]["y"]["f64"], np.float64)))
        lref = m["loss_f64"]
        check(f"{key} loss", abs(r["loss"] - lref) / abs(lref), TOL_LOSS, abs(m["loss_torch_f32"] - lref) / abs(lref))
        g, g64 = dec(r["grad"]), ld(m["files"]["grad"]["f64"], np.float64)
        g32 = ld(m["files"]["grad_torch_f32"]["f32"], np.float32)
        print(f"  gradient tensors (rel L2 vs f64; torch f32 beside):")
        wt = None
        for t in m["tensors"]:
            a, b = t["offset"], t["offset"] + t["size"]
            e = rel(g[a:b], g64[a:b])
            e32 = rel(g32[a:b], g64[a:b])
            worst.append((e, f"{key} {t['name']}", TOL_GRAD))
            if e > TOL_GRAD:
                fails.append(f"{key} {t['name']} grad {e:.2e} > {TOL_GRAD:.0e}")
            if wt is None or e > wt[0]:
                wt = (e, t["name"], e32)
        es = [rel(g[t["offset"]:t["offset"] + t["size"]], g64[t["offset"]:t["offset"] + t["size"]]) for t in m["tensors"]]
        e32s = [rel(g32[t["offset"]:t["offset"] + t["size"]], g64[t["offset"]:t["offset"] + t["size"]]) for t in m["tensors"]]
        print(f"  {'ok  ' if max(es) <= TOL_GRAD else 'FAIL'} {len(es)} tensors: worst {max(es):.2e} ({wt[1]}), median {np.median(es):.2e}; "
              f"torch f32 worst {max(e32s):.2e}, median {np.median(e32s):.2e}; whole vector {rel(g, g64):.2e} (torch f32 {rel(g32, g64):.2e})")
        print(f"  grad norm {r['gradNorm']:.8g} vs f64 {m['grad_norm_f64']:.8g}")
        p0 = ld(m["files"]["params"]["f32"], np.float32).astype(np.float64)
        p1 = dec(r["params1"]).astype(np.float64)
        p1ref = ld(m["files"]["params_after_adam"]["f64"], np.float64)
        du, dr = p1 - p0, p1ref - p0
        flips = int(np.sum(np.sign(du) != np.sign(dr)))
        mx = np.abs(g64).max()
        big = int(np.sum((np.sign(du) != np.sign(dr)) & (np.abs(g64) >= 1e-6 * mx)))
        check(f"{key} Adam update", rel(du, dr), TOL_ADAM)
        print(f"       sign flips {flips} of {du.size} ({big} with |g| >= 1e-6 max|g|)")


def layers(res, meta):
    for name, r in res["layers"].items():
        m = meta["layers"][name]
        f = m["files"]
        print(name)
        check(f"{name} output", rel(dec(r["y"]), ld(f["y"]["f64"], np.float64)), TOL_FWD, rel(ld(f["y"]["f32"], np.float32), ld(f["y"]["f64"], np.float64)))
        check(f"{name} input grad", rel(dec(r["dx0"]), ld(f["dx0"]["f64"], np.float64)), TOL_GRAD, rel(ld(f["dx0"]["f32"], np.float32), ld(f["dx0"]["f64"], np.float64)))
        g, g64, g32 = dec(r["dparams"]), ld(f["dparams"]["f64"], np.float64), ld(f["dparams"]["f32"], np.float32)
        for t in m["tensors"]:
            a, b = t["offset"], t["offset"] + t["size"]
            check(f"{name} {t['name']}", rel(g[a:b], g64[a:b]), TOL_GRAD, rel(g32[a:b], g64[a:b]))


def forward(res, meta):
    for key, r in res["nets"].items():
        check(f"{key} forward output", r["relL2"], TOL_FWD)


def main(path):
    res = json.load(open(path))
    meta = json.load(open(FIX / "meta.json"))
    {"network": network, "layers": layers, "forward": forward}[res["kind"]](res, meta)
    worst.sort(reverse=True)
    print("worst five (rel, tolerance):")
    for e, label, tol in worst[:5]:
        print(f"  {e:.2e}  {label}  (tol {tol:.0e})")
    if fails:
        print(f"FAIL: {len(fails)} past tolerance")
        for x in fails[:20]:
            print("  " + x)
        return 1
    print(f"PASS ({res['kind']}): all within tolerance")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
