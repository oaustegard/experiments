"""Arm G, late model compressed: how small can SPECTER3-late's index and query encoder get on the MSD fixture?

The configuration is the one dev chose in run_g.py (alias-rewritten documents and queries, biomedical-question
instruction). Step 1 encodes the documents and both query sets once with the bf16 model and saves the scored token
vectors (data/late_tokens.npz). Then:

  index side   remex codes through remex's own RemexIndex MaxSim search (8/4/2/1 bits, centered and not),
               remax sign codes with a float query (k=1, centered and not), and Ward pooling of each document's
               tokens (sentence-transformers HierarchicalTokenPooling, factor 2 and 4) before 2- and 4-bit remex.
  query side   the query encoder with round-to-nearest weights (int8 per output row; int4 in groups of 64 along
               the input; the token-embedding table at int8 or int4 too), scored against float document tokens
               and against the 2-bit centered index.

Scores are R@10 and MRR on the test split of each query set (lib.per_query), paired bootstrap against the float
model. -> ../results/g_late_compress.json
"""
from __future__ import annotations

import json, pickle, sys, time
from pathlib import Path

import numpy as np
import torch

G = Path(__file__).resolve().parent
sys.path.insert(0, str(G.parent)); sys.path.insert(0, str(G))
from lib import HERE, RESULTS, load_fixture, Rewriter, per_query, boot_idx, paired_ci, r4  # noqa: E402
from encode import description_queries, fixture_fields, PROMPTS  # noqa: E402
from encode_late import assemble, MDIR  # noqa: E402

PROMPT = PROMPTS["biomed"]
TOK = G / "data" / "late_tokens.npz"
torch.set_num_threads(4)


def scored_rows(embs):
    return [e[e.abs().sum(1) > 0].float().numpy().astype(np.float32) for e in embs]


def load_model():
    assemble()
    from sentence_transformers import MultiVectorEncoder
    return MultiVectorEncoder(str(MDIR), device="cpu", trust_remote_code=True)


texts, ident = load_fixture(); N = len(texts)
desc, _ = description_queries(ident)
rw = pickle.load(open(HERE / "cache_rewrites.pkl", "rb")); rwA = Rewriter(rw["canon"])
QTEXT = {"id": [PROMPT + x for x in rw["qA"]], "desc": [PROMPT + rwA(q["text"]) for q in desc]}
QS = {"id": ident, "desc": desc}
TEST = {qs: [i for i, q in enumerate(QS[qs]) if q["split"] == "test"] for qs in QS}

if not TOK.exists():
    m = load_model(); t = time.time()
    docs = [f"Title: {rwA(a).strip()}\n\nAbstract: {rwA(b).strip()}" for a, b in fixture_fields()]
    D = scored_rows(m.encode_document(docs, batch_size=8, show_progress_bar=False))
    print("docs", round(time.time() - t, 1), "s", flush=True)
    Qm = {qs: scored_rows(m.encode_query(QTEXT[qs], batch_size=32, show_progress_bar=False)) for qs in QS}
    np.savez(TOK, doff=np.cumsum([0] + [len(x) for x in D]), D=np.concatenate(D).astype(np.float16),
             **{f"q_{qs}_off": np.cumsum([0] + [len(x) for x in Qm[qs]]) for qs in QS},
             **{f"q_{qs}": np.concatenate(Qm[qs]).astype(np.float16) for qs in QS})
    del m
z = np.load(TOK)
DOCS = np.split(z["D"].astype(np.float32), z["doff"][1:-1])
QM = {qs: np.split(z[f"q_{qs}"].astype(np.float32), z[f"q_{qs}_off"][1:-1]) for qs in QS}
NTOK = np.array([len(d) for d in DOCS])
print(f"{N} docs, {NTOK.mean():.1f} scored tokens/doc", flush=True)


