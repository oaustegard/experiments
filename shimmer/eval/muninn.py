"""Suite 2: shimmer on Muninn's blog queries, scored as muninn-search-ettin/run/eval.py scores them.

    python3 -I eval/muninn.py          (writes results/muninn.json)

eval.py's aggregation, reproduced: rank chunks, keep the top 40, collapse to posts in first-seen order, and
the query's target is the post of its source chunk. post_hit@1/@5 = target in the top 1/5 posts;
post_mrr@10 = 1/rank, 0 below rank 10 or absent. Lexical arms drop chunks scoring <= 0, as eval.py's
`_bm25_search` does. Two corpora: the 2026-11-05 site (pages published by then, minus the post that describes
this experiment: 180 pages, as results/index.json records) and the current checkout (206 pages).
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (
    N_BOOT,
    SEED,
    bm25_scores,
    boot_idx,
    dump,
    load_shimmer,
    paired_ci,
    r4,
    shimmer_scores,
)
from muninn_corpus import page_dates, walk_corpus

ETTIN = Path("/home/user/experiments/muninn-search-ettin")
QSETS = {"free": "queries.json", "reworded": "queries_hard.json"}
CUT = "2026-11-05"
EXCLUDE_POST = "blog/search-without-an-embedding-api"  # published 2026-11-05 15:52, after the index build
ARMS = ["shimmer", "bm25", "bm25_remax_style", "zfuse", "rrf"]
DELTAS = [("shimmer", "bm25"), ("zfuse", "bm25"), ("rrf", "bm25"), ("zfuse", "shimmer"), ("rrf", "shimmer")]
POOL, TOPK = 100, 40


def post(cid):
    return cid.rsplit("#", 1)[0]


def lex_top(sc, n):
    o = np.argsort(-sc, kind="stable")[:n]
    return o[sc[o] > 0]


def zfuse(sa, sb, ta, tb):
    cand = np.union1d(ta, tb)
    a, b = sa[cand].astype(np.float64), sb[cand].astype(np.float64)
    f = (a - a.mean()) / (a.std() + 1e-9) + (b - b.mean()) / (b.std() + 1e-9)
    return cand[np.lexsort((cand, -f))]


def rrf(ta, tb, k=60):
    sc = {}
    for lst in (ta, tb):
        for r, d in enumerate(lst, start=1):
            sc[int(d)] = sc.get(int(d), 0.0) + 1.0 / (k + r)
    cand = np.fromiter(sc.keys(), dtype=np.int64)
    f = np.fromiter(sc.values(), dtype=np.float64)
    return cand[np.lexsort((cand, -f))]


def score_posts(ranked_chunks, cids, target):
    ps = []
    for i in ranked_chunks[:TOPK]:
        p = post(cids[int(i)])
        if p not in ps:
            ps.append(p)
    rank = ps.index(target) + 1 if target in ps else None
    return (float(rank == 1), float(bool(rank and rank <= 5)), 1.0 / rank if rank and rank <= 10 else 0.0)


def run_corpus(label, chunks, model):
    cids = [c.id for c in chunks]
    texts = [c.text for c in chunks]
    out = {"n_chunks": len(chunks), "n_posts": len({post(c) for c in cids}), "queries": {}}
    allq = {k: json.load(open(ETTIN / "data" / f)) for k, f in QSETS.items()}
    qtext = [q["query"] for k in QSETS for q in allq[k]]
    S_sh, D, Q, timing, nz = shimmer_scores(model, texts, qtext, repeats=3)
    S_bm, _ = bm25_scores(texts, qtext, stopwords="en", k1=0.9, b=0.4)
    S_rm, _ = bm25_scores(texts, qtext, stopwords=None, k1=1.5, b=0.75, stem=False)
    out["shimmer_nnz"], out["shimmer_timing"] = nz, timing
    off = 0
    perq_all = {}
    for k in QSETS:
        Qs = allq[k]
        n = len(Qs)
        per = {a: np.zeros((n, 3)) for a in ARMS}
        for j, q in enumerate(Qs):
            tgt = post(q["chunk_id"])
            sb, ss, sr = S_bm[off + j], S_sh[off + j], S_rm[off + j]
            tb, ts, tr = lex_top(sb, POOL), lex_top(ss, POOL), lex_top(sr, POOL)
            ranked = {"shimmer": ts, "bm25": tb, "bm25_remax_style": tr,
                      "zfuse": zfuse(sb, ss, tb, ts) if len(tb) and len(ts) else (ts if len(ts) else tb),
                      "rrf": rrf(tb, ts)}
            for a in ARMS:
                per[a][j] = score_posts(ranked[a], cids, tgt)
        off += n
        res = {a: {"post_hit@1": r4(per[a][:, 0].mean()), "post_hit@5": r4(per[a][:, 1].mean()),
                   "post_mrr@10": r4(per[a][:, 2].mean()), "n": n} for a in ARMS}
        idx = boot_idx(n)
        deltas = {}
        for x, y in DELTAS:
            deltas[f"{x}-{y}"] = {m: {kk: r4(v) for kk, v in paired_ci(per[x][:, i] - per[y][:, i], idx).items()}
                                  for i, m in enumerate(["post_hit@1", "post_hit@5", "post_mrr@10"])}
        sh5, bm5 = per["shimmer"][:, 1] > 0, per["bm25"][:, 1] > 0
        overlap = {"both": int((sh5 & bm5).sum()), "shimmer_only": int((sh5 & ~bm5).sum()),
                   "bm25_only": int((~sh5 & bm5).sum()), "neither": int((~sh5 & ~bm5).sum()),
                   "zfuse_hits_of_either": int(((per["zfuse"][:, 1] > 0) & (sh5 | bm5)).sum()), "either": int((sh5 | bm5).sum())}
        out["queries"][k] = {"file": QSETS[k], "arms": res, "deltas": deltas, "hit@5_overlap_shimmer_vs_bm25": overlap}
        perq_all[k] = per
        print(label, k, json.dumps({a: (res[a]["post_hit@5"], res[a]["post_mrr@10"]) for a in ARMS}), flush=True)
    return out


def main():
    model = load_shimmer()
    all_chunks = list(walk_corpus())
    dates = page_dates()
    asof = [c for c in all_chunks if post(c.id) != EXCLUDE_POST and (dates[post(c.id)] is None or dates[post(c.id)][:10] <= CUT)]
    out = {"config": {
        "aggregation": "muninn-search-ettin/run/eval.py: top 40 chunks -> posts in first-seen order; post_hit@1/@5, post_mrr@10 (0 below rank 10)",
        "chunking": "muninn.austegard.com/scripts/build_muninn_kb.py walk_corpus + remax_kb default_chunker(target_chars=500), min 60 chars (muninn_corpus.py)",
        "corpus_primary": f"asof_{CUT}: pages with article:published_time <= {CUT} (or none), minus {EXCLUDE_POST} (published after the index build)",
        "corpus_secondary": "current: every page in the 2026-12-07 sparse checkout",
        "arms": {
            "shimmer": "model2vec 0.12.1 minishlab/shimmer on chunk text, chunks scoring <= 0 dropped",
            "bm25": "bm25s lucene k1=0.9 b=0.4, PyStemmer english, stopwords removed (the arm used in beir.json)",
            "bm25_remax_style": "bm25s lucene k1=1.5 b=0.75, no stemmer, stopwords kept: remax_kb's own BM25 recipe (pack_v2._build_bm25), the reproduction check",
            "zfuse": f"z(bm25)+z(shimmer) over the union of each arm's top-{POOL} chunks, z over that union; bm25 = the stemmed k1=0.9 arm",
            "rrf": f"RRF k=60 over each arm's top-{POOL} chunks; bm25 = the stemmed k1=0.9 arm"},
        "seed": SEED, "n_boot": N_BOOT,
        "pages_dropped_for_asof": sorted({post(c.id) for c in all_chunks} - {post(c.id) for c in asof}),
    }, "corpora": {}, "recorded": {}}
    out["corpora"][f"asof_{CUT}"] = run_corpus("asof", asof, model)
    out["corpora"]["current"] = run_corpus("current", all_chunks, model)
    # recorded numbers from muninn-search-ettin, copied with their paths
    w = json.load(open(ETTIN / "results" / "worker.json"))
    e1, e2 = json.load(open(ETTIN / "results" / "ettin.json")), json.load(open(ETTIN / "results" / "ettin_hard.json"))
    out["recorded"] = {
        "worker.json": {"path": str(ETTIN / "results/worker.json"),
                        "free": {"bm25_a0.0": w["queries.json:bm25 (a0.0)"], "ettin_hybrid_a0.7": w["queries.json:a0.7"]},
                        "reworded": {"bm25_a0.0": w["queries_hard.json:bm25 (a0.0)"], "ettin_hybrid_a0.7": w["queries_hard.json:a0.7"]}},
        "eval.py outputs (ettin.json, ettin_hard.json)": {
            "path": [str(ETTIN / "results/ettin.json"), str(ETTIN / "results/ettin_hard.json")],
            "free": e1, "reworded": e2},
    }
    # reproduction check: my remax-style BM25 vs the recorded eval.py bm25 arm
    rc = {}
    for k, rec in (("free", e1["bm25"]), ("reworded", e2["bm25"])):
        mine = out["corpora"][f"asof_{CUT}"]["queries"][k]["arms"]["bm25_remax_style"]
        cur = out["corpora"]["current"]["queries"][k]["arms"]["bm25_remax_style"]
        rc[k] = {"recorded_eval_py_bm25": {m: rec[m] for m in ("post_hit@1", "post_hit@5", "post_mrr@10")},
                 "rebuilt_asof": {m: mine[m] for m in ("post_hit@1", "post_hit@5", "post_mrr@10")},
                 "rebuilt_current": {m: cur[m] for m in ("post_hit@1", "post_hit@5", "post_mrr@10")}}
    out["reproduction_check"] = rc
    dump(out, "muninn.json")


if __name__ == "__main__":
    main()
