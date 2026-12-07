"""Timing of shimmer encoding on FiQA (57,638 docs, 648 test queries): batch docs/s, batch and single-query encode latency,
single-query scoring against the whole index, next to bm25s indexing and per-query scoring.

    python3 -I eval/timing.py       (writes results/timing.json)

4 CPUs; the tokenizers batch call is multithreaded, the sparse matrix products are single-threaded.
"""
import os
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from beir import load
from common import bm25_scores, dump, load_shimmer, r4

dids, dtext, qids, qtext, qrel = load("fiqa")
m = load_shimmer()
res = {"dataset": "fiqa", "n_docs": len(dtext), "n_queries": len(qtext), "cpus": os.cpu_count(),
       "doc_chars_mean": r4(np.mean([len(t) for t in dtext]))}
t0 = time.perf_counter(); m.encode_query(qtext); res["first_query_batch_call_ms_cold"] = r4(1000 * (time.perf_counter() - t0))
t0 = time.perf_counter(); m.encode_document(dtext[:200]); res["first_doc_call_200_docs_ms_cold"] = r4(1000 * (time.perf_counter() - t0))
m.encode_document(dtext[:200])  # warm up
d_times = []
for _ in range(3):
    t0 = time.perf_counter(); D = m.encode_document(dtext); d_times.append(time.perf_counter() - t0)
res["doc_encode_s_runs"] = [r4(x) for x in d_times]
res["docs_per_s_best"] = r4(len(dtext) / min(d_times))
res["docs_per_s_median"] = r4(len(dtext) / float(np.median(d_times)))
q_times = []
for _ in range(5):
    t0 = time.perf_counter(); Q = m.encode_query(qtext); q_times.append(time.perf_counter() - t0)
res["query_batch_encode_s_best"] = r4(min(q_times))
res["queries_per_s_batch"] = r4(len(qtext) / min(q_times))
lat = []
for q in qtext:
    t0 = time.perf_counter(); m.encode_query([q]); lat.append(time.perf_counter() - t0)
res["single_query_encode_ms"] = {"median": r4(1000 * np.median(lat)), "p95": r4(1000 * np.percentile(lat, 95)), "max": r4(1000 * max(lat))}
DT = D.T.tocsr()  # postings by term: row t holds the (doc, impact) pairs of token t
n_docs = D.shape[0]
lat, lat_np = [], []
for i in range(Q.shape[0]):
    q = Q[i]
    t0 = time.perf_counter(); s = (q @ DT).toarray().ravel(); top = np.argpartition(-s, 10)[:10]; lat.append(time.perf_counter() - t0)
    t0 = time.perf_counter()
    acc = np.zeros(n_docs, dtype=np.float32)
    for t, w in zip(q.indices, q.data):
        a, b = DT.indptr[t], DT.indptr[t + 1]
        acc[DT.indices[a:b]] += w * DT.data[a:b]
    top2 = np.argpartition(-acc, 10)[:10]; lat_np.append(time.perf_counter() - t0)
    assert np.allclose(np.sort(s[top]), np.sort(acc[top2]), rtol=1e-4, atol=1e-6)
ms = lambda a: {"median": r4(1000 * np.median(a)), "p95": r4(1000 * np.percentile(a, 95)), "max": r4(1000 * max(a))}
res["single_query_score_top10_ms_scipy_spgemm"] = ms(lat)
res["single_query_score_top10_ms_numpy_postings"] = ms(lat_np)
res["query_nnz_mean"] = r4(np.diff(Q.indptr).mean())
res["single_query_encode_nnz_min"] = int(min(np.diff(Q.indptr)))
nnz = np.diff(D.indptr)
res["doc_nnz_mean"], res["doc_nnz_total"] = r4(nnz.mean()), int(nnz.sum())
res["index_bytes_estimate"] = {"note": "postings as (u32 doc id, u8 impact) per non-zero, no compression; an estimate, not a built index",
                               "bytes": int(nnz.sum() * 5)}
_, bt = bm25_scores(dtext, qtext, stopwords="en")
res["bm25s"] = bt
dump(res, "timing.json")
print(res)
