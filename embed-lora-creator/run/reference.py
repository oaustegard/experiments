"""Fixtures for the WGSL trainer's gradient check (web/gradcheck.js), from the PyTorch reference in float64.

    python3 run/reference.py        # fixtures/gradcheck/: one batch, its loss, every gradient, one AdamW step, embed vectors

The batch is 4 inverse-cloze pairs from SciFact (queries then passages), padded, with lengths that cross
nothing special for queries and reach the 128-token cap for passages. Every LoRA B is set to random
values so that every A has a gradient. fixtures/ is gitignored.
"""
import json
import random
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "run"))
from exp import PKG, ict_pair, load
from model import QUERY_PROMPT, Embedder, Package, collate, encode, nce

LR, WD, CLIP, SCALE, RANK = 5e-4, 0.01, 1.0, 20.0, 2


def main():
    pkg = Package(PKG)
    tok = pkg.tokenizer()
    corpus, _, _ = load("scifact")
    rng = random.Random(3)
    docs = [corpus[d] for d in sorted(corpus)]
    qs, ps = [], []
    while len(qs) < 4:
        pr = ict_pair(rng.choice(docs), rng)
        if pr:
            qs.append(encode(tok, pr[0], QUERY_PROMPT))
            ps.append(encode(tok, pr[1]))
    ps[1] = ps[1][:70] + ps[1][-1:]   # a mid-length passage, so padding matters in the passage half too
    seqs = qs + ps
    m = Embedder(pkg, rank=RANK, seed=0, dtype=torch.float64)
    torch.manual_seed(1)
    for n, t in m.tensors():
        if n.endswith(".B"):
            t.data.normal_(0, 0.02)
    ids, lens = collate(seqs)
    p0 = m.flat()
    m.load_flat(torch.tensor(p0, dtype=torch.float64))   # train from the float32 values the GPU gets
    y = m(ids, lens)
    loss = nce(y, SCALE)
    loss.backward()
    g = m.flat(grad=True)
    params = [t for _, t in m.tensors()]
    norm = float(torch.nn.utils.clip_grad_norm_(params, CLIP))
    torch.optim.AdamW(params, lr=LR, weight_decay=WD).step()
    p1 = m.flat()
    out = HERE / "fixtures" / "gradcheck"
    out.mkdir(parents=True, exist_ok=True)
    ids.numpy().astype(np.int32).reshape(-1).tofile(out / "ids.bin")
    lens.numpy().astype(np.int32).tofile(out / "lens.bin")
    p0.tofile(out / "params0.bin")
    g.tofile(out / "grads.bin")
    p1.tofile(out / "params1.bin")
    F.normalize(y.detach(), dim=-1).float().numpy().tofile(out / "vecs.bin")
    off, lay = 0, []
    for n, t in m.tensors():
        lay.append({"name": n, "shape": list(t.shape), "offset": off})
        off += t.numel()
    meta = {"B": ids.shape[0], "S": ids.shape[1], "lens": lens.tolist(), "loss": float(loss), "grad_norm": norm, "rank": RANK, "scale": SCALE,
            "layout": lay, "nParams": off, "adam": {"lr": LR, "wd": WD, "clip": CLIP, "step": 1}, "seqs": seqs}
    (out / "meta.json").write_text(json.dumps(meta))
    print({k: meta[k] for k in ("B", "S", "lens", "loss", "grad_norm", "nParams")})


if __name__ == "__main__":
    main()
