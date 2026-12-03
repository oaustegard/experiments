"""Fixture for test/check_layout.mjs: per page, RGB bytes, the processor's pixel values, the ONNX outputs on those
pixel values (onnxruntime CPU), and transformers' post-processed regions from its own model.

    python3 test/make_layout_fixture.py out/layout_fx IMAGE [IMAGE ...]
"""
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "run"))
import layout  # noqa: E402

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
proc, model = layout.load()
so = ort.SessionOptions()
so.log_severity_level = 3
sess = ort.InferenceSession(str(ROOT / "out/layout_ort/layout4_webgpu.onnx"), so, providers=["CPUExecutionProvider"])
index = []
for i, path in enumerate(sys.argv[2:]):
    im = Image.open(path).convert("RGB")
    W, H = im.size
    name = f"p{i}"
    np.asarray(im, np.uint8).tofile(out / f"{name}.rgb")
    pv = proc(images=im, return_tensors="pt")["pixel_values"]
    pv.numpy().astype("<f4").tofile(out / f"{name}.pix.f32")
    o = sess.run(None, {"image": pv.numpy(), "im_shape": np.array([[800, 800]], np.float32),
                        "scale_factor": np.array([[800 / H, 800 / W]], np.float32)})
    o[0].astype("<f4").tofile(out / f"{name}.det.f32")
    o[2].astype("<i4").tofile(out / f"{name}.query.i32")
    o[3].astype("<f4").tofile(out / f"{name}.rel.f32")
    o[4].astype("<f4").tofile(out / f"{name}.succ.f32")
    tf = layout.detect(proc, model, im)["regions"]
    index.append({"name": name, "path": path, "width": W, "height": H, "Q": int(o[3].shape[1]), "regions": tf})
    print(name, path, len(tf))
(out / "index.json").write_text(json.dumps(index))