def maxsim_exact(Qm, docs):
    T = np.concatenate(docs); off = np.cumsum([0] + [len(d) for d in docs[:-1]])
    return np.stack([np.maximum.reduceat(q @ T.T, off, axis=1).sum(0) for q in Qm])


def scores_from_index(index, Qm):
    S = np.full((len(Qm), N), -np.inf, np.float32)
    for i, res in enumerate(index.search(Qm, top_k=N)):
        for r in res:
            S[i, r["corpus_id"]] = r["score"]
    return S


out = {"tokens_per_doc": r4(float(NTOK.mean())), "arms": {}}
BASE = {}


def record(name, S_by_qs, bytes_doc, note=None):
    rec = {"bytes_per_doc": round(float(bytes_doc), 1)}
    for qs in QS:
        p = per_query(S_by_qs[qs][TEST[qs]], [QS[qs][i] for i in TEST[qs]], N)
        rec[qs] = {"r10": r4(p[:, 0].mean()), "mrr": r4(p[:, 1].mean())}
        if name == "float":
            BASE[qs] = p
        else:
            idx = boot_idx(len(p))
            rec[qs]["vs_float"] = {k: r4(v) for k, v in paired_ci(p[:, 0] - BASE[qs][:, 0], idx).items()}
    if note:
        rec["note"] = note
    out["arms"][name] = rec
    d = "" if name == "float" else f"  Δ id {rec['id']['vs_float']['d']:+.4f} desc {rec['desc']['vs_float']['d']:+.4f}"
    print(f"{name:34s} {rec['bytes_per_doc']:>9.1f} B/doc  id {rec['id']['r10']:.4f}  desc {rec['desc']['r10']:.4f}{d}",
          flush=True)


# ---- index side -------------------------------------------------------------------------------------------
from remex import RemexIndex  # noqa: E402
from remax import StackedSignBitQuantizer  # noqa: E402
from remex import corpus_mean  # noqa: E402

record("float", {qs: maxsim_exact(QM[qs], DOCS) for qs in QS}, NTOK.mean() * 128 * 2, "bf16 token vectors")
gd = np.load(G / "cache_g_dense_late.npz")
for qs in QS:  # the saved tokens reproduce the scores run_g.py used
    ref = gd[f"{qs}_alias|biomed"]; mine = maxsim_exact(QM[qs][:5], DOCS)
    assert np.allclose(ref[:5], mine, atol=0.05), (qs, np.abs(ref[:5] - mine).max())


def remex_arm(name, docs, bits, center, seed=42):
    ix = RemexIndex(None, bits=bits, similarity="maxsim", center=center, dim=128, seed=seed)
    ix.add(docs)
    record(name, {qs: scores_from_index(ix, QM[qs]) for qs in QS}, ix.nbytes / N)
    return ix


for bits in (8, 4, 2, 1):
    remex_arm(f"remex {bits}-bit centered", DOCS, bits, True)
for bits in (2, 1):
    remex_arm(f"remex {bits}-bit", DOCS, bits, False)
remex_arm("remex 1-bit centered, seed 7", DOCS, 1, True, seed=7)

T = np.concatenate(DOCS); mu = corpus_mean(T); off = np.cumsum([0] + [len(d) for d in DOCS[:-1]])
for center in (False, True):
    rq = StackedSignBitQuantizer(128, 1, seed=0, rotation="rht")
    codes = rq.encode(T - mu if center else T)                       # bit-packed uint8, big-endian bit order
    S_ = np.unpackbits(codes, axis=1)[:, :128].astype(np.float32) * 2 - 1
    R = rq._rotation_matrix                                           # codes are sign((x [- mu]) @ R)
    sc = {qs: np.stack([np.maximum.reduceat((q @ R) @ S_.T, off, axis=1).sum(0) for q in QM[qs]]) for qs in QS}
    record(f"remax 1-bit, float query" + (" centered" if center else ""), sc, NTOK.mean() * 16)

