"""Arm F, step 1: encode the MSD fixture with stock SparseUp v2 (Linkup-Platform/linkup-sparseup-embed-v2).

Two text variants, each written as soon as it finishes (checkpoint per variant):
  raw   - title + abstract and query forms as in the fixture (reproduces the recorded stock 0.683 R@10)
  alias - the same texts after arm A's alias rewrite (cache_rewrites.pkl from run_abc.py)
-> cache_sparseup_<variant>.npz with S = query x doc dot-product scores (fp32), queries in load_fixture order.

Uses the PyTorch reference ../../sparseup-v2/pack/ref.py (no remote code) on CPU fp32, weights in ../../sparseup-v2/pack/hf.
"""
import pickle, sys, time
from pathlib import Path

import numpy as np
import scipy.sparse as sp
import torch

from lib import HERE, load_fixture

PACK = HERE.parents[1] / "sparseup-v2" / "pack"
sys.path.insert(0, str(PACK))
from ref import Reference  # noqa: E402

texts, queries = load_fixture()
rw = pickle.load(open(HERE / "cache_rewrites.pkl", "rb"))
variants = {"raw": (texts, [q["text"] for q in queries]), "alias": (rw["docsA"], rw["qA"])}
ref = Reference(PACK / "hf", threads=4)


def enc(items, kind):
    rows, t0 = [], time.time()
    with torch.inference_mode():
        for i, t in enumerate(items):
            rows.append(sp.csr_matrix(ref.encode_ids(*ref.tokenize(t, kind, 512)).numpy()[None, :]))
            if (i + 1) % 200 == 0:
                print(kind, i + 1, f"{(i + 1) / (time.time() - t0):.1f}/s", flush=True)
    return sp.vstack(rows).tocsr()


for name in sys.argv[1:] or ["raw", "alias"]:
    out = HERE / f"cache_sparseup_{name}.npz"
    if out.exists():
        print("have", out.name); continue
    d, q = variants[name]
    t = time.time()
    Q, D = enc(q, "query"), enc(d, "document")
    S = (Q @ D.T).toarray().astype(np.float32)
    np.savez(out, S=S, q_nnz=Q.getnnz(1), d_nnz=D.getnnz(1), seconds=time.time() - t)
    print(name, "done", round(time.time() - t, 1), "s; nnz/doc", D.getnnz() / D.shape[0], "nnz/q", Q.getnnz() / Q.shape[0], flush=True)
