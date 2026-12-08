"""Residual stream of token 0 (BOS) after every decoder layer, from the bf16 checkpoint: the attention-sink vector
that loops/direction.py projects out of the loop direction (Monad's direction leaned on it, cos -0.77).

    python3 loops/sink.py [--model /home/user/models/usvg/model-00001-of-000001.safetensors] [--out out/loops/sink.npy]

Token 0 attends only to itself, so its attention output is o_proj(v_proj(norm(x))) whatever the image, and the
vector is the same for every prompt. Layer 0 has the dense SwiGLU MLP; layers 1-11 the softmax router over 64
experts, top 6 unnormalized, plus the shared expert (decoder.js's facts). Output: float32 [12, 1280], row L = the
residual after layer L.
"""
import argparse
from pathlib import Path

import numpy as np
import torch
from safetensors import safe_open

ROOT = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="/home/user/models/usvg/model-00001-of-000001.safetensors")
    ap.add_argument("--out", default=str(ROOT / "out" / "loops" / "sink.npy"))
    ap.add_argument("--bos", type=int, default=0)
    a = ap.parse_args()
    f = safe_open(a.model, "pt")
    W = lambda k: f.get_tensor(k).float()   # noqa: E731
    keys = set(f.keys())
    rms = lambda x, g: x * torch.rsqrt((x * x).mean() + 1e-6) * g   # noqa: E731
    lin = lambda x, p: x @ W(p + ".weight").T + (W(p + ".bias") if p + ".bias" in keys else 0)   # noqa: E731
    swiglu = lambda x, p: lin(torch.nn.functional.silu(lin(x, p + ".gate_proj")) * lin(x, p + ".up_proj"), p + ".down_proj")   # noqa: E731
    x = W("model.embed_tokens.weight")[a.bos]
    n = 1 + max(int(k.split(".")[2]) for k in keys if k.startswith("model.layers."))
    out = []
    with torch.no_grad():
        for L in range(n):
            p = f"model.layers.{L}"
            x = x + lin(lin(rms(x, W(p + ".input_layernorm.weight")), p + ".self_attn.v_proj"), p + ".self_attn.o_proj")
            h = rms(x, W(p + ".post_attention_layernorm.weight"))
            if p + ".mlp.gate.weight" in keys:
                pr = torch.softmax(h @ W(p + ".mlp.gate.weight").T, -1)
                top = torch.topk(pr, 6)
                y = swiglu(h, p + ".mlp.shared_experts")
                for w, e in zip(top.values, top.indices):
                    y = y + w * swiglu(h, f"{p}.mlp.experts.{int(e)}")
            else:
                y = swiglu(h, p + ".mlp")
            x = x + y
            out.append(x.numpy().copy())
            print(f"layer {L:2d}  |x| {x.norm():9.2f}  max|x_i| {x.abs().max():9.2f} at {int(x.abs().argmax())}")
    np.save(a.out, np.stack(out).astype(np.float32))
    print("wrote", a.out)


if __name__ == "__main__":
    main()
