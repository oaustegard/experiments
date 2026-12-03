"""Accuracy of quantized PP-DocLayoutV4 (run/layout_quant.py) against the fp32 ONNX model and OmniDocBench.

    python3 run/layout_quant_eval.py [--pages 40] [--variants r127,r63,r31,g32r7,int8] [--out results/layout_quant.json]

Pages: run/layout_study.py's sampler (seed 1) with up to 6 pages per source (the study's sample overlaps it). Each variant runs in
ONNX Runtime (CPU) on the processor's pixel values; web/layout.js turns the outputs into regions (test/layout_regions.mjs).
Against fp32, per variant: regions matched one to one by label and IoU >= 0.5 (precision, recall, F1), the mean IoU of
matched pairs, the share of matched pairs in the same reading order, and the pages whose label sequence is identical.
Against the ground truth, as in the layout study: recall of text blocks, titles, tables and display equations at
IoU 0.5.
"""
import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from PIL import Image
from transformers import AutoImageProcessor

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from layout_study import CAT_LABELS, box_of, iou, pick_pages  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--pages", type=int, default=40)
ap.add_argument("--variants", default="r127,r63,r31,g32r7,int8")
ap.add_argument("--out", default=str(HERE.parent / "results" / "layout_quant.json"))
a = ap.parse_args()
Q = HERE.parent / "out" / "layout_q"
files = {"fp32": HERE.parent / "out" / "layout_ort" / "layout4_webgpu.onnx", **{v: Q / f"{v}.onnx" for v in a.variants.split(",")}}
proc = AutoImageProcessor.from_pretrained(HERE.parent / "out" / "hf" / "layout4")
pages = pick_pages(a.pages, 1, cap=6)
dump = Q / "dump"
dump.mkdir(parents=True, exist_ok=True)
pix = []
for p in pages:
    im = Image.open(hf_hub_download("opendatalab/OmniDocBench", "images/" + p["page_info"]["image_path"], repo_type="dataset")).convert("RGB")
    pix.append((p, im.size, proc(images=im, return_tensors="np")["pixel_values"].astype(np.float32)))
index, ms = [], {}
so = ort.SessionOptions()
so.log_severity_level = 3
so.intra_op_num_threads = 4
for v, f in files.items():
    sess = ort.InferenceSession(str(f), so, providers=["CPUExecutionProvider"])
    ts = []
    for i, (p, (W, H), x) in enumerate(pix):
        t0 = time.time()
        o = sess.run(None, {"image": x, "im_shape": np.array([[800, 800]], np.float32), "scale_factor": np.array([[800 / H, 800 / W]], np.float32)})
        ts.append(time.time() - t0)
        key = f"{v}-{i}"
        o[0].astype("<f4").tofile(dump / f"{key}.det.f32")
        o[2].astype("<i4").tofile(dump / f"{key}.query.i32")
        o[3].astype("<f4").tofile(dump / f"{key}.rel.f32")
        o[4].astype("<f4").tofile(dump / f"{key}.succ.f32")
        index.append({"key": key, "Q": int(o[3].shape[1])})
    ms[v] = round(1000 * float(np.median(ts)))
    print(v, "median ms", ms[v], flush=True)
(dump / "index.json").write_text(json.dumps(index))
subprocess.run(["node", str(HERE.parent / "test" / "layout_regions.mjs"), str(dump)], check=True)
R = json.loads((dump / "regions.json").read_text())


def match(A, B):
    """Greedy one-to-one matching of regions with the same label by IoU >= 0.5: [(i, j, iou)]."""
    pairs = sorted(((iou(x["box"], y["box"]), i, j) for i, x in enumerate(A) for j, y in enumerate(B) if x["label"] == y["label"]), reverse=True)
    ua, ub, out = set(), set(), []
    for s, i, j in pairs:
        if s < 0.5:
            break
        if i not in ua and j not in ub:
            ua.add(i); ub.add(j); out.append((i, j, s))
    return out


res = {"pages": len(pages), "median_ms_cpu": ms, "variants": {}}
for v in files:
    tot_a = tot_b = tot_m = 0
    ious, same_order, pairs_total, ident = [], 0, 0, 0
    rec = {c: [0, 0] for c in CAT_LABELS}
    for i, (p, _, _) in enumerate(pix):
        A, B = R[f"fp32-{i}"], R[f"{v}-{i}"]
        m = match(A, B)
        tot_a += len(A); tot_b += len(B); tot_m += len(m)
        ious += [s for _, _, s in m]
        ident += [r["label"] for r in A] == [r["label"] for r in B]
        for x in range(len(m)):
            for y in range(x + 1, len(m)):
                pairs_total += 1
                same_order += (A[m[x][0]]["order"] < A[m[y][0]]["order"]) == (B[m[x][1]]["order"] < B[m[y][1]]["order"])
        for c, labels in CAT_LABELS.items():
            for e in p["layout_dets"]:
                if e["category_type"] == c and not e.get("ignore"):
                    rec[c][1] += 1
                    rec[c][0] += any(r["label"] in labels and iou(box_of(e["poly"]), r["box"]) >= 0.5 for r in B)
    prec, recall = tot_m / max(tot_b, 1), tot_m / max(tot_a, 1)
    res["variants"][v] = {"regions": tot_b, "regions_fp32": tot_a, "matched": tot_m, "precision": round(prec, 4), "recall": round(recall, 4),
                          "f1": round(2 * prec * recall / max(prec + recall, 1e-9), 4), "mean_iou": round(float(np.mean(ious)), 4),
                          "order_pairs_same": round(same_order / max(pairs_total, 1), 4), "pages_same_labels": ident,
                          "gt_recall": rec, "bytes": files[v].stat().st_size}
    print(v, json.dumps(res["variants"][v]), flush=True)
Path(a.out).write_text(json.dumps(res, indent=1))
