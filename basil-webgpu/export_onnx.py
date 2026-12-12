"""Export the single step graph (fp32) to ONNX with external data.

    python3 export_onnx.py --ckpt /home/user/basil-artifacts/hf --out /home/user/basil-artifacts/basil1b_step_fp32.onnx

One graph serves both the denoise pass and the clean-cache extend pass
(sigma=0, latent=zeros, fetch only the present.* outputs). See CONTRACT.md.
"""
import argparse
import sys
from pathlib import Path

import onnx
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from basil_ref import BasilRef, StepGraph  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--ckpt", default="/home/user/basil-artifacts/hf")
ap.add_argument("--out", default="/home/user/basil-artifacts/basil1b_step_fp32.onnx")
ap.add_argument("--loops", type=int, default=None, help="core loop count S (default: trained 4); steps = 2 + 5S + 7")
ap.add_argument("--opset", type=int, default=17)
a = ap.parse_args()

model = BasilRef.load(a.ckpt)
graph = StepGraph(model, a.loops).eval()
N_STEPS = graph.n_steps
H, hd, D = 32, 64, 2048
P = 32
args = (torch.zeros(1, 32, dtype=torch.int64), torch.arange(P, P + 32, dtype=torch.int64)[None],
        torch.zeros(1), torch.zeros(1, 32, D), torch.randn(1, 32, D))
args += tuple(torch.randn(1, H, P, hd) for _ in range(2 * N_STEPS))
in_names = ["input_ids", "positions", "sigma", "latent", "loop_noise"]
out_names = ["token", "prob", "entropy", "latent_out"]
dyn = {}
for i in range(N_STEPS):
    for kind in ("key", "value"):
        in_names.append(f"past_key_values.{i}.{kind}")
        out_names.append(f"present.{i}.{kind}")
        dyn[in_names[-1]] = {2: "past_len"}
        dyn[out_names[-1]] = {2: "total_len"}
out = Path(a.out)
tmp = out.parent / (out.stem + "_tmp")
tmp.mkdir(exist_ok=True)
with torch.no_grad():
    torch.onnx.export(graph, args, str(tmp / "m.onnx"), input_names=in_names, output_names=out_names,
                      dynamic_axes=dyn, opset_version=a.opset, do_constant_folding=True, dynamo=False)
m = onnx.load(str(tmp / "m.onnx"), load_external_data=True)
# shared (looped) weights come out as Identity(initializer): point consumers at the initializer
inits = {i.name for i in m.graph.initializer}
alias = {n.output[0]: n.input[0] for n in m.graph.node if n.op_type == "Identity" and n.input[0] in inits}
keep = [n for n in m.graph.node if not (n.op_type == "Identity" and n.input[0] in inits)]
for n in keep:
    for j, x in enumerate(n.input):
        if x in alias:
            n.input[j] = alias[x]
del m.graph.node[:]
m.graph.node.extend(keep)
onnx.checker.check_model(m) if False else None
for f in (out, Path(str(out) + ".data")):
    f.unlink(missing_ok=True)
onnx.save(m, str(out), save_as_external_data=True, all_tensors_to_one_file=True,
          location=out.name + ".data", size_threshold=1024)
import shutil
shutil.rmtree(tmp)
from collections import Counter
print(Counter(n.op_type for n in m.graph.node).most_common())
print("initializers:", len(m.graph.initializer), "saved", out)
