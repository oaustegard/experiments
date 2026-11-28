#!/usr/bin/env python3
"""Does padding a page to a bigger canvas change the detector's output inside the page? (It does.)
Runs the PyTorch form of det.onnx (onnx2torch, exact to ONNX Runtime) on one real page unpadded and padded with zeros to
1024x1024, and compares both with ONNX Runtime on the unpadded page. work/venv/bin/python diag_det_padding.py"""
import json, sys
from pathlib import Path
import cv2, numpy as np, onnxruntime as ort, torch
from onnx2torch import convert
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from indra_ocr.det_post import page_to_input  # noqa: E402
import onnx_prep  # noqa: E402

torch.set_num_threads(1)
try:
    torch.backends.nnpack.set_flags(False)
except Exception:  # noqa: BLE001
    pass
prep = HERE / "work/det-prep.onnx"
if not prep.exists():
    onnx_prep.prep_det(str(HERE / "work/models/det.onnx"), str(prep))
m = convert(str(prep)).eval()
pid = "synth_copies-sv6eebf1e3-p1"
gray = cv2.imread(str(HERE / "work/gray" / f"{pid}.png"), cv2.IMREAD_GRAYSCALE)
inp, _ = page_to_input(gray, 1024)
ref = ort.InferenceSession(str(HERE / "work/models/det.onnx"), providers=["CPUExecutionProvider"]).run(None, {"x": inp[None, None]})[0]
pad = np.zeros((1024, 1024), np.float32)
pad[:inp.shape[0], :inp.shape[1]] = inp
with torch.no_grad():
    t_un = m(torch.from_numpy(inp[None, None])).numpy()
    t_pad = m(torch.from_numpy(pad[None, None])).numpy()
h, w = ref.shape[2:]
res = {"page": pid, "page_input_hw": list(inp.shape), "canvas": [1024, 1024],
       "unpadded_vs_onnxruntime_max_abs": float(np.abs(t_un - ref).max()),
       "padded_vs_onnxruntime_max_abs": float(np.abs(t_pad[:, :, :h, :w] - ref).max()),
       "padded_vs_onnxruntime_max_abs_8px_from_edge": float(np.abs(t_pad[:, :, :h - 8, :w - 8] - ref[:, :, :h - 8, :w - 8]).max()),
       "output_range": [float(ref.min()), float(ref.max())]}
(HERE / "results/det_padding.json").write_text(json.dumps(res, indent=1))
print(json.dumps(res, indent=1))
