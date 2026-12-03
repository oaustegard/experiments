"""Patch PaddlePaddle/PP-DocLayoutV4_onnx so onnxruntime-web's WebGPU backend accepts it.

    python3 run/layout_onnx_webgpu.py [--src out/hf/layout4_onnx/inference.onnx] [--out out/layout_ort/layout4_webgpu.onnx]

The WebGPU MaxPool kernel (onnxruntime-web 1.31.1) refuses ceil_mode=1. The model's only MaxPool (the HGNetV2
stem) has stride 1 and auto_pad SAME_UPPER, so its output is H x W whatever ceil_mode says: setting ceil_mode=0 is
exact. The script refuses any MaxPool where that does not hold.
"""
import argparse

import onnx
from onnx import helper

ap = argparse.ArgumentParser()
ap.add_argument("--src", default="out/hf/layout4_onnx/inference.onnx")
ap.add_argument("--out", default="out/layout_ort/layout4_webgpu.onnx")
a = ap.parse_args()
m = onnx.load(a.src)
n_fixed = 0
for n in m.graph.node:
    if n.op_type != "MaxPool":
        continue
    at = {x.name: helper.get_attribute_value(x) for x in n.attribute}
    if not at.get("ceil_mode"):
        continue
    if list(at.get("strides", [1, 1])) != [1, 1] or at.get("auto_pad") not in (b"SAME_UPPER", b"SAME_LOWER"):
        raise SystemExit(f"{n.name}: ceil_mode changes the output shape here; needs a Pad instead")
    for x in n.attribute:
        if x.name == "ceil_mode":
            x.i = 0
    n_fixed += 1
onnx.save(m, a.out)
print(f"{a.out}: {n_fixed} MaxPool node(s) set to ceil_mode=0")
