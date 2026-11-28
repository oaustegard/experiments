"""Indra OCR's detector, Latin recogniser and reading-order model as Core ML models on the Neural Engine.

The pipeline around them is the indra-ocr package's own (OrtOCR): this module swaps three of its ONNX Runtime
sessions for objects with the same `.run(names, feed)` call, so cropping, the word model, markdown and
everything else is unchanged and the Core ML output can be compared with ONNX Runtime's page by page.

Fixed shapes. Core ML on the Neural Engine wants fixed shapes, so each model is converted per shape:
  * det.onnx   one model per exact (H, W) page size. Padding a page to a bigger canvas changes the output well
               inside the page (zero padding is not what the net's own borders do), so no padding is used.
  * rec.onnx   (batch, width) buckets. The graph masks by line width, so padded rows and columns are inert.
  * order.onnx N-line buckets with a mask, likewise.
A shape outside the buckets (a line wider than the widest, a page with more lines than the largest) runs on the
original ONNX Runtime session and is counted. Models are converted when first needed and cached under work/cml/.
"""
from __future__ import annotations

import collections
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import coreml_ops  # noqa: E402,F401  (registers torch ops coremltools lacks)
import onnx_prep  # noqa: E402

MODELS = HERE / "work" / "models"
import os
FP32 = os.environ.get("INDRA_CML_PRECISION") == "fp32"  # full-precision models, for checking the conversion itself
CACHE = HERE / "work" / ("cml-fp32" if FP32 else "cml")
REC_B = (16, 64)
REC_W = (128, 256, 384, 512, 640, 768, 1024, 1536, 2048, 3072, 4096)
ORDER_N = (32, 64, 128, 256, 512, 1024)


def _flat(o):
    if isinstance(o, (tuple, list)):
        return [t for e in o for t in _flat(e)]
    return [o]


def _zero_feed(ml) -> dict:
    """An all-zero input for a Core ML model, from its own description (shapes and element types)."""
    feed = {}
    for i in ml.get_spec().description.input:
        t = i.type.multiArrayType
        dt = {65600: np.float64, 65568: np.float32, 65552: np.float16, 131104: np.int32}.get(t.dataType, np.float32)
        feed[i.name] = np.zeros([int(s) for s in t.shape], dt)
    return feed


class Stats:
    """Counts and times, so a page's time can leave out the conversion and compile of a shape seen first."""

    def __init__(self):
        self.build_s = 0.0
        self.builds = 0
        self.calls = {"det": 0, "rec": 0, "order": 0}
        self.fallbacks = {"det": 0, "rec": 0, "order": 0}


class _Base:
    def __init__(self, ort_session, units, stats: Stats, kind: str):
        import coremltools as ct

        self.ort = ort_session
        self.units = getattr(ct.ComputeUnit, units)
        self.stats = stats
        self.kind = kind
        self.loaded: dict = {}
        CACHE.mkdir(parents=True, exist_ok=True)
        # coremltools hands Core ML a pointer into each numpy input and Core ML frees its reference to the array
        # on its own execution queue, without the GIL (macOS crash reports: _PyObject_Free under
        # MLE5ExecutionStream.resetQueue). Keeping our own reference to the last inputs means that release is
        # never the last one.
        self._keep = collections.deque(maxlen=512)

    def predict(self, ml, feed: dict) -> dict:
        feed = {k: np.ascontiguousarray(v) for k, v in feed.items()}
        self._keep.extend(feed.values())
        return ml.predict(feed)

    def _model(self, key: str, build):
        """The Core ML model for a shape: from memory, from work/cml/, or converted now."""
        import coremltools as ct

        if key in self.loaded:
            return self.loaded[key]
        path = CACHE / f"{self.kind}-{key}.mlpackage"
        t = time.perf_counter()
        if not path.exists():
            print(f"[build] {self.kind} {key}", file=sys.stderr, flush=True)
            for attempt in range(3):  # a native crash in the converter is not repeatable: try again
                r = subprocess.run([sys.executable, str(HERE / "builders.py"), self.kind, key], capture_output=True, text=True)
                if r.returncode == 0 and path.exists():
                    break
            else:
                raise RuntimeError(f"building {self.kind} {key} failed (exit {r.returncode}): {r.stderr[-600:]}")
        ml = ct.models.MLModel(str(path), compute_units=self.units)
        self.predict(ml, _zero_feed(ml))  # the first prediction compiles for the device: count it as load, not as page time
        self.stats.build_s += time.perf_counter() - t
        self.stats.builds += 1
        self.loaded[key] = ml
        return ml

    def __getattr__(self, name):  # anything the pipeline reads off a session (inputs, outputs) comes from ONNX Runtime's
        return getattr(self.ort, name)


