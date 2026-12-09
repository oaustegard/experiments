"""Arm G, late interaction: SPECTER3-late (one 128-dim vector per token, MaxSim) scores -> cache_g_dense_late.npz.

Same documents, query sets, alias rewrite and instructions as encode.py, so run_g.py treats it as one more dense arm
(label Dl). The checkpoint's custom InstructionMask is replaced by late_mask.py; the model is assembled in
data/specter3-late from the hub snapshot (weights and configs symlinked, modules.json pointed at late_mask).
Score = sum over query tokens of the best cosine against the document's tokens (MaxSim, as the model's similarity();
per-query ranking is the same as MeanMaxSim). Also records the scored tokens per document (index size).
"""
from __future__ import annotations

import json, os, pickle, shutil, sys, time
from pathlib import Path

import numpy as np
import torch

G = Path(__file__).resolve().parent
sys.path.insert(0, str(G.parent)); sys.path.insert(0, str(G))
from lib import HERE, load_fixture, Rewriter  # noqa: E402
from encode import description_queries, fixture_fields, PROMPTS  # noqa: E402

MDIR = G / "data" / "specter3-late"


def assemble():
    if (MDIR / "modules.json").exists():
        return
    from huggingface_hub import snapshot_download
    src = Path(snapshot_download("allenai/specter3-late", allow_patterns=["*.json", "*.safetensors", "*.jinja"]))
    for p in src.rglob("*"):
        if p.is_file():
            q = MDIR / p.relative_to(src); q.parent.mkdir(parents=True, exist_ok=True)
            if not q.exists():
                os.symlink(p.resolve(), q)
    mods = json.loads((src / "modules.json").read_text())
    for m in mods:
        if m["type"] == "colbert_modules.InstructionMask":
            m["type"] = "late_mask.InstructionMask"
    (MDIR / "modules.json").unlink(); (MDIR / "modules.json").write_text(json.dumps(mods, indent=1))
    shutil.copy(G / "late_mask.py", MDIR / "late_mask.py")


def flat(embs):
    """List of [n_i, 128] tensors -> one float32 matrix of the scored (non-zero) rows, plus start offsets."""
    rows = [e[e.abs().sum(1) > 0].float().numpy() for e in embs]
    off = np.cumsum([0] + [len(r) for r in rows[:-1]])
    return np.concatenate(rows).astype(np.float32), off, np.array([len(r) for r in rows])


def maxsim(Q, D, off):
    out = np.empty((len(Q), len(off)), np.float32)
    for i, q in enumerate(Q):
        s = q[q.abs().sum(1) > 0].float().numpy() @ D.T          # [q_tok, all doc tokens]
        out[i] = np.maximum.reduceat(s, off, axis=1).sum(0)
    return out


def main():
    out = G / "cache_g_dense_late.npz"
    if out.exists():
        return
    assemble()
    from sentence_transformers import MultiVectorEncoder
    torch.set_num_threads(4)
    texts, ident = load_fixture()
    desc, _ = description_queries(ident)
    rw = pickle.load(open(HERE / "cache_rewrites.pkl", "rb")); rwA = Rewriter(rw["canon"])
    dq = [q["text"] for q in desc]
    m = MultiVectorEncoder(str(MDIR), device="cpu", trust_remote_code=True)
    fields = fixture_fields()
    docs = {"raw": [f"Title: {a}\n\nAbstract: {b}" for a, b in fields],
            "alias": [f"Title: {rwA(a).strip()}\n\nAbstract: {rwA(b).strip()}" for a, b in fields]}
    qsets = {"id_raw": [q["text"] for q in ident], "id_alias": rw["qA"], "desc_raw": dq, "desc_alias": [rwA(x) for x in dq]}
    res, t, Dm, ntok = {}, time.time(), {}, {}
    for v, d in docs.items():
        Dm[v] = flat(m.encode_document(d, batch_size=8, show_progress_bar=False))
        ntok[v] = Dm[v][2]
        print("docs", v, round(time.time() - t, 1), "s, mean scored tokens/doc", round(float(ntok[v].mean()), 1), flush=True)
    for qname, qs in qsets.items():
        v = qname.split("_")[1]
        for pn, pre in PROMPTS.items():
            Q = m.encode_query([pre + x for x in qs], batch_size=32, show_progress_bar=False)
            res[f"{qname}|{pn}"] = maxsim(Q, Dm[v][0], Dm[v][1])
        print("queries", qname, round(time.time() - t, 1), "s", flush=True)
    np.savez(out, seconds=time.time() - t, **res, **{f"ntok_{k}": x for k, x in ntok.items()})
    print("late done", round(time.time() - t, 1), "s", flush=True)


if __name__ == "__main__":
    main()
