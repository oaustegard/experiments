"""Convert one Indra model at one shape to Core ML and save it under work/cml/.

  python3 builders.py det 1024x800      # one exact page size
  python3 builders.py rec 16x512        # batch x line width
  python3 builders.py order 128         # number of lines

Run as its own process by indra_coreml.py: converting inside a process that also holds an ONNX Runtime session
segfaulted in torch's convolution, and a separate process cannot take the benchmark down with it.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import torch

torch.set_num_threads(1)
# torch 2.7 on Apple Silicon segfaulted inside NNPACK's convolution kernels while tracing these nets (macOS crash
# reports: nnp_fft16x16..., nnp_c4gemm...), at shapes that passed on other runs. Tracing does not need NNPACK.
try:
    torch.backends.nnpack.set_flags(False)
except Exception:  # noqa: BLE001
    pass
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import coreml_ops  # noqa: E402,F401
import onnx_prep  # noqa: E402

MODELS = HERE / "work" / "models"
import os
FP32 = os.environ.get("INDRA_CML_PRECISION") == "fp32"
CACHE = HERE / "work" / ("cml-fp32" if FP32 else "cml")


def _flat(o):
    return [t for e in o for t in _flat(e)] if isinstance(o, (tuple, list)) else [o]


class Flat(torch.nn.Module):
    def __init__(self, inner, bool_mask=False):
        super().__init__()
        self.inner, self.bool_mask = inner, bool_mask

    def forward(self, a, b):
        return tuple(_flat(self.inner(a, b != 0 if self.bool_mask else b)))


def build(kind: str, key: str):
    import coremltools as ct
    from onnx2torch import convert

    fp16 = dict(convert_to="mlprogram", compute_precision=ct.precision.FLOAT32 if FP32 else ct.precision.FLOAT16,
                minimum_deployment_target=ct.target.macOS14)
    if kind == "det":
        h, w = (int(v) for v in key.split("x"))
        prep = HERE / "work" / "det-prep.onnx"
        if not prep.exists():
            onnx_prep.prep_det(str(MODELS / "det.onnx"), str(prep))
        m = convert(str(prep)).eval()
        x = torch.zeros(1, 1, h, w)
        return ct.convert(torch.jit.trace(m, x), inputs=[ct.TensorType(name="x", shape=x.shape)], **fp16)
    if kind == "rec":
        b, w = (int(v) for v in key.split("x"))
        prep = HERE / "work" / "rec-prep.onnx"
        if not prep.exists():
            onnx_prep.prep_generic(str(MODELS / "rec.onnx"), str(prep))
        fold = HERE / "work" / f"rec-fold-{key}.onnx"
        onnx_prep.fold(str(prep), str(fold), {"x": [b, 1, 96, w], "widths": [b]})
        m = convert(str(fold)).eval()
        x0, w0 = torch.zeros(b, 1, 96, w), torch.full((b,), 64, dtype=torch.int64)
        ml = ct.convert(torch.jit.trace(Flat(m).eval(), (x0, w0)),
                        inputs=[ct.TensorType(name="x", shape=x0.shape),
                                ct.TensorType(name="widths", shape=(b,), dtype=np.int32)], **fp16)
        fold.unlink(missing_ok=True)
        return ml
    if kind == "order":
        n = int(key)
        prep = HERE / "work" / "order-prep.onnx"
        if not prep.exists():
            onnx_prep.prep_generic(str(MODELS / "order.onnx"), str(prep))
        fold = HERE / "work" / f"order-fold-{n}.onnx"
        onnx_prep.fold(str(prep), str(fold), {"feats": [1, n, 16], "mask": [1, n]})
        m = convert(str(fold)).eval()
        f0, k0 = torch.zeros(1, n, 16), torch.ones(1, n, dtype=torch.int32)
        ml = ct.convert(torch.jit.trace(Flat(m, bool_mask=True).eval(), (f0, k0)),
                        inputs=[ct.TensorType(name="feats", shape=f0.shape),
                                ct.TensorType(name="mask", shape=k0.shape, dtype=np.int32)], **fp16)
        fold.unlink(missing_ok=True)
        return ml
    raise SystemExit(f"unknown kind {kind}")


if __name__ == "__main__":
    kind, key = sys.argv[1], sys.argv[2]
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / f"{kind}-{key}.mlpackage"
    if not out.exists():
        tmp = CACHE / f".{kind}-{key}.tmp.mlpackage"
        build(kind, key).save(str(tmp))
        tmp.rename(out)
