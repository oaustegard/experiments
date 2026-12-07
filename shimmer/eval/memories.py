"""Suite 3b: the memories refs fixture (sparseup-tag-probe): find the memories a memory cites, from its text.

    python3 -I eval/fetch_memories.py ; python3 -I eval/memories.py     (writes results/memories.json)

Corpus: the 3,457 pinned fixture memories (text hashes verified, 0 drift). Queries: fixture memories that cite other
fixture memories; relevant = the cited ones; the query's own column is masked, as retrieval.py does. The pinned
links.json behind results/retrieval.json (235 queries, 466 pairs) is not committed; this rebuilds the pairs from the live
store's `refs` and gets fewer, so the recorded numbers are a reference, not a like-for-like. The TF-IDF arm is retrieval.py's
own recipe re-run on the rebuilt pairs, which calibrates the drift. Metrics: recall@10, recall@50, MRR over the full ranking.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (
    DATA,
    N_BOOT,
    SEED,
    bm25_scores,
    boot_idx,
    dump,
    load_shimmer,
    paired_ci,
    r4,
)

REC = "/home/user/experiments/sparseup-tag-probe/results/retrieval.json"
ARMS = ["shimmer_query_doc", "shimmer_doc_doc", "bm25", "tfidf_word_char", "zfuse", "rrf"]
DELTAS = [("shimmer_query_doc", "bm25"), ("shimmer_query_doc", "tfidf_word_char"), ("shimmer_doc_doc", "tfidf_word_char"),
          ("zfuse", "bm25"), ("rrf", "bm25"), ("zfuse", "shimmer_query_doc"), ("zfuse", "tfidf_word_char"),
          ("bm25", "tfidf_word_char"), ("rrf", "tfidf_word_char")]


def zfuse(sa, sb, pool=100):
    ta, tb = np.argsort(-sa, kind="stable")[:pool], np.argsort(-sb, kind="stable")[:pool]
    cand = np.union1d(ta, tb)
    a, b = sa[cand], sb[cand]
    f = (a - a.mean()) / (a.std() + 1e-9) + (b - b.mean()) / (b.std() + 1e-9)
    out = np.full(len(sa), -np.inf)
    out[cand] = f
    return out


def rrf(sa, sb, k=60, pool=100):
    out = np.zeros(len(sa))
    for s in (sa, sb):
        top = np.argsort(-s, kind="stable")[:pool]
        out[top] += 1.0 / (k + np.arange(1, len(top) + 1))
    return out


def per_query(s, qi, rel):
    s = np.asarray(s, dtype=np.float64).ravel().copy()
    s[qi] = -np.inf
    order = np.argsort(-s, kind="stable")
    r10 = len(set(order[:10].tolist()) & rel) / len(rel)
    r50 = len(set(order[:50].tolist()) & rel) / len(rel)
    first = next(r for r, i in enumerate(order, 1) if i in rel)
    return r10, r50, 1.0 / first


def main():
    tj = json.load(open(DATA / "memories" / "texts.json"))
    ids, texts = tj["ids"], tj["texts"]
    assert not tj["missing"] and not tj["drift"], (len(tj["missing"]), len(tj["drift"]))
    links = json.load(open(DATA / "memories" / "links.json"))
    pos = {m: i for i, m in enumerate(ids)}
    rel_of = {}
    for q, t in links["pairs"]:
        rel_of.setdefault(pos[q], set()).add(pos[t])
    qidx = sorted(rel_of)
    rels = [rel_of[q] for q in qidx]
    n = len(ids)
    print(f"{n} memories, {len(qidx)} queries, {sum(len(r) for r in rels)} pairs", flush=True)

    model = load_shimmer()
    from common import shimmer_scores
    qtexts = [texts[i] for i in qidx]
    S_qd, D, Q, timing, nz = shimmer_scores(model, texts, qtexts, repeats=3)
    Dq = D[qidx]
    S_dd = (Dq @ D.T).toarray()
    S_bm, _ = bm25_scores(texts, qtexts, stopwords="en", k1=0.9, b=0.4)
    vw = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=2)
    vc = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, min_df=2)
    X = normalize(hstack([vw.fit_transform(texts), vc.fit_transform(texts)]).tocsr())
    S_tf = (X[qidx] @ X.T).toarray()
    per = {a: [] for a in ARMS}
    for j, (qi, rel) in enumerate(zip(qidx, rels)):
        sq, sd, sb, st = (S_qd[j].astype(np.float64), S_dd[j].astype(np.float64), S_bm[j].astype(np.float64), S_tf[j])
        sq_m, sb_m = sq.copy(), sb.copy()
        sq_m[qi] = sb_m[qi] = -np.inf
        # fuse over the query-masked rows so the query itself never enters a candidate set
        sq_f, sb_f = np.where(np.isfinite(sq_m), sq_m, sq.min() - 1), np.where(np.isfinite(sb_m), sb_m, sb.min() - 1)
        arms = {"shimmer_query_doc": sq, "shimmer_doc_doc": sd, "bm25": sb, "tfidf_word_char": st,
                "zfuse": zfuse(sq_f, sb_f), "rrf": rrf(sq_f, sb_f)}
        for a in ARMS:
            per[a].append(per_query(arms[a], qi, rel))
    per = {a: np.array(v) for a, v in per.items()}
    idx = boot_idx(len(qidx))
    rec = json.load(open(REC))
    out = {"config": {
        "corpus": "3,457 pinned memories of sparseup-tag-probe/fixture.json; texts re-fetched from the live store, sha256 drift 0",
        "queries": "fixture memories whose live `refs` cite other fixture memories (string ids, dict ids, nested items); relevant = cited ids",
        "metrics": "recall@10, recall@50 (|top-k and rel|/|rel|), MRR over the full ranking; own column masked (sparseup-tag-probe/retrieval.py)",
        "arms": {"shimmer_query_doc": "encode_query(memory text) @ encode_document(corpus)", "shimmer_doc_doc": "encode_document on both sides",
                 "bm25": "bm25s lucene k1=0.9 b=0.4 stemmed, stopwords removed; query = memory text",
                 "tfidf_word_char": "retrieval.py's recipe: word 1-2gram + char_wb 3-5gram TF-IDF, sublinear tf, min_df=2, cosine",
                 "zfuse": "z(bm25)+z(shimmer_query_doc) over the union of each arm's top-100; docs outside rank below", "rrf": "RRF k=60 over each arm's top-100"},
        "seed": SEED, "n_boot": N_BOOT,
        "caveat": "pairs rebuilt from the live store's refs differ from the pinned links.json behind the recorded numbers (see n_queries/n_pairs below vs recorded)",
    }, "n_memories": n, "n_queries": len(qidx), "n_pairs": int(sum(len(r) for r in rels)),
        "recorded_n_queries": rec["n_queries"], "recorded_n_pairs": rec["n_relevant_pairs"],
        "shimmer_nnz": nz, "shimmer_timing": timing,
        "arms": {a: {"recall@10": r4(per[a][:, 0].mean()), "recall@50": r4(per[a][:, 1].mean()), "mrr": r4(per[a][:, 2].mean())} for a in ARMS},
        "deltas": {f"{x}-{y}": {m: {k: r4(v) for k, v in paired_ci(per[x][:, i] - per[y][:, i], idx).items()}
                                for i, m in enumerate(["recall@10", "recall@50", "mrr"])} for x, y in DELTAS},
        "recorded": {"path": REC, "arms": {k: {m: r4(v[m]) for m in ("recall@10", "recall@50", "mrr")} for k, v in rec["metrics"].items()
                                           if k in ("tag-binary", "gte-small", "tfidf word+char", "sparseup doc-doc", "sparseup query-doc", "rrf(tfidf, gte)")}}}
    for a in ARMS:
        print(a, out["arms"][a], flush=True)
    dump(out, "memories.json")


if __name__ == "__main__":
    main()
