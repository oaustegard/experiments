"""Suite 1: shimmer vs bm25s Lucene BM25 vs z-score fusion vs RRF on BEIR SciFact, NFCorpus, FiQA, ArguAna.

    python3 -I eval/beir.py            (writes results/beir.json)

Documents are "title + ' ' + text" and queries are the test-split queries with at least one positive qrel,
the same fixture as sparseup-v2/remex/encode.py + compress.py, so the numbers sit beside SparseUp v2's.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (
    DATA,
    N_BOOT,
    SEED,
    bm25_scores,
    boot_idx,
    dump,
    fuse_rrf,
    fuse_z,
    fuse_zfull,
    load_shimmer,
    macro_paired_ci,
    metrics,
    paired_ci,
    r4,
    shimmer_scores,
    tie_key,
    topn,
)

DS = ["scifact", "nfcorpus", "fiqa", "arguana"]
SPARSEUP_SRC = "/home/user/experiments/sparseup-v2/remex/results/summary.json"
EXPECT = {"scifact": (5183, 300), "nfcorpus": (3633, 323), "fiqa": (57638, 648), "arguana": (8674, 1406)}
ARMS = ["bm25", "shimmer", "zfuse", "rrf"]
DELTAS = [("shimmer", "bm25"), ("zfuse", "bm25"), ("rrf", "bm25"), ("zfuse", "shimmer")]


def load(name):
    d = DATA / "beir" / name
    corpus = pd.read_parquet(d / name / "corpus" / "corpus-00000-of-00001.parquet")
    queries = pd.read_parquet(d / name / "queries" / "queries-00000-of-00001.parquet")
    qr = pd.read_csv(d / f"{name}-qrels" / "test.tsv", sep="\t")
    qrel = {}
    for q, c, s in zip(qr["query-id"].astype(str), qr["corpus-id"].astype(str), qr["score"].astype(int)):
        qrel.setdefault(q, {})[c] = s
    qtext = dict(zip(queries["_id"].astype(str), queries["text"]))
    qids = [q for q in qrel if any(v > 0 for v in qrel[q].values()) and q in qtext]
    dids = corpus["_id"].astype(str).tolist()
    dtext = [((t or "") + " " + (x or "")).strip() for t, x in zip(corpus["title"], corpus["text"])]
    return dids, dtext, qids, [qtext[q] for q in qids], qrel


def prep_qrels(dids, qids, qrel):
    ix = {d: i for i, d in enumerate(dids)}
    qidx, ideal, npos = [], [], []
    from common import DISC
    for q in qids:
        full = qrel[q]
        qidx.append({ix[d]: s for d, s in full.items() if d in ix})
        g = sorted([s for s in full.values() if s > 0], reverse=True)[:10]
        ideal.append(float((np.array(g) * DISC[: len(g)]).sum()))
        npos.append(sum(1 for s in full.values() if s > 0))
    exclude = [(qi, ix[q]) for qi, q in enumerate(qids) if q in ix]  # BEIR ignore_identical_ids
    return qidx, np.array(ideal), np.array(npos), exclude


def main():
    model = load_shimmer()
    sp = json.load(open(SPARSEUP_SRC))
    out = {"config": {
        "seed": SEED, "n_boot": N_BOOT,
        "bm25": "bm25s 0.3.17 method=lucene k1=0.9 b=0.4, PyStemmer english, stopwords removed (bm25s 'en' list), token pattern (?u)\\b\\w\\w+\\b",
        "shimmer": "model2vec 0.12.1 SparseStaticModel minishlab/shimmer defaults (max_length 2048), score = encode_query @ encode_document.T",
        "zfuse": "per query, candidates = union of bm25 top-100 and shimmer top-100; z(bm25)+z(shimmer) with each z over that candidate set (full-matrix scores for every candidate); top 100 kept",
        "rrf": "per query, sum over the two arms' top-100 lists of 1/(60+rank), rank from 1; top 100 kept",
        "docs": "title + ' ' + text; queries: test split, at least one positive qrel; ignore_identical_ids; ties by doc id descending (trec_eval)",
        "sparseup_source": SPARSEUP_SRC,
    }, "datasets": {}, "macro": {}, "sparseup_v2": {}, "sensitivity": {}}
    perq, idxs = {}, {}
    for name in DS:
        dids, dtext, qids, qtext, qrel = load(name)
        assert (len(dids), len(qids)) == EXPECT[name], (name, len(dids), len(qids))
        qidx, ideal, npos, exclude = prep_qrels(dids, qids, qrel)
        tk = tie_key(dids)
        print(f"[{name}] {len(dids)} docs {len(qids)} queries", flush=True)
        # shimmer: time docs on every set (best of 3 on all but FiQA, which is 57k docs: best of 2)
        Ssh, D, Q, timing, nz = shimmer_scores(model, dtext, qtext, repeats=2 if name == "fiqa" else 3)
        Sbm, bm_t = bm25_scores(dtext, qtext, stopwords="en")
        top_bm, Sbm_x = topn(Sbm, 100, exclude, tk)
        top_sh, Ssh_x = topn(Ssh, 100, exclude, tk)
        tops = {"bm25": top_bm, "shimmer": top_sh,
                "zfuse": fuse_z(Sbm_x, Ssh_x, top_bm, top_sh, tk),
                "rrf": fuse_rrf(top_bm, top_sh, tk)}
        # sensitivity arms
        Sbm_ks, _ = bm25_scores(dtext, qtext, stopwords=None)
        top_ks, Sks_x = topn(Sbm_ks, 100, exclude, tk)
        sens = {"bm25_keep_stopwords": top_ks,
                "zfuse_keep_stopwords_bm25": fuse_z(Sks_x, Ssh_x, top_ks, top_sh, tk),
                "zfull_all_docs": fuse_zfull(Sbm, Ssh, tk, exclude, 100)}
        res = {}
        pq = {}
        for a, t in {**tops, **sens}.items():
            nd, rc = metrics(t, qidx, ideal, npos)
            pq[a] = (nd, rc)
            res[a] = {"ndcg10": r4(nd.mean()), "r100": r4(rc.mean())}
        idx = boot_idx(len(qids))
        deltas = {}
        for x, y in DELTAS:
            deltas[f"{x}-{y}"] = {"ndcg10": {k: r4(v) for k, v in paired_ci(pq[x][0] - pq[y][0], idx).items()},
                                  "r100": {k: r4(v) for k, v in paired_ci(pq[x][1] - pq[y][1], idx).items()}}
        out["datasets"][name] = {"n_docs": len(dids), "n_queries": len(qids), "arms": res, "deltas": deltas,
                                 "shimmer_nnz": nz, "shimmer_timing": timing, "bm25_timing": bm_t}
        b = sp["baseline"][name]
        out["sparseup_v2"][name] = {"ndcg10": r4(b["ndcg10"]), "r100": r4(b["r100"]), "n_queries": b["n_queries"], "n_docs": b["n_docs"],
                                    "source": SPARSEUP_SRC + f"#baseline.{name}"}
        perq[name], idxs[name] = pq, idx
        print(name, json.dumps(res), flush=True)
    # macro
    allarms = list(next(iter(perq.values())).keys())
    out["macro"]["arms"] = {a: {"ndcg10": r4(np.mean([perq[d][a][0].mean() for d in DS])),
                                "r100": r4(np.mean([perq[d][a][1].mean() for d in DS]))} for a in allarms}
    out["macro"]["deltas"] = {}
    for x, y in DELTAS:
        out["macro"]["deltas"][f"{x}-{y}"] = {
            m: {k: r4(v) for k, v in macro_paired_ci({d: perq[d][x][i] - perq[d][y][i] for d in DS}, idxs).items()}
            for i, m in enumerate(["ndcg10", "r100"])}
    out["sparseup_v2"]["macro"] = {"ndcg10": r4(np.mean([sp["baseline"][d]["ndcg10"] for d in DS])),
                                   "r100": r4(np.mean([sp["baseline"][d]["r100"] for d in DS])),
                                   "source": SPARSEUP_SRC + "#macro_base_ndcg10"}
    out["macro"]["shimmer_nnz_mean_docs_weighted"] = r4(sum(out["datasets"][d]["shimmer_nnz"]["doc_nnz_total"] for d in DS)
                                                        / sum(out["datasets"][d]["n_docs"] for d in DS))
    # separate: sensitivity block copy for readability
    out["sensitivity"] = {"arms_per_dataset": {d: {a: out["datasets"][d]["arms"][a] for a in allarms if a not in ARMS} for d in DS},
                          "arms_macro": {a: out["macro"]["arms"][a] for a in allarms if a not in ARMS},
                          "note": "bm25_keep_stopwords: same BM25 with stopwords kept. zfuse_keep_stopwords_bm25: zfuse using that BM25. zfull_all_docs: z over each query's whole score row, no candidate cut."}
    dump(out, "beir.json")


if __name__ == "__main__":
    main()
