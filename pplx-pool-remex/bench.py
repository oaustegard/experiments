#!/usr/bin/env python3
"""Token pooling x remex bits on pplx-embed-v2-late-0.6b, scored as lateon-pool-remex round 3.

Arms are lateon-pool-remex/bench3.py's, so the two models line up row for row:
unpooled at 1/2/4/8 bits, half the tokens (pool factor 2) at 2/4 bits, a quarter
(pool factor 4) at 2/4/8 bits, each in RemexIndex(similarity="maxsim", center=True)
and searched with remex's own estimator, rotation seeds 42, 1, 2, 3. Added here:
the same three token sets in float32, scored by exact MaxSim, which give the cost
of pooling alone; and pool factor 2 at 1 bit.

Pooling is sentence-transformers 6.3 HierarchicalTokenPooling (Ward on 1 - cos,
first token kept), applied to the stored unpooled tokens and cached per factor.
Bytes per document are remex's own nbytes (codes + two float32 per vector);
bytes_codes_only drops the two floats, which is how pplx-embed-v2-quant counted.

One JSON line per (arm, seed) in results_<corpus>.jsonl; resumable.
Prints 'BENCH DONE <corpus>'.
"""
from __future__ import annotations

import json, sys, time
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent
WORK = HERE / ".work"
SEEDS = (42, 1, 2, 3)
DIM = 128
FLOAT = [("none", None), ("st pf2", 2), ("st pf4", 4)]
ARMS = [("none", None, 1), ("none", None, 2), ("none", None, 4), ("none", None, 8),
        ("st pf2", 2, 1), ("st pf2", 2, 2), ("st pf2", 2, 4),
        ("st pf4", 4, 2), ("st pf4", 4, 4), ("st pf4", 4, 8)]


def ndcg10_ranked(ranked, qids, dids, qrels):
    out = []
    for r, q in zip(ranked, qids):
        rel = qrels[q]
        dcg = sum(rel.get(dids[j], 0) / np.log2(i + 2) for i, j in enumerate(r[:10]))
        ideal = sorted(rel.values(), reverse=True)[:10]
        out.append(dcg / sum(g / np.log2(i + 2) for i, g in enumerate(ideal)))
    return out


def maxsim_top10(qm, T, off):
    """Exact sum-of-MaxSim over every document, float32."""
    Tt = torch.from_numpy(T)
    starts = torch.from_numpy(off[:-1])
    counts = torch.from_numpy(np.diff(off))
    seg = torch.repeat_interleave(torch.arange(len(counts)), counts)
    top = []
    for q in qm:
        S = torch.from_numpy(q) @ Tt.T                                     # (q_tokens, n_tokens)
        mx = torch.full((S.shape[0], len(counts)), -1e9).scatter_reduce(
            1, seg.expand(S.shape[0], -1), S, reduce="amax", include_self=True)
        top.append(torch.topk(mx.sum(0), 10).indices.tolist())
    return top


def pooled(W, mats, f):
    cache = W / f"pooled_pf{f}.npz"
    if cache.exists():
        with np.load(cache) as z:
            T, off = z["T"], z["off"]
        return [T[off[i]:off[i + 1]] for i in range(len(off) - 1)]
    from sentence_transformers.multi_vector_encoder.modules import HierarchicalTokenPooling
    p = HierarchicalTokenPooling(pool_factor=f)
    t0 = time.time()
    out = [t.numpy() for s in range(0, len(mats), 256)
           for t in p.pool([torch.from_numpy(x) for x in mats[s:s + 256]])]
    lens = [len(x) for x in out]
    np.savez(cache, T=np.concatenate(out).astype(np.float32), off=np.concatenate([[0], np.cumsum(lens)]))
    print(f"  pooled pf{f}: {sum(lens) / len(out):.1f} tok/doc, {time.time() - t0:.0f}s", flush=True)
    return out


def run(corpus):
    import remex
    from remex import RemexIndex
    W = WORK / corpus
    res = HERE / f"results_{corpus}.jsonl"
    done = {(json.loads(l)["arm"], json.loads(l)["seed"]) for l in open(res)} if res.exists() else set()
    T = np.load(W / "tokens.npy"); off = np.load(W / "offsets.npy")
    QT = np.load(W / "q_tokens.npy"); qoff = np.load(W / "q_offsets.npy")
    dids = json.load(open(W / "doc_ids.json")); qids = json.load(open(W / "query_ids.json"))
    qrels = json.load(open(W / "qrels.json"))
    mats = [T[off[i]:off[i + 1]] for i in range(len(off) - 1)]
    qm = [QT[qoff[i]:qoff[i + 1]] for i in range(len(qoff) - 1)]
    sets = {None: mats}
    for f in sorted({a[1] for a in ARMS if a[1]}):
        sets[f] = pooled(W, mats, f)
    n = len(mats)
    print(f"[{corpus}] remex {remex.__version__}, {n} docs, {len(qm)} queries, "
          f"{len(T) / n:.1f} tok/doc", flush=True)

    def write(row):
        with open(res, "a") as fh:
            fh.write(json.dumps(row) + "\n")
        print(f"  {row['arm']:14s} seed {row['seed']:2d}  tok/doc {row['tokens_per_doc']:6.1f}  "
              f"B/doc {row['bytes_per_doc']:8.0f}  nDCG@10 {row['ndcg10']:.4f}  ({row['seconds']}s)", flush=True)

    for name, f in FLOAT:
        arm = f"{name} fp32"
        if (arm, 0) in done:
            continue
        t0 = time.time()
        M = sets[f]
        Tf = np.concatenate(M); of = np.concatenate([[0], np.cumsum([len(x) for x in M])]).astype(np.int64)
        nd = ndcg10_ranked(maxsim_top10(qm, Tf, of), qids, dids, qrels)
        tpd = len(Tf) / n
        write(dict(arm=arm, seed=0, bits=32, pool_factor=f, tokens_per_doc=round(tpd, 2),
                   bytes_per_doc=round(tpd * DIM * 4, 1), bytes_codes_only=round(tpd * DIM * 4, 1),
                   ndcg10=round(float(np.mean(nd)), 4), perquery=[round(x, 5) for x in nd],
                   seconds=round(time.time() - t0, 1)))

    for name, f, bits in ARMS:
        arm = f"{name} {bits}-bit"
        for seed in SEEDS:
            if (arm, seed) in done:
                continue
            t0 = time.time()
            ix = RemexIndex(None, bits=bits, similarity="maxsim", center=True, dim=DIM, seed=seed)
            ix.add(sets[f])
            hits = ix.search(qm, top_k=10)
            nd = ndcg10_ranked([[h["corpus_id"] for h in r] for r in hits], qids, dids, qrels)
            tpd = ix.compressed.n / len(ix)
            write(dict(arm=arm, seed=seed, bits=bits, pool_factor=f, tokens_per_doc=round(tpd, 2),
                       bytes_per_doc=round(ix.nbytes / len(ix), 1), bytes_codes_only=round(tpd * DIM * bits / 8, 1),
                       ndcg10=round(float(np.mean(nd)), 4), perquery=[round(x, 5) for x in nd],
                       remex=remex.__version__, seconds=round(time.time() - t0, 1)))
            del ix
    print(f"BENCH DONE {corpus}", flush=True)


if __name__ == "__main__":
    torch.set_num_threads(4)
    for c in [a for a in sys.argv[1:] if a in ("scifact", "nfcorpus")] or ("scifact", "nfcorpus"):
        run(c)
