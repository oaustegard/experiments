"""Where ONNX Runtime spends the time, by operator type, at 1 and 4 threads.

    python3 run/ort_profile.py --tag xeon4      # writes results/ort_profile_<tag>.json
"""
import argparse
import collections
import json
import os
from pathlib import Path

import numpy as np
import onnxruntime as ort
from bench import OUT, export, load_items


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    ap.add_argument("--mode", default="band")
    a = ap.parse_args()
    _, items = load_items()
    f = export(a.mode)
    res = {}
    for t in (1, 4):
        so = ort.SessionOptions()
        so.intra_op_num_threads, so.inter_op_num_threads, so.enable_profiling = t, 1, True
        so.profile_file_prefix = f"/tmp/ortprof_{t}"
        s = ort.InferenceSession(str(f), so, providers=["CPUExecutionProvider"])
        for it in items[:25] + items:
            s.run(None, {"ids": np.asarray(it["ids"], dtype=np.int64), "pos": np.asarray(it["pos"], dtype=np.int64)})
        pf = s.end_profiling()
        ev = json.loads(Path(pf).read_text())
        os.remove(pf)
        runs = [e for e in ev if e.get("name") == "model_run"][25:]
        start = runs[0]["ts"]
        by = collections.Counter()
        for e in ev:
            if e.get("cat") == "Node" and e["name"].endswith("_kernel_time") and e["ts"] >= start:
                by[e["args"]["op_name"]] += e["dur"]
        total = sum(r["dur"] for r in runs)
        rows = {k: round(100 * v / total, 1) for k, v in by.most_common(12)}
        rows["(outside kernels)"] = round(100 * (total - sum(by.values())) / total, 1)
        res[f"threads_{t}"] = {"ms_mean": round(total / len(runs) / 1e3, 2), "percent_by_op": rows}
        print(t, json.dumps(res[f"threads_{t}"]), flush=True)
    (OUT / f"ort_profile_{a.tag}.json").write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main()
