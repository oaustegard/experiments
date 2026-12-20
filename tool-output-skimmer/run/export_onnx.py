"""Export a trained skimmer to ONNX (per-token logits), quantize int8 except the MLP output projection, check parity.

    python3 run/export_onnx.py --ckpt out/arm5_lite1500/best.pt --model jhu-clsp/ettin-encoder-17m --out out/onnx_arm5
Writes model_fp32.onnx and model_int8.onnx. Parity: max |torch - onnx| per-token logit and agreement of line
rankings on the first --check outputs of the test labels. Latency is measured separately (bench_onnx.py), alone.
"""
import argparse, json, sys, time
from pathlib import Path
import numpy as np, torch
sys.path.insert(0, str(Path(__file__).resolve().parent))
from train import Skimmer, windows
from common import load, evaluate

ap = argparse.ArgumentParser()
ap.add_argument("--ckpt", required=True); ap.add_argument("--model", default="jhu-clsp/ettin-encoder-17m")
ap.add_argument("--out", required=True); ap.add_argument("--check", type=int, default=60); ap.add_argument("--max-len", type=int, default=512)
ap.add_argument("--data", default="data/rg0.jsonl.gz"); ap.add_argument("--test", default="out/labels_helium_test.jsonl")
a = ap.parse_args()
out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
from transformers import AutoTokenizer
tok = AutoTokenizer.from_pretrained(a.model)
m = Skimmer(a.model); m.load_state_dict(torch.load(a.ckpt, map_location="cpu")); m.eval()


class Wrap(torch.nn.Module):
    def __init__(self, m):
        super().__init__(); self.m = m

    def forward(self, ids, mask):
        return self.m(ids, mask)


w = Wrap(m).eval()
x = torch.randint(100, 5000, (1, 256)); mk = torch.ones_like(x)
torch.onnx.export(w, (x, mk), str(out / "model_fp32.onnx"), input_names=["ids", "mask"], output_names=["logits"],
                  dynamic_axes={"ids": {0: "b", 1: "l"}, "mask": {0: "b", 1: "l"}, "logits": {0: "b", 1: "l"}},
                  opset_version=17, dynamo=False)
import onnx
from onnxruntime.quantization import quantize_dynamic, QuantType
g = onnx.load(str(out / "model_fp32.onnx"))
skip = [n.name for n in g.graph.node if n.op_type == "MatMul" and ("mlp.Wo" in n.name or "mlp/Wo" in n.name)]
print("MLP output projections left in fp32:", len(skip), skip[:2])
quantize_dynamic(str(out / "model_fp32.onnx"), str(out / "model_int8.onnx"), weight_type=QuantType.QInt8, nodes_to_exclude=skip)
import onnxruntime as ort
so = ort.SessionOptions(); so.intra_op_num_threads = 4
sess = {k: ort.InferenceSession(str(out / f"model_{k}.onnx"), so) for k in ("fp32", "int8")}
S = {s["id"]: s for s in load(a.data)}
T = {r["id"]: r["needed"] for r in load(a.test)}
ids = [i for i in T if i in S][:a.check]
res = {"torch": [], "fp32": [], "int8": []}; maxd = {"fp32": 0.0, "int8": 0.0}; S_ = []
for i in ids:
    s = S[i]; sc = {k: np.zeros(len(s["lines"])) for k in res}
    for wid, spans, idx in windows(s, tok, a.max_len):
        t = torch.tensor([wid]); mk = torch.ones_like(t)
        with torch.no_grad():
            ref = m(t, mk)[0]
        for k in ("fp32", "int8"):
            o = sess[k].run(None, {"ids": t.numpy(), "mask": mk.numpy()})[0][0]
            maxd[k] = max(maxd[k], float(np.abs(o - ref.numpy()).max()))
            for (st, en), j in zip(spans, idx):
                sc[k][j] = o[st:en].mean()
        for (st, en), j in zip(spans, idx):
            sc["torch"][j] = ref[st:en].mean().item()
    for k in res:
        res[k].append(sc[k])
    S_.append({**s, "y": T[i]})
rep = {"n": len(ids), "max_token_logit_diff": maxd, "sizes_mb": {k: round((out / f"model_{k}.onnx").stat().st_size / 1e6, 1) for k in ("fp32", "int8")}}
for k in res:
    rep[k] = evaluate(S_, res[k])
(out / "parity.json").write_text(json.dumps(rep, indent=1)); print(json.dumps(rep, indent=1))
