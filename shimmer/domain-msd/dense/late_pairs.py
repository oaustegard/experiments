"""Arm G, late model: fewer tokens or fewer bits, compared head to head on the same queries.

late_compress.py reports each arm against the float index. This runs the two that sit at about the same size and
pairs them directly: Ward pool 2 + 2-bit centered remex (6.6 KB/doc) against every token at 1-bit, centered (7.9 KB)
and not centered (6.6 KB). It repeats a LateOn measurement on SciFact (2026-11-12,
https://muninn.austegard.com/blog/fewer-tokens-or-fewer-bits.html: half the tokens at 2 bits beat every token at
1 bit by 0.012 nDCG@10, mean of four rotations); this is one rotation (seed 42). -> ../results/g_late_pairs.json
"""
import json, pickle, sys
from pathlib import Path
import numpy as np
import torch

G = Path(__file__).resolve().parent
sys.path.insert(0, str(G.parent)); sys.path.insert(0, str(G))
from lib import HERE, RESULTS, load_fixture, per_query, boot_idx, paired_ci, r4  # noqa: E402
from encode import description_queries  # noqa: E402
from remex import RemexIndex  # noqa: E402
from sentence_transformers.multi_vector_encoder.modules import HierarchicalTokenPooling  # noqa: E402
torch.set_num_threads(2)

texts, ident = load_fixture(); N = len(texts)
desc, _ = description_queries(ident)
QS = {"id": ident, "desc": desc}
TEST = {qs: [i for i, q in enumerate(QS[qs]) if q["split"] == "test"] for qs in QS}
z = np.load(G / "data" / "late_tokens.npz")
DOCS = np.split(z["D"].astype(np.float32), z["doff"][1:-1])
QM = {qs: np.split(z[f"q_{qs}"].astype(np.float32), z[f"q_{qs}_off"][1:-1]) for qs in QS}


def perq(docs, bits, center):
    ix = RemexIndex(None, bits=bits, similarity="maxsim", center=center, dim=128, seed=42); ix.add(docs)
    out = {}
    for qs in QS:
        S = np.full((len(QM[qs]), N), -np.inf, np.float32)
        for i, res in enumerate(ix.search(QM[qs], top_k=N)):
            for r in res:
                S[i, r["corpus_id"]] = r["score"]
        out[qs] = per_query(S[TEST[qs]], [QS[qs][i] for i in TEST[qs]], N)
    return out, ix.nbytes / N


pooled = [x.numpy() for x in HierarchicalTokenPooling(pool_factor=2)._pool_documents([torch.from_numpy(d) for d in DOCS])]
arms = {"pool2 + 2-bit centered": perq(pooled, 2, True), "1-bit centered": perq(DOCS, 1, True), "1-bit": perq(DOCS, 1, False)}
res = {"bytes_per_doc": {k: round(v[1], 1) for k, v in arms.items()}, "pairs": {}}
a = arms["pool2 + 2-bit centered"][0]
for other in ("1-bit centered", "1-bit"):
    b = arms[other][0]
    res["pairs"][f"pool2 + 2-bit centered vs {other}"] = {
        qs: {m: {k: r4(x) for k, x in paired_ci(a[qs][:, j] - b[qs][:, j], boot_idx(len(a[qs]))).items()}
             for j, m in enumerate(("r10", "mrr"))} for qs in QS}
json.dump(res, open(RESULTS / "g_late_pairs.json", "w"), indent=1)
print(json.dumps(res, indent=1))
