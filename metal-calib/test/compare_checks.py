"""Compare the check values of a CPU run of kernels.metal (ref.cpp) with a job.js result.

usage: compare_checks.py ref.json out.json     (out.json as gpu-bridge/run/local.js writes it,
or a result.json fetched from the bridge, or metal_bench's metal.json)
"""
import json
import sys


def load_tests(path):
    d = json.load(open(path))
    if "t" in d:                      # local.js wrapper
        if d["t"] != "done":
            sys.exit(f"job did not finish: {d['t']} {d.get('s')}")
        d = d["result"]
    d = d.get("result", d)
    return d.get("tests", d)


def close(a, b, kernel):
    if a is None or b is None:
        return False
    if kernel == "alu_u32":
        return a == b
    return abs(a - b) <= 1e-4 * max(1.0, abs(a), abs(b))


def main():
    ref, got = load_tests(sys.argv[1]), load_tests(sys.argv[2])
    bad = seen = skipped = 0
    for name in ("dispatch", "timers", "bandwidth", "alu", "threadgroup", "matvec"):
        t = got.get(name)
        if t is None and name == "timers":
            continue                  # the Metal result has no timers section
        if t is None or (isinstance(t, dict) and ("error" in t or "gpu_errors" in t)):
            print(f"FAIL section {name}: {t}")
            bad += 1
    d = got.get("dispatch") or {}
    if d.get("count") != d.get("count_expected"):
        print(f"FAIL dispatch count {d.get('count')} != {d.get('count_expected')}")
        bad += 1
    groups = [("bandwidth", got.get("bandwidth"), ("kernel", "mb_per_buffer")),
              ("alu", got.get("alu"), ("kernel",)),
              ("matvec", (got.get("matvec") or {}).get("runs"), ("type", "width"))]
    for name, rows, keys in groups:
        want = {tuple(r[k] for k in keys): r["check"] for r in ref[name]}
        for r in rows or []:
            key = tuple(r.get(k) for k in keys)
            if "skipped" in r or "skipped_mb" in r:
                skipped += 1
                continue
            seen += 1
            kernel = r.get("kernel", "")
            if key not in want or "check" not in r or not all(close(a, b, kernel) for a, b in zip(want[key], r["check"])):
                print(f"FAIL {name} {key}: ref {want.get(key)} got {r.get('check', r.get('error'))}")
                bad += 1
    print(f"{seen} kernels compared, {skipped} skipped, {bad} failures")
    if seen == 0:
        bad += 1
    sys.exit(1 if bad else 0)


main()