from sentence_transformers.multi_vector_encoder.modules import HierarchicalTokenPooling  # noqa: E402
for pf in (2, 4):
    pooled = [x.numpy() for x in HierarchicalTokenPooling(pool_factor=pf)._pool_documents([torch.from_numpy(d) for d in DOCS])]
    out[f"pool{pf}_tokens_per_doc"] = r4(float(np.mean([len(p) for p in pooled])))
    record(f"Ward pool {pf}, float", {qs: maxsim_exact(QM[qs], pooled) for qs in QS},
           np.mean([len(p) for p in pooled]) * 128 * 2)
    for bits in (4, 2):
        remex_arm(f"Ward pool {pf} + remex {bits}-bit centered", pooled, bits, True)

# ---- query side -------------------------------------------------------------------------------------------
m = load_model()
am = m[0].auto_model
lin = [(n, x) for n, x in am.named_modules() if isinstance(x, torch.nn.Linear)]
emb = [(n, x) for n, x in am.named_modules() if isinstance(x, torch.nn.Embedding)]
n_lin = sum(x.weight.numel() for _, x in lin); n_emb = sum(x.weight.numel() for _, x in emb)
n_all = sum(p.numel() for p in am.parameters())
out["params"] = {"linear": n_lin, "embedding": n_emb, "total": n_all, "embedding_names": [n for n, _ in emb]}
print(f"params: linear {n_lin/1e6:.1f}M, embedding {n_emb/1e6:.1f}M, total {n_all/1e6:.1f}M", flush=True)
ORIG = {n: x.weight.data.clone() for n, x in lin + emb}


def rtn(W, bits, group):
    W = W.float(); qmax = 2 ** (bits - 1) - 1
    if group is None:
        s = W.abs().amax(1, keepdim=True).clamp(min=1e-8) / qmax
        return (torch.round(W / s).clamp(-qmax - 1, qmax) * s)
    o, i = W.shape; Wg = W.reshape(o, i // group, group)
    s = Wg.abs().amax(2, keepdim=True).clamp(min=1e-8) / qmax
    return (torch.round(Wg / s).clamp(-qmax - 1, qmax) * s).reshape(o, i)


def set_weights(lin_bits, lin_group, emb_bits):
    for n, x in lin:
        x.weight.data = ORIG[n].clone() if lin_bits is None else rtn(ORIG[n], lin_bits, lin_group).to(ORIG[n].dtype)
    for n, x in emb:
        x.weight.data = ORIG[n].clone() if emb_bits is None else rtn(ORIG[n], emb_bits, None if emb_bits == 8 else 64).to(ORIG[n].dtype)


ix2 = RemexIndex(None, bits=2, similarity="maxsim", center=True, dim=128, seed=42); ix2.add(DOCS)
t = time.time(); m.encode_query([QTEXT["id"][0]]); [m.encode_query([q]) for q in QTEXT["id"][:20]]
out["query_ms_cpu_bf16"] = round((time.time() - t) / 21 * 1000, 1)
for name, lb, lg, eb in [("int8 linear, bf16 embeddings", 8, None, None), ("int8 linear + int8 embeddings", 8, None, 8),
                         ("int4 g64 linear, int8 embeddings", 4, 64, 8), ("int4 g64 linear + int4 embeddings", 4, 64, 4)]:
    set_weights(lb, lg, eb)
    Qq = {qs: scored_rows(m.encode_query(QTEXT[qs], batch_size=32, show_progress_bar=False)) for qs in QS}
    record(f"query {name}", {qs: maxsim_exact(Qq[qs], DOCS) for qs in QS}, NTOK.mean() * 128 * 2)
    record(f"query {name}, 2-bit index", {qs: scores_from_index(ix2, Qq[qs]) for qs in QS}, ix2.nbytes / N)
set_weights(None, None, None)
json.dump(out, open(RESULTS / "g_late_compress.json", "w"), indent=1)
print("done", flush=True)
