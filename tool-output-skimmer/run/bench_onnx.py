"""CPU latency of the skimmer ONNX models: median of N runs, batch 1, random tokens, nothing else running.

    python3 run/bench_onnx.py out/onnx_final/model_int8.onnx out/onnx_final/model_fp32.onnx --out results/latency.json
"""
import argparse, json, platform, statistics as st, sys, time
import numpy as np, onnxruntime as ort

ap = argparse.ArgumentParser(); ap.add_argument("models", nargs="+"); ap.add_argument("--n", type=int, default=15)
ap.add_argument("--out", required=True); a = ap.parse_args()
res = {"cpu": platform.processor() or platform.machine(), "ort": ort.__version__, "median_ms": {}}
for p in a.models:
    for th in (4, 1):
        so = ort.SessionOptions(); so.intra_op_num_threads = th
        s = ort.InferenceSession(p, so)
        for L in (256, 512, 1024, 2048):
            x = np.random.randint(100, 5000, (1, L)).astype(np.int64); m = np.ones_like(x)
            s.run(None, {"ids": x, "mask": m})
            t = []
            for _ in range(a.n):
                t0 = time.perf_counter(); s.run(None, {"ids": x, "mask": m}); t.append((time.perf_counter() - t0) * 1000)
            res["median_ms"][f"{p.split('/')[-1]}|{th}t|{L}tok"] = round(st.median(t), 1)
            print(p.split("/")[-1], f"{th} thread", L, "tokens", round(st.median(t), 1), "ms", flush=True)
open(a.out, "w").write(json.dumps(res, indent=1))