# ------------------------------------------------------------------ detector
class CoreMLDet(_Base):
    def __init__(self, ort_session, units="CPU_AND_NE", stats=None):
        super().__init__(ort_session, units, stats or Stats(), "det")
        self._torch = None

    def run(self, names, feed):
        x = feed["x"]
        h, w = x.shape[2:]
        self.stats.calls["det"] += 1
        ml = self._model(f"{h}x{w}", None)
        out = self.predict(ml, {"x": x.astype(np.float32)})
        return [np.asarray(list(out.values())[0], dtype=np.float32)]


# ------------------------------------------------------------------ recogniser
class CoreMLRec(_Base):
    NAMES = ["ids", "conf", "lengths", "blank", "topv", "topi"]

    def __init__(self, ort_session, units="CPU_AND_NE", stats=None):
        super().__init__(ort_session, units, stats or Stats(), "rec")
        self.prep = None

    def run(self, names, feed):
        x, widths = feed["x"], feed["widths"]
        b, _, hgt, w = x.shape
        self.stats.calls["rec"] += 1
        B = next((c for c in REC_B if b <= c), None)
        W = next((c for c in REC_W if w <= c), None)
        if B is None or W is None or hgt != 96:
            self.stats.fallbacks["rec"] += 1
            return self.ort.run(names, feed)
        ml = self._model(f"{B}x{W}", None)
        xp = np.zeros((B, 1, 96, W), np.float32)
        xp[:b, :, :, :w] = x
        wp = np.full((B,), 8, np.int32)
        wp[:b] = widths
        res = self.predict(ml, {"x": xp, "widths": wp})
        outs = [res[o.name] for o in ml.get_spec().description.output]
        T = w // 4
        picked = []
        for n in names:
            a = outs[self.NAMES.index(n)]
            a = a[:b]
            if a.ndim >= 2:
                a = a[:, :T]
            picked.append(a.astype(np.int64) if n in ("ids", "lengths", "topi") else a.astype(np.float32))
        return picked


# ------------------------------------------------------------------ reading order
class CoreMLOrder(_Base):
    def __init__(self, ort_session, units="CPU_AND_NE", stats=None):
        super().__init__(ort_session, units, stats or Stats(), "order")
        self.prep = None

    def run(self, names, feed):
        feats, mask = feed["feats"], feed["mask"]
        n = feats.shape[1]
        self.stats.calls["order"] += 1
        N = next((c for c in ORDER_N if n <= c), None)
        if N is None:
            self.stats.fallbacks["order"] += 1
            return self.ort.run(names, feed)
        ml = self._model(str(N), None)
        fp = np.zeros((1, N, 16), np.float32)
        fp[:, :n] = feats
        mp = np.zeros((1, N), np.int32)
        mp[:, :n] = mask.astype(np.int32)
        res = self.predict(ml, {"feats": fp, "mask": mp})
        outs = [np.asarray(res[o.name], np.float32) for o in ml.get_spec().description.output]
        # a [1,N,N], cls [1,N,10], same [1,N,N], tab [1,3,N,N]: told apart by shape
        a = next(o for o in outs if o.ndim == 3 and o.shape[2] == N)
        cls = next(o for o in outs if o.ndim == 3 and o.shape[2] == 10)
        tab = next((o for o in outs if o.ndim == 4), None)
        same = [o for o in outs if o.ndim == 3 and o.shape[2] == N][-1]
        res_list = [a[:, :n, :n], cls[:, :n], same[:, :n, :n]]
        if tab is not None:
            res_list.append(tab[:, :, :n, :n])
        return res_list


# ------------------------------------------------------------------ assembly
def make_ocr(models_dir=MODELS, coreml=True, units="CPU_AND_NE", threads=1, stats=None, parts=("det", "rec", "order"),
             rec_units=None, order_units=None):
    """An OrtOCR (math off, headers and footers kept: how the benchmark's adapter reads a page), with the
    detector, Latin recogniser and reading-order sessions on Core ML when `coreml`."""
    from indra_ocr.pipeline import OrtOCR

    ocr = OrtOCR(str(models_dir), threads=threads, furniture=True, math=False)
    stats = stats or Stats()
    ocr.stats = stats
    if coreml:
        old_rec = ocr.rec
        if "det" in parts:
            ocr.det = CoreMLDet(ocr.det, units, stats)
        if "rec" in parts:
            ocr.rec = CoreMLRec(old_rec, rec_units or units, stats)
        if "order" in parts and ocr.order is not None:
            ocr.order = CoreMLOrder(ocr.order, order_units or units, stats)
        lms = getattr(ocr, "lms", None)
        if "rec" in parts and lms and id(old_rec) in lms:  # the word model is keyed by the session object
            lms[id(ocr.rec)] = lms.pop(id(old_rec))
    return ocr
