"""Term vectors from a PubMed sample, with the same stems as `bio_tokenize`.

Two kinds, both truncated SVD:
  mesh  PPMI over term x MeSH-descriptor counts (a term's context is the set of
        subject headings of the abstracts it appears in), first component dropped.
  lsa   SVD of the abstract x term TF-IDF matrix; term vectors are V * sqrt(S).

Output: data/medline/vectors.npz with `vocab`, `df`, `n_docs`, `mesh`, `lsa`.
"""
from __future__ import annotations

import collections
import glob
import gzip
import json
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import scipy.sparse as sp
from sklearn.utils.extmath import randomized_svd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import DATA, bio_tokenize  # noqa: E402

OUT = DATA / "medline"
MIN_DF = 10
DIM = 200


def tok_file(path):
    docs, mesh = [], []
    with gzip.open(path, "rt") as f:
        for line in f:
            r = json.loads(line)
            docs.append(sorted(set(bio_tokenize(r["t"] + ". " + r["a"]))))
            mesh.append(r["m"])
    return docs, mesh


def ppmi(C: sp.csr_matrix, alpha=0.75) -> sp.csr_matrix:
    C = C.tocoo()
    total = C.data.sum()
    rs = np.asarray(C.sum(1)).ravel()
    cs = np.asarray(C.sum(0)).ravel() ** alpha
    cs = cs / cs.sum()
    pmi = np.log(C.data * 1.0 / total) - np.log(rs[C.row] / total) - np.log(cs[C.col])
    keep = pmi > 0
    return sp.csr_matrix((pmi[keep].astype(np.float32), (C.row[keep], C.col[keep])), shape=C.shape)


def main():
    t0 = time.time()
    files = sorted(glob.glob(str(OUT / "*.jsonl.gz")))
    with Pool(4) as p:
        parts = p.map(tok_file, files)
    docs = [d for ds, _ in parts for d in ds]
    mesh = [m for _, ms in parts for m in ms]
    print(f"{len(docs)} abstracts from {len(files)} files, tokenised in {time.time() - t0:.0f}s", flush=True)
    df = collections.Counter(t for d in docs for t in d)
    vocab = sorted(t for t, c in df.items() if c >= MIN_DF)
    vi = {t: i for i, t in enumerate(vocab)}
    mcount = collections.Counter(m for ms in mesh for m in ms)
    mvocab = sorted(m for m, c in mcount.items() if c >= 5)
    mi = {m: i for i, m in enumerate(mvocab)}
    rows, cols = [], []
    mrows, mcols = [], []
    for r, (d, ms) in enumerate(zip(docs, mesh)):
        ids = [vi[t] for t in d if t in vi]
        rows.extend([r] * len(ids))
        cols.extend(ids)
        mids = [mi[m] for m in ms if m in mi]
        mrows.extend([r] * len(mids))
        mcols.extend(mids)
    N, V = len(docs), len(vocab)
    X = sp.csr_matrix((np.ones(len(rows), np.float32), (rows, cols)), shape=(N, V))
    M = sp.csr_matrix((np.ones(len(mrows), np.float32), (mrows, mcols)), shape=(N, len(mvocab)))
    dfv = np.asarray(X.sum(0)).ravel()
    print(f"vocab {V}, MeSH {len(mvocab)}, nnz {X.nnz}, {time.time() - t0:.0f}s", flush=True)

    C = (X.T @ M).tocsr()
    P = ppmi(C)
    U, S, _ = randomized_svd(P, DIM + 1, n_iter=5, random_state=0)
    mesh_vec = (U[:, 1:] * np.sqrt(S[1:])).astype(np.float32)
    print(f"mesh vectors {mesh_vec.shape}, {time.time() - t0:.0f}s", flush=True)

    idf = np.log(N / dfv).astype(np.float32)
    Xt = X.multiply(idf[None, :]).tocsr()
    norms = np.sqrt(np.asarray(Xt.multiply(Xt).sum(1)).ravel()) + 1e-9
    Xt = sp.diags(1 / norms) @ Xt
    _, S2, VT = randomized_svd(Xt, DIM, n_iter=5, random_state=0)
    lsa_vec = (VT.T * np.sqrt(S2)).astype(np.float32)
    print(f"lsa vectors {lsa_vec.shape}, {time.time() - t0:.0f}s", flush=True)
    np.savez(OUT / "vectors.npz", vocab=np.array(vocab), df=dfv, n_docs=N, mesh=mesh_vec, lsa=lsa_vec)

    def nn(word, vec, k=8):
        if word not in vi:
            return []
        Vn = vec / (np.linalg.norm(vec, axis=1, keepdims=True) + 1e-9)
        s = Vn @ Vn[vi[word]]
        return [vocab[j] for j in np.argsort(-s)[1:k + 1]]
    for w in ("statin", "tumor", "il6", "apoptosi", "myocardi"):
        print(w, "| mesh:", nn(w, mesh_vec), "| lsa:", nn(w, lsa_vec), flush=True)


if __name__ == "__main__":
    main()
