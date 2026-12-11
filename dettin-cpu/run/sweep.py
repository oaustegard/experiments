"""Which linear layers survive int8 activations, and what a shorter input costs.

    python3 run/sweep.py --tag xeon4        # writes results/sweep_<tag>.json

Part 1 quantizes one class of linear layer at a time with ONNX Runtime dynamic quantization
(Wqkv, attention Wo, MLP Wi, MLP Wo, the head) and then the classes that held up together.
Part 2 caps the input at 256, 192 and 128 tokens by cutting the tail of the state.
"""
import argparse
import json

import numpy as np
import onnx
from bench import ONNX, OUT, export, load_items, measure, ort_runner
from onnxruntime.quantization import QuantType, quantize_dynamic

CLASSES = {"qkv": "/qkv.", "attn_wo": "/wo.", "mlp_wi": "/wi.", "mlp_wo": "/wo_mlp.", "head": "/head/"}


def quant_only(f, keep, per_channel=False):
    names = [n.name for n in onnx.load(str(f)).graph.node if n.op_type in ("MatMul", "Gemm")]
    excl = [n for n in names if not any(n.startswith(CLASSES[c]) for c in keep)]
    g = ONNX / f"{f.stem}_int8_{'+'.join(keep)}{'_pc' if per_channel else ''}.onnx"
    if not g.exists():
        quantize_dynamic(str(f), str(g), weight_type=QuantType.QInt8, per_channel=per_channel,
                         op_types_to_quantize=["MatMul", "Gemm"], nodes_to_exclude=excl)
    return g


def score(items, probs, ref):
    top = [int(np.argmax(p)) for p in probs]
    return {"accuracy": round(sum(it["opts"][k] == it["gold"] for it, k in zip(items, top)) / len(items), 4),
            "agree_ref": round(sum(k == int(np.argmax(r)) for k, r in zip(top, ref)) / len(items), 4),
            "mean_dp": round(float(np.mean([np.abs(p - r).max() for p, r in zip(probs, ref)])), 4),
            "max_dp": round(max(float(np.abs(p - r).max()) for p, r in zip(probs, ref)), 4)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    a = ap.parse_args()
    _, items = load_items()
    fb = export("band")
    res = {"int8_classes": [], "caps": []}
    res["note"] = "caps cut the tail of the state; the question and its options are kept whole"
    row = {"quantized": "none"}
    for t in (1, 4):
        med, _, ref = measure(ort_runner(fb, t), items, 2)
        row[f"ms_median_t{t}"] = round(med, 2)
    row.update(score(items, ref, ref))
    res["int8_classes"].append(row)
    print(json.dumps(row), flush=True)
    sets = [[c] for c in CLASSES]
    done = {}
    for keep in sets + ["AUTO"]:
        if keep == "AUTO":                       # every class that alone stayed within 0.01 of fp32 accuracy
            keep = [c for c in CLASSES if done[c]["accuracy"] >= res["int8_classes"][0]["accuracy"] - 0.01]
            if len(keep) < 2:
                continue
        row = {"quantized": "+".join(keep)}
        for t in (1, 4):
            med, _, probs = measure(ort_runner(quant_only(fb, keep), t), items, 2)
            row[f"ms_median_t{t}"] = round(med, 2)
        row.update(score(items, probs, ref))
        if len(keep) == 1:
            done[keep[0]] = row
        res["int8_classes"].append(row)
        print(json.dumps(row), flush=True)
    res["threads"] = []
    for t in (1, 2, 3, 4):
        med, _, _ = measure(ort_runner(fb, t), items, 2)
        res["threads"].append({"threads": t, "ms_median": round(med, 2)})
        print(json.dumps(res["threads"][-1]), flush=True)
    for cap in (None, 256, 192, 128):
        _, its = load_items(cap)
        row = {"cap": cap or "none", "tokens_median": sorted(len(i["ids"]) for i in its)[len(its) // 2]}
        for t in (1, 4):
            med, _, probs = measure(ort_runner(fb, t), its, 2)
            row[f"ms_median_t{t}"] = round(med, 2)
        row.update(score(its, probs, ref))
        res["caps"].append(row)
        print(json.dumps(row), flush=True)
    OUT.mkdir(exist_ok=True)
    (OUT / f"sweep_{a.tag}.json").write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main()
