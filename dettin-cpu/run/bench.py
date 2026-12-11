"""CPU speed and accuracy of dEttin-17M variants on the 500 Typed Decisions test questions.

    python3 run/bench.py --tag xeon4        # writes results/bench_<tag>.json

One question per call (no batching, no padding). Each variant reports the median encoder+head
time per question at 1 and 4 threads, accuracy against the gold label, agreement of the top
answer with the Hugging Face fp32 reference, and the largest probability difference from it.
"""
import argparse
import json
import statistics as st
import sys
import time
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from lean import PACK, ROOT, Lean

sys.path.insert(0, str(ROOT / "dettin-68m" / "run"))
from dettin import Dettin

OUT = HERE.parent / "results"
ONNX = HERE.parent / "onnx"


def softmax(z):
    e = np.exp(z - z.max())
    return e / e.sum()


def load_items(cap=None):
    d = Dettin.load(PACK, "cpu")
    items = []
    for c in json.loads((PACK / "cases.json").read_text()):
        for n, q in c["questions"].items():
            ids, pos, opts = d._build(c["state"], q)
            if cap and len(ids) > cap:           # keep the question and options, cut the state's tail
                ids = ids[: cap - 1] + [ids[-1]]
            items.append({"ids": ids, "pos": pos, "opts": opts, "gold": c["gold"][n]["label"],
                          "temp": d.temps.get(q["type"], 1.0)})
    return d, items


def export(mode):
    ONNX.mkdir(exist_ok=True)
    f = ONNX / f"dettin17_{mode}.onnx"
    if not f.exists():
        m = Lean(window_mode=mode)
        ids, pos = torch.randint(5, 30000, (300,)), torch.tensor([10, 20, 30])
        torch.onnx.export(m, (ids, pos), str(f), input_names=["ids", "pos"], output_names=["logits"],
                          dynamic_axes={"ids": {0: "S"}, "pos": {0: "P"}, "logits": {0: "P"}},
                          opset_version=17, dynamo=False)
    return f


def quantize(f, per_channel):
    from onnxruntime.quantization import QuantType, quantize_dynamic
    g = f.with_name(f.stem + ("_int8pc" if per_channel else "_int8") + ".onnx")
    if not g.exists():
        quantize_dynamic(str(f), str(g), weight_type=QuantType.QInt8, per_channel=per_channel,
                         op_types_to_quantize=["MatMul"])
    return g


def ort_runner(f, threads):
    import onnxruntime as ort
    so = ort.SessionOptions()
    so.intra_op_num_threads = threads
    so.inter_op_num_threads = 1
    s = ort.InferenceSession(str(f), so, providers=["CPUExecutionProvider"])
    return lambda ids, pos: s.run(None, {"ids": np.asarray(ids, dtype=np.int64), "pos": np.asarray(pos, dtype=np.int64)})[0]


def torch_runner(fn, threads, bf16=False):
    def run(ids, pos):
        torch.set_num_threads(threads)
        with torch.no_grad(), torch.autocast("cpu", dtype=torch.bfloat16, enabled=bf16):
            return fn(torch.tensor(ids), torch.tensor(pos)).float().numpy()
    return run


def measure(run, items, reps):
    for it in items[:25]:
        run(it["ids"], it["pos"])
    ts, probs = [], []
    for r in range(reps):
        for it in items:
            t0 = time.perf_counter()
            z = run(it["ids"], it["pos"])
            ts.append(time.perf_counter() - t0)
            if r == 0:
                probs.append(softmax(np.asarray(z, dtype=np.float64) / it["temp"]))
    return st.median(ts) * 1e3, sum(ts) / len(ts) * 1e3, probs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    ap.add_argument("--reps", type=int, default=2)
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    d, items = load_items()
    hf = lambda ids, pos: d.head(d.enc(input_ids=ids[None]).last_hidden_state[0, pos]).squeeze(-1)
    lean_mask, lean_band = Lean(window_mode="mask"), Lean(window_mode="band")
    tq = torch.ao.quantization.quantize_dynamic(Lean(window_mode="band"), {torch.nn.Linear}, dtype=torch.qint8)
    fm, fb = export("mask"), export("band")
    variants = {
        "hf_torch_fp32": lambda t: torch_runner(hf, t),
        "lean_torch_fp32": lambda t: torch_runner(lean_mask, t),
        "lean_torch_band": lambda t: torch_runner(lean_band, t),
        "lean_torch_band_bf16": lambda t: torch_runner(lean_band, t, bf16=True),
        "lean_torch_band_int8": lambda t: torch_runner(tq, t),
        "ort_fp32": lambda t: ort_runner(fm, t),
        "ort_band_fp32": lambda t: ort_runner(fb, t),
        "ort_band_int8": lambda t: ort_runner(quantize(fb, False), t),
        "ort_band_int8_perchannel": lambda t: ort_runner(quantize(fb, True), t),
    }
    lens = sorted(len(i["ids"]) for i in items)
    res = {"cpu": next(l.split(":")[1].strip() for l in Path("/proc/cpuinfo").read_text().splitlines() if l.startswith("model name")),
           "questions": len(items), "tokens": {"median": lens[len(lens) // 2], "p95": lens[int(.95 * len(lens))], "max": lens[-1]},
           "rows": []}
    ref = None
    for name, mk in variants.items():
        if a.only and name not in a.only.split(",") and name != "hf_torch_fp32":
            continue
        row = {"variant": name}
        for t in (1, 4):
            med, mean, probs = measure(mk(t), items, a.reps)
            row[f"ms_median_t{t}"], row[f"ms_mean_t{t}"] = round(med, 2), round(mean, 2)
        if ref is None:
            ref = probs
        top = [int(np.argmax(p)) for p in probs]
        row["accuracy"] = round(sum(it["opts"][k] == it["gold"] for it, k in zip(items, top)) / len(items), 4)
        row["agree_ref"] = round(sum(k == int(np.argmax(r)) for k, r in zip(top, ref)) / len(items), 4)
        row["max_dp"] = round(max(float(np.abs(p - r).max()) for p, r in zip(probs, ref)), 4)
        row["mean_dp"] = round(float(np.mean([np.abs(p - r).max() for p, r in zip(probs, ref)])), 4)
        res["rows"].append(row)
        print(json.dumps(row), flush=True)
    OUT.mkdir(exist_ok=True)
    (OUT / f"bench_{a.tag}.json").write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main()
