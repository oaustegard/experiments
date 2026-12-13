"""Numerics checks for the per-loop-count int4 graphs (onnxruntime CPU, canonical shards).

    python3 check_loop_graphs.py same4   # (a) pipeline S=4 graph vs canonical: bit-identical outputs on fixed inputs
    python3 check_loop_graphs.py agree --loops 4,1,8,11   # (b) top-1 agreement with fp32 basil_ref at n_loops=S

(b) as eval_quant.py does it, per S: the prompt is cached with fp32 `basil_ref` at n_loops=S, the first answer
block is denoised stepwise with fp32, and the feeds of 6 of its 32 passes (past KV, latent, noise, xt) are
replayed through the int4 graph for S (S=4: the canonical graph). Reports top-1 agreement over the 6x32
positions, over positions where fp32 has prob >= 0.5, and the stepwise pick (best-probability position).
"""
import argparse
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from basil_ref import BasilRef, top1_reduce  # noqa: E402
from prompt import PromptBuilder  # noqa: E402
from stepwise import BLOCK, DIM, Stepper, alphas  # noqa: E402

CANON = Path("/home/user/basil-artifacts/canon")
STEPS = (0, 6, 12, 18, 24, 31)
QUESTION = "A shop sells pencils at 3 dollars each. Mia buys 7 pencils and a 4 dollar eraser. How much does she pay?"


def graph_for(S, pipeline_s4=False):
    return CANON / ("basil1b_step_int4.onnx" if S == 4 and not pipeline_s4 else f"basil1b_step_int4_L{S}.onnx")


def same4():
    rng = np.random.default_rng(3)
    P = 64
    f = {"input_ids": rng.integers(0, 65536, (1, 32)).astype(np.int64), "positions": np.arange(P, P + 32, dtype=np.int64)[None],
         "sigma": np.array([0.7], np.float32), "latent": (rng.standard_normal((1, 32, DIM), dtype=np.float32) * .1),
         "loop_noise": rng.standard_normal((1, 32, DIM), dtype=np.float32)}
    for i in range(29):
        for k in ("key", "value"):
            f[f"past_key_values.{i}.{k}"] = (rng.standard_normal((1, 32, P, 64)) * .5).astype(np.float32)
    so = ort.SessionOptions(); so.intra_op_num_threads = 4
    outs = [ort.InferenceSession(str(graph_for(4, p)), so, providers=["CPUExecutionProvider"]).run(None, f) for p in (False, True)]
    ident = all(a.shape == b.shape and a.dtype == b.dtype and a.tobytes() == b.tobytes() for a, b in zip(*outs))
    print(f"3(a) canonical vs pipeline L4 graph: {len(outs[0])} outputs, bit-identical: {ident}")
    sys.exit(0 if ident else 1)


def agree(S, ref, pb):
    bb = ref.backbone
    T = lambda a: torch.from_numpy(np.ascontiguousarray(a))  # noqa: E731
    gauss = np.random.default_rng(7)
    noise = lambda: gauss.standard_normal((1, BLOCK, DIM), dtype=np.float32)  # noqa: E731
    prompt = pb.build(QUESTION, think=False)
    assert len(prompt) % BLOCK == 0
    al = alphas()
    kv = [(torch.zeros(1, 32, 0, 64), torch.zeros(1, 32, 0, 64)) for _ in range(len(bb.make_schedule(S)))]
    cache_len = 0
    with torch.no_grad():
        for c in range(0, len(prompt), BLOCK):   # fp32 extend passes over the prompt
            ids = torch.tensor(prompt[c:c + BLOCK])[None]
            _, _, kv = bb.logits(ids, torch.arange(c, c + BLOCK)[None], torch.zeros(1), torch.zeros(1, BLOCK, DIM), T(noise()), kv, S)
            cache_len += BLOCK
        lo = cache_len
        xt = np.random.default_rng(11).integers(0, 65536, BLOCK).astype(np.int64)
        frozen = np.zeros(BLOCK, bool)
        latent = np.zeros((1, BLOCK, DIM), np.float32)
        probes = []
        for step in range(BLOCK):
            sigma = float(-np.log(max(al[step], 1e-12)))
            nz = noise()
            logits, lat, _ = bb.logits(torch.from_numpy(xt)[None], torch.arange(lo, lo + BLOCK)[None], torch.tensor([sigma]), T(latent), T(nz), kv, S)
            token, prob, _ = top1_reduce(logits)
            token, prob = token.numpy(), prob.numpy()
            if step in STEPS:
                probes.append(dict(xt=xt.copy(), sigma=sigma, latent=latent.copy(), noise=nz, token=token.copy(), prob=prob.copy()))
            pick = int(np.where(~frozen, prob[0], -np.inf).argmax())
            xt[pick] = token[0, pick]; frozen[pick] = True
            latent = lat.numpy()
    kv_np = [a.numpy() for k, v in kv for a in (k, v)]
    st = Stepper(str(graph_for(S)))
    assert len(st.kv_in) == len(kv_np) == 2 * (2 + 5 * S + 7), (len(st.kv_in), len(kv_np))
    st.kv, st.cache_len = kv_np, lo
    tok_ok, conf_ok, pick_ok = [], [], []
    for p in probes:
        token, prob, _, _ = st.denoise(p["xt"], p["sigma"], p["latent"], p["noise"])
        tok_ok.append(token == p["token"])
        conf_ok.append((token == p["token"])[p["prob"] >= 0.5])
        j0, j1 = int(p["prob"][0].argmax()), int(prob[0].argmax())
        pick_ok.append(j0 == j1 and token[0, j1] == p["token"][0, j0])
    conf = np.concatenate(conf_ok)
    return dict(S=S, past_len=lo, top1=float(np.concatenate(tok_ok).mean()), n=int(np.concatenate(tok_ok).size),
                conf=float(conf.mean()), n_conf=int(conf.size), pick=float(np.mean(pick_ok)), graph=graph_for(S).name)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=("same4", "agree"))
    ap.add_argument("--loops", default="4,1,8,11")
    ap.add_argument("--ckpt", default="/home/user/basil-artifacts/hf")
    ap.add_argument("--canon", default=str(CANON), help="dir holding the default and L{S} graphs and shards")
    a = ap.parse_args()
    CANON = Path(a.canon)
    if a.what == "same4":
        same4()
    torch.set_num_threads(4)
    ref = BasilRef.load(a.ckpt)
    pb = PromptBuilder(Path(a.ckpt) / "tokenizer" / "tokenizer.json")
    for S in [int(x) for x in a.loops.split(",")]:
        r = agree(S, ref, pb)
        print(f"3(b) S={r['S']:2d} {r['graph']:30s} past {r['past_len']} tokens: top-1 agree {r['top1']:.4f} of {r['n']}"
              f" | fp32 prob>=0.5: {r['conf']:.4f} of {r['n_conf']} | stepwise pick agree {r['pick']:.2f}", flush=True)
