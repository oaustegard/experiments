"""Shared harness: BEIR loading, tokenization, sparse BM25, nDCG@10 (pytrec_eval).

No neural inference anywhere. Everything is sparse counts, corpus statistics
and linear algebra.
"""
from __future__ import annotations

import json
import os
import re
import zipfile
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np
import pytrec_eval
import scipy.sparse as sp
import Stemmer

HERE = Path(__file__).resolve().parent
DATA = Path(os.environ.get("BEIR_DATA", HERE / "data"))
URL = "https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/{}.zip"

STOP = set("""a about above after again against all am an and any are aren't as at be because been
before being below between both but by can can't cannot could couldn't did didn't do does doesn't
doing don't down during each few for from further had hadn't has hasn't have haven't having he he'd
he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is
isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other
ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such
than that that's the their theirs them themselves then there there's these they they'd they'll
they're they've this those through to too under until up very was wasn't we we'd we'll we're we've
were weren't what what's when when's where where's which while who who's whom why why's with won't
would wouldn't you you'd you'll you're you've your yours yourself yourselves""".split())

_stemmer = Stemmer.Stemmer("english")
_tok_re = re.compile(r"[a-z0-9]+(?:[-'][a-z0-9]+)*")


def fetch(name: str) -> Path:
    d = DATA / name
    if not (d / "corpus.jsonl").exists():
        DATA.mkdir(parents=True, exist_ok=True)
        z = DATA / f"{name}.zip"
        urllib.request.urlretrieve(URL.format(name), z)
        zipfile.ZipFile(z).extractall(DATA)
        z.unlink()
    return d


def load(name: str):
    d = fetch(name)
    corpus = [json.loads(l) for l in open(d / "corpus.jsonl")]
    queries = {q["_id"]: q["text"] for q in map(json.loads, open(d / "queries.jsonl"))}
    qrels = {}
    for split in ("train", "dev", "test"):
        p = d / "qrels" / f"{split}.tsv"
        if not p.exists():
            continue
        r = defaultdict(dict)
        for i, line in enumerate(open(p)):
            if i == 0:
                continue
            qid, did, s = line.rstrip("\n").split("\t")
            r[qid][did] = int(s)
        qrels[split] = dict(r)
    return corpus, queries, qrels


def words(text: str) -> list[str]:
    return _tok_re.findall(text.lower().replace("’", "'"))


def tokenize(text: str, stem=True, stop=True) -> list[str]:
    w = words(text)
    if stop:
        w = [t for t in w if t not in STOP]
    w = [t.split("'")[0] if "'" in t else t for t in w]
    w = [t for t in w if t]
    return _stemmer.stemWords(w) if stem else w


GREEK = {"α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "epsilon", "κ": "kappa",
         "λ": "lambda", "μ": "mu", "σ": "sigma", "τ": "tau", "ω": "omega", "θ": "theta",
         "ζ": "zeta", "η": "eta", "ι": "iota", "ν": "nu", "ξ": "xi", "π": "pi", "ρ": "rho",
         "φ": "phi", "χ": "chi", "ψ": "psi"}
_bio_re = re.compile(r"[a-z0-9]+(?:[-/][a-z0-9]+)*")


def bio_tokenize(text: str) -> list[str]:
    """Biomedical variant: Greek letters spelled out, IL-6 -> il6 + il + 6, il6 -> il6 + il + 6."""
    import unicodedata
    for g, n in GREEK.items():
        text = text.replace(g, f" {n} ").replace(g.upper(), f" {n} ")
    text = unicodedata.normalize("NFKD", text).lower()
    out = []
    for w in _bio_re.findall(text):
        parts = re.split(r"[-/]", w)
        if len(parts) > 1:
            out.append("".join(parts))
            out.extend(p for p in parts if p not in STOP)
        elif w not in STOP:
            out.append(w)
        m = re.fullmatch(r"([a-z]+)(\d+)", w)
        if m:
            out.extend([m.group(1), m.group(2)])
    return _stemmer.stemWords(out)


