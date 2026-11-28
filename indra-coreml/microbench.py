#!/usr/bin/env python3
"""Time one converted model per kind: Core ML on CPU_AND_NE, Core ML on CPU_ONLY, and the original ONNX Runtime session,
same input, warm. Never uses the GPU units. work/venv/bin/python microbench.py [--out results/microbench.json]"""
import argparse, json, statistics, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import indra_coreml as ic  # noqa: E402
import coremltools as ct  # noqa: E402
import onnxruntime as ort  # noqa: E402


def timeit(fn, n=30, warm=5):
    for _ in range(warm):
        fn()
    ts = []
    for _ in range(n):
        t = time.perf_counter(); fn(); ts.append((time.perf_counter() - t) * 1000)
    return round(statistics.median(ts), 2), round(min(ts), 2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=HERE / "results/microbench.json")
    a = ap.parse_args()
    rng = np.random.default_rng(0)
    res = {}
    cases = {
        "det 1024x768": ("det-1024x768", "det.onnx", {"x": rng.random((1, 1, 1024, 768), dtype=np.float32)}),
        "rec 16x512": ("rec-16x512", "rec.onnx", {"x": rng.random((16, 1, 96, 512), dtype=np.float32),
                                                 "widths": np.full(16, 512, np.int64)}),
        "order 128": ("order-128", "order.onnx", {"feats": rng.random((1, 128, 16), dtype=np.float32),
                                                 "mask": np.ones((1, 128), bool)}),
    }
    for name, (pkg, onnx_file, feed) in cases.items():
        r = {}
        cfeed = {k: (v.astype(np.int32) if v.dtype in (np.int64, bool) else v) for k, v in feed.items()}
        for units in ("CPU_AND_NE", "CPU_ONLY"):
            ml = ct.models.MLModel(str(ic.CACHE / f"{pkg}.mlpackage"), compute_units=getattr(ct.ComputeUnit, units))
            r[f"coreml_{units}_ms"] = timeit(lambda: ml.predict(cfeed))
        sess = ort.InferenceSession(str(ic.MODELS / onnx_file), providers=["CPUExecutionProvider"])
        r["onnxruntime_cpu_1thread_ms"] = timeit(lambda: sess.run(None, feed))
        res[name] = r
        print(name, r, flush=True)
    a.out.write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
