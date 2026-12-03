"""Match a test/layout_ort.html result's detections to ONNX Runtime CPU references one to one by class and box IoU,
which survives two near-tied detections swapping places (the page's own check compares by index).

    python3 run/layout_ort_match.py results/layout-ort-int8-wasm.json out/layout_ort/ref-int8.json out/layout_ort/ref.json
"""
import json
import sys
from pathlib import Path


def box(r):
    xs, ys = r[2::2], r[3::2]
    return min(xs), min(ys), max(xs), max(ys)


def iou(a, b):
    a, b = box(a), box(b)
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    inter = max(w, 0) * max(h, 0)
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / u if u > 0 else 0.0


def match(A, B):
    pairs = sorted(((iou(x, y), i, j) for i, x in enumerate(A) for j, y in enumerate(B) if x[0] == y[0]), reverse=True)
    ua, ub, m = set(), set(), []
    for s, i, j in pairs:
        if s >= 0.5 and i not in ua and j not in ub:
            ua.add(i), ub.add(j), m.append((i, j, s))
    px = max((abs(A[i][k] - B[j][k]) for i, j, _ in m for k in range(2, 10)), default=None)
    return {"n": len(A), "n_ref": len(B), "matched": len(m), "min_iou": round(min((s for *_, s in m), default=0), 4),
            "max_corner_px": None if px is None else round(px, 3)}


res = json.loads(Path(sys.argv[1]).read_text())
out = {}
for ref in sys.argv[2:]:
    B = [r for r in json.loads(Path(ref).read_text())["boxes"] if r[1] > 0.5]
    out[Path(ref).stem] = match(res["dets"], B)
res["matched_to"] = out
Path(sys.argv[1]).write_text(json.dumps(res, indent=1))
print(json.dumps(out))
