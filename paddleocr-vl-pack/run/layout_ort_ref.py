"""Reference detections of a PP-DocLayoutV4 ONNX file in ONNX Runtime (CPU) on the fixed test input, for
test/layout_ort.html (?ref=...). Takes W, H and scale_factor from out/layout_ort/ref.json.

    python3 run/layout_ort_ref.py --model out/layout_q/int8.onnx --out out/layout_ort/ref-int8.json
"""
import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

HERE = Path(__file__).resolve().parent
D = HERE.parent / "out" / "layout_ort"
ap = argparse.ArgumentParser()
ap.add_argument("--model", required=True)
ap.add_argument("--out", required=True)
a = ap.parse_args()
base = json.loads((D / "ref.json").read_text())
x = np.fromfile(D / "input.f32", dtype=np.float32).reshape(1, 3, 800, 800)
so = ort.SessionOptions()
so.log_severity_level = 3
s = ort.InferenceSession(a.model, so, providers=["CPUExecutionProvider"])
out = s.run(None, {"image": x, "im_shape": np.array([[800, 800]], np.float32),
                   "scale_factor": np.array([base["scale_factor"]], np.float32)})
ref = {**base, "boxes": out[0].reshape(-1, 10).tolist(), "order": out[2].reshape(-1).astype(int).tolist()}
Path(a.out).write_text(json.dumps(ref))
print(a.out, sum(r[1] > 0.5 for r in ref["boxes"]), "kept")
