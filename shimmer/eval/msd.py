"""Suite 3a: the MSD tag-vector fixture (PubMed abstracts about catalog analytes), shimmer vs the recorded arms.

    python3 -I eval/fetch_msd.py ; python3 -I eval/msd.py     (writes results/msd.json)

Fixture: the 1,241 PMIDs of sparseup-v2-msd-probe/tag-vector/data/fixture_labels.tsv with title + abstract re-fetched
from PubMed (fetch_msd.py), concepts and splits from data/concepts.tsv, relevance from the labels file. Test split:
91 concepts, 260 queries (catalog name, HGNC symbol, MeSH heading). Metrics as evaluate.py: R@10 = hits in top 10 /
min(n_rel, 10), MRR over the full ranking, ties broken by evaluate.py's seeded permutation. The recorded arms
(tag_jaccard, bm25 = rank_bm25 Okapi, tfidf_wc, sparseup_fp32) are read per query from results/sparseup_test.json.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np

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
    shimmer_scores,
)

FIX = Path("/home/user/experiments/sparseup-v2-msd-probe/tag-vector")
REC = FIX / "results" / "sparseup_test.json"
K, TIE_SEED = 10, 20261125
FORMS = ("catalog", "symbol", "mesh")
RECORDED = ["tag_jaccard", "bm25", "tfidf_wc", "sparseup_fp32"]
MY = ["shimmer", "bm25_bm25s", "zfuse", "rrf"]
DELTAS = [("shimmer", "bm25"), ("shimmer", "tfidf_wc"), ("shimmer", "tag_jaccard"), ("shimmer", "sparseup_fp32"),
          ("shimmer", "bm25_bm25s"), ("zfuse", "bm25_bm25s"), ("rrf", "bm25_bm25s"), ("zfuse", "shimmer")]


def metrics(s, rel):
    order = np.argsort(-s, kind="stable")
    hits = sum(1 for i in order[:K] if i in rel)
    first = next(r for r, i in enumerate(order, 1) if i in rel)
    return hits / min(len(rel), K), 1.0 / first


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


def main():
    pm = json.load(open(DATA / "msd" / "pubmed.json"))
    pmids, labels = [], []
    for line in open(FIX / "data" / "fixture_labels.tsv"):
        if not line.strip():
            continue
        p, _, lab = line.rstrip("\n").partition("\t")
        pmids.append(p)
        labels.append({int(x) for x in lab.split(",") if x})
    order = sorted(range(len(pmids)), key=lambda i: int(pmids[i]))  # fixture.json sorts docs by int(pmid)
    pmids, labels = [pmids[i] for i in order], [labels[i] for i in order]
    texts = [(pm[p]["title"] + " " + pm[p]["abstract"]).strip() for p in pmids]
    N = len(texts)
    short = sum(1 for p in pmids if len(pm[p]["abstract"]) < 200)
    concepts = list(csv.DictReader(open(FIX / "data" / "concepts.tsv"), delimiter="\t"))
    queries = []
    for c in concepts:
        if c["split"] != "test":
            continue
        idx = int(c["idx"])
        rel = {i for i, lab in enumerate(labels) if idx in lab}
        if not rel:
            continue
        forms = {"catalog": c["catalog"], "symbol": c["symbol"], "mesh": c["mesh"]}
        for f in FORMS:
            if forms[f]:
                queries.append({"idx": idx, "form": f, "text": forms[f], "rel": rel})
    rec = json.load(open(REC))
    rows = rec["rows"]
    assert len(rows) == len(queries) == 260, (len(rows), len(queries))
    mismatch = [i for i, (r, q) in enumerate(zip(rows, queries)) if (r["form"], r["text"], r["n_rel"]) != (q["form"], q["text"], len(q["rel"]))]
    print("docs", N, "queries", len(queries), "row mismatches vs recorded:", len(mismatch), "short abstracts:", short, flush=True)
    assert not mismatch, mismatch[:5]

    model = load_shimmer()
    qtext = [q["text"] for q in queries]
    S_sh, D, Q, timing, nz = shimmer_scores(model, texts, qtext, repeats=3)
    S_bm, _ = bm25_scores(texts, qtext, stopwords="en", k1=0.9, b=0.4)
    tie = np.random.default_rng(TIE_SEED).permutation(N).astype(float) * 1e-9
    per = {a: [] for a in MY}
    for j, q in enumerate(queries):
        sh, bm = S_sh[j].astype(np.float64) + tie, S_bm[j].astype(np.float64) + tie
        arms = {"shimmer": sh, "bm25_bm25s": bm, "zfuse": zfuse(sh, bm) + tie, "rrf": rrf(sh, bm) + tie}
        for a in MY:
            per[a].append(metrics(arms[a], q["rel"]))
    per = {a: np.array(v) for a, v in per.items()}  # (nq, 2): r10, mrr
    for a in RECORDED:
        per[a] = np.array([[r[a]["r10"], r[a]["mrr"]] for r in rows])
    forms = np.array([q["form"] for q in queries])
    out = {"config": {
        "fixture": "1,241 PMIDs of data/fixture_labels.tsv re-fetched from PubMed E-utilities efetch (title + ' ' + abstract, structured abstract sections joined by spaces)",
        "queries": "test split, 91 concepts: catalog name, HGNC symbol where present, MeSH heading; 260 queries, text/n_rel verified row by row against results/sparseup_test.json",
        "metrics": "R@10 = hits in top 10 / min(n_rel, 10); MRR over the full ranking (evaluate.py); ties by evaluate.py's seeded permutation",
        "recorded_arms": f"{REC} rows: tag_jaccard, bm25 (rank_bm25 Okapi), tfidf_wc, sparseup_fp32",
        "my_arms": {"shimmer": "model2vec shimmer", "bm25_bm25s": "bm25s lucene k1=0.9 b=0.4 stemmed, stopwords removed (suite 1's BM25)",
                    "zfuse": "z(bm25_bm25s)+z(shimmer) over the union of each arm's top-100 docs; docs outside the union rank below it",
                    "rrf": "RRF k=60 over each arm's top-100 docs"},
        "seed": SEED, "n_boot": N_BOOT, "docs_with_abstract_under_200_chars": short,
    }, "n_docs": N, "shimmer_nnz": nz, "shimmer_timing": timing, "by_form": {}}
    for form in (*FORMS, "all"):
        m = np.ones(len(queries), bool) if form == "all" else forms == form
        n = int(m.sum())
        idx = boot_idx(n)
        entry = {"n_queries": n, "arms": {a: {"r10": r4(per[a][m, 0].mean()), "mrr": r4(per[a][m, 1].mean())} for a in (*RECORDED, *MY)},
                 "deltas": {}}
        for x, y in DELTAS:
            entry["deltas"][f"{x}-{y}"] = {met: {k: r4(v) for k, v in paired_ci(per[x][m, i] - per[y][m, i], idx).items()}
                                           for i, met in enumerate(["r10", "mrr"])}
        entry["recorded_summary_means"] = {a: {"r10": rec["summary"][form][a]["r10"][0], "mrr": rec["summary"][form][a]["mrr"][0]} for a in RECORDED}
        out["by_form"][form] = entry
        print(form, n, json.dumps({a: entry["arms"][a]["r10"] for a in (*RECORDED, *MY)}), flush=True)
    out["recorded_source"] = str(REC)
    dump(out, "msd.json")


if __name__ == "__main__":
    main()
