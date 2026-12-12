"""Cross-check of the browser's exported adapter against the PyTorch reference.

    python3 run/check_py.py     # after node run/check.mjs

Loads out/check/adapter.lora with run/model.py, embeds the token ids the page's engine embedded and
compares the vectors; also opens out/check/index.zip. Writes results/check_py.json.
"""
import io
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "run"))
from model import Package, embed, load_adapter

C = HERE / "out" / "check"
pkg = Package(HERE / "out" / "e17c-t4-w8L63")
model, header = load_adapter(C / "adapter.lora", pkg)
e = json.loads((C / "engine.json").read_text())
ref = embed(model, e["seqs"])
got = torch.tensor(e["vecs"]).reshape(len(e["seqs"]), -1)
cos = (ref * got).sum(1).tolist()
z = zipfile.ZipFile(io.BytesIO((C / "index.zip").read_bytes()))
names = sorted(z.namelist())
idx = json.loads(z.read("check/index.json"))
vec = np.frombuffer(z.read("check/vectors.f32"), "<f4").reshape(idx["n"], idx["dim"])
chunks = z.read("check/chunks.jsonl").decode().strip().split("\n")
out = {"min_cos_engine_vs_pytorch": min(cos), "rank": header["rank"], "scale": header["scale"], "base_sha256": header["base"]["sha256"],
       "trained": header["trained"], "index": {"files": names, "n": idx["n"], "dim": idx["dim"], "chunks": len(chunks),
                                               "max_norm_err": float(np.abs(np.linalg.norm(vec, axis=1) - 1).max())}}
out["pass"] = bool(out["min_cos_engine_vs_pytorch"] > 0.9999 and len(chunks) == idx["n"] and out["index"]["max_norm_err"] < 1e-4)
(HERE / "results" / "check_py.json").write_text(json.dumps(out, indent=1))
print(json.dumps(out, indent=1))
sys.exit(0 if out["pass"] else 1)
