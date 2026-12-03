"""PP-OCRv6 tiny / small (detector + recognizer) on an RGB image, through ppocr-pack's Python port of PaddleOCR's
geometry and onnxruntime on the upstream fp32 ONNX files. The small-OCR arm of the layout study (run/layout_study.py).

    from ppocr import PPOCR; o = PPOCR("small"); lines = o.read(rgb)   # [(quad, text, score)] in reading order

Detector input: the image scaled so its short side is at least 64 px and its long side at most 4,000 (PaddleX's
text_detection defaults for DetResizeForTest), padded to multiples of 32, ImageNet mean/std, BGR. Post-processing
thresholds come from each detector's inference.yml. The recognizer reads each line crop at height 48 and decodes
CTC greedily over the inference.yml character dictionary.
"""
import math
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import yaml

HERE = Path(__file__).resolve().parent
PP = HERE.parent.parent / "ppocr-pack"
sys.path.insert(0, str(PP / "run"))
import ref_det as RD  # noqa: E402
import ref_pipeline as RP  # noqa: E402


def _sess(path, threads):
    so = ort.SessionOptions()
    so.intra_op_num_threads = threads
    return ort.InferenceSession(str(path), so, providers=["CPUExecutionProvider"])


class PPOCR:
    def __init__(self, size, threads=4):
        m = PP / "models"
        self.det = _sess(m / f"{size}_det/inference.onnx", threads)
        self.rec = _sess(m / f"{size}_rec/inference.onnx", threads)
        dcfg = yaml.safe_load(open(m / f"{size}_det/inference.yml"))
        post = dcfg["PostProcess"]
        self.post = {"thresh": post["thresh"], "box_thresh": post["box_thresh"], "max_candidates": post["max_candidates"],
                     "unclip_ratio": post["unclip_ratio"], "min_size": 3}
        norm = next(op["NormalizeImage"] for op in dcfg["PreProcess"]["transform_ops"] if "NormalizeImage" in op)
        self.mean, self.std = norm["mean"], norm["std"]
        rcfg = yaml.safe_load(open(m / f"{size}_rec/inference.yml"))
        self.chars = ["<blank>"] + list(rcfg["PostProcess"]["character_dict"]) + [" "]

    def read(self, rgb):
        h, w = rgb.shape[:2]
        s = max(1.0, 64 / min(h, w))
        s = min(s, 4000 / max(h, w))
        x, _, h1, w1 = RD.preprocess(rgb, max(h, w) * s, self.mean, self.std)
        prob = self.det.run(None, {"x": x[None]})[0][0, 0]
        res, crops = RP.process(prob, h1, w1, w, h, self.post, rgb)
        out = []
        for quad, sc, c in zip(res["boxes"], res["scores"], crops):
            xi, _ = RP.resize_norm_img(np.ascontiguousarray(c[:, :, ::-1]))
            p = self.rec.run(None, {"x": xi[None]})[0][0]
            ids, prev, txt = p.argmax(-1), -1, []
            for i in ids:
                if i != prev and i != 0 and i < len(self.chars):
                    txt.append(self.chars[i])
                prev = i
            out.append((quad, "".join(txt), float(sc)))
        return out
