"""Runs INSIDE scripts/jail.sh (no network, uid nobody), cwd = a copy of
Rhine-AI-Lab/basil. Drives THEIR BasilInference / DiTBackbone on CPU in fp32 on
fixed inputs and writes the results for parity.py to compare.

usage: python3 -I parity/jail_ref_driver.py <ckpt_dir> <in.npz> <out.npz>

The package __init__ imports the Triton engine, so the package is stubbed and
only model.py / dit.py / formatting.py (the reference modules) are imported.
torch.randn_like is replaced so the loop-entry noise is the tensor we supply.
"""
import json
import sys
import types
from pathlib import Path

import numpy as np
import torch

ckpt, inp, outp = sys.argv[1:4]
src = Path("src/basil_infer").resolve()
pkg = types.ModuleType("basil_infer")
pkg.__path__ = [str(src)]
sys.modules["basil_infer"] = pkg
from basil_infer.formatting import ChatTokenizer  # noqa: E402
from basil_infer.model import BasilConfig, BasilInference, BasilModel, X0KVCache  # noqa: E402
from safetensors.torch import load_file  # noqa: E402

torch.set_num_threads(4)
d = np.load(inp, allow_pickle=False)
cfg = BasilConfig.from_json(Path(ckpt) / "config.json")
tok = ChatTokenizer(str(Path(ckpt) / "tokenizer"), cfg.special_tokens)
model = BasilModel(cfg)
model.load_state_dict(load_file(str(Path(ckpt) / "model.safetensors"), device="cpu"), strict=True)
model.float().eval()
inf = BasilInference(model, tok, device="cpu")

queue = []


def fake_randn_like(x, **kw):
    n = queue.pop(0)
    assert n.shape == x.shape, (n.shape, x.shape)
    return n.to(x.dtype)


torch.randn_like = fake_randn_like
out = {}
with torch.no_grad():
    x0 = torch.from_numpy(d["x0"])  # [1,64]
    cache = X0KVCache()
    queue.append(torch.from_numpy(d["noise_e0"]))
    inf.extend_x0_cache(x0, 32, cache)
    queue.append(torch.from_numpy(d["noise_e1"]))
    inf.extend_x0_cache(x0, 64, cache)
    for i, (k, v) in enumerate(cache.past()):
        out[f"k{i}"] = k.numpy()
        out[f"v{i}"] = v.numpy()
    xt = torch.from_numpy(d["xt"])
    alpha = torch.tensor(float(d["alpha"]))
    queue.append(torch.from_numpy(d["noise_d0"]))
    o, lat = inf.block_hidden(xt, 2, alpha, cache, latent=None, return_latent=True)
    out["logits_d0"] = model.output(o).numpy()
    out["latent_d0"] = lat.numpy()
    alpha2 = torch.tensor(float(d["alpha2"]))
    queue.append(torch.from_numpy(d["noise_d1"]))
    o, lat2 = inf.block_hidden(torch.from_numpy(d["xt2"]), 2, alpha2, cache, latent=lat, return_latent=True)
    out["logits_d1"] = model.output(o).numpy()
    out["latent_d1"] = lat2.numpy()
assert not queue
prompts = json.loads(str(d["prompts"]))
out["prompt_ids"] = np.array(json.dumps(
    [[inf.build_prompt(p, 256, think=False), inf.build_prompt(p, 256, think=True)] for p in prompts]))
out["special_ids"] = np.array(json.dumps(tok.ids))
np.savez(outp, **out)
print("reference run ok")