class Vocab:
    def __init__(self):
        self.idx: dict[str, int] = {}

    def ids(self, toks, grow=True):
        out = []
        for t in toks:
            i = self.idx.get(t)
            if i is None and grow:
                i = self.idx[t] = len(self.idx)
            if i is not None:
                out.append(i)
        return out


def count_matrix(token_lists, vocab: Vocab, grow=True) -> sp.csr_matrix:
    rows, cols = [], []
    for r, toks in enumerate(token_lists):
        ids = vocab.ids(toks, grow)
        rows.extend([r] * len(ids))
        cols.extend(ids)
    m = sp.csr_matrix((np.ones(len(rows), np.float32), (rows, cols)),
                      shape=(len(token_lists), len(vocab.idx)))
    m.sum_duplicates()
    return m


def pad(m: sp.csr_matrix, ncols: int) -> sp.csr_matrix:
    if m.shape[1] == ncols:
        return m
    m = m.tocsr().copy()
    m.resize((m.shape[0], ncols))
    return m


class BM25:
    """Lucene-style BM25 over a doc-term count matrix. score = Q_bin @ W.T"""

    def __init__(self, counts: sp.csr_matrix, k1=0.9, b=0.4):
        self.N = counts.shape[0]
        df = np.asarray((counts > 0).sum(0)).ravel()
        self.idf = np.log(1 + (self.N - df + 0.5) / (df + 0.5)).astype(np.float32)
        dl = np.asarray(counts.sum(1)).ravel()
        avg = dl.mean()
        c = counts.tocoo()
        denom = c.data + k1 * (1 - b + b * dl[c.row] / avg)
        w = c.data * (k1 + 1) / denom * self.idf[c.col]
        self.W = sp.csr_matrix((w.astype(np.float32), (c.row, c.col)), shape=counts.shape)

    def score(self, qcounts: sp.csr_matrix, binary=True) -> np.ndarray:
        q = pad(qcounts, self.W.shape[1])
        if binary:
            q = q.copy()
            q.data[:] = 1
        return np.asarray((q @ self.W.T).todense(), dtype=np.float64)


def run_from_scores(S: np.ndarray, qids, dids, k=100, exclude=None) -> dict:
    """Top-k run dict. exclude: {qid: set(doc ids)} to drop (e.g. the query itself)."""
    run = {}
    k = min(k, S.shape[1])
    for i, q in enumerate(qids):
        s = S[i]
        top = np.argpartition(-s, k - 1)[:k] if k < len(s) else np.arange(len(s))
        top = top[np.argsort(-s[top], kind="stable")]
        ex = exclude.get(q, ()) if exclude else ()
        run[q] = {dids[j]: float(s[j]) for j in top if dids[j] not in ex}
    return run


def ndcg10(run: dict, qrels: dict, per_query=False, ignore_identical=True):
    """BEIR protocol: pytrec_eval ndcg_cut.10, drop doc==query ids, 0-100 scale."""
    run = {q: {d: s for d, s in r.items() if not (ignore_identical and d == q)}
           for q, r in run.items() if q in qrels}
    for q in qrels:
        run.setdefault(q, {})
    ev = pytrec_eval.RelevanceEvaluator(qrels, {"ndcg_cut.10"})
    res = ev.evaluate(run)
    pq = {q: 100 * v["ndcg_cut_10"] for q, v in res.items()}
    mean = float(np.mean([pq[q] for q in qrels]))
    return (mean, pq) if per_query else mean


def split_half(qids, salt="h"):
    """Deterministic 50/50 split by hashing query ids (used where no dev split exists)."""
    import hashlib
    a, b = [], []
    for q in qids:
        (a if int(hashlib.md5((salt + q).encode()).hexdigest(), 16) % 2 == 0 else b).append(q)
    return a, b


def paired_bootstrap(a: dict, b: dict, n=10000, seed=0):
    qs = sorted(set(a) & set(b))
    d = np.array([a[q] - b[q] for q in qs])
    rng = np.random.default_rng(seed)
    bs = d[rng.integers(0, len(d), (n, len(d)))].mean(1)
    return float(d.mean()), float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))


def save_json(obj, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=1))
    tmp.replace(path)
