"""Shared pieces for the domain-msd arms: fixture, alias rewriter, model builders, scoring.

Everything imports from here; nothing writes outside results/. Paths are absolute to the sibling experiments.
"""
from __future__ import annotations

import csv, json, re, sys, time
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix, lil_matrix, diags

HERE = Path(__file__).resolve().parent
EVAL = HERE.parent / "eval"
FIX = Path("/home/user/experiments/sparseup-v2-msd-probe/tag-vector")
sys.path[:0] = [str(EVAL), str(HERE / "vb" / "tv"), "/home/user/experiments/sparseup-v2-msd-vocab"]
from common import DATA, boot_idx, paired_ci, r4, bm25_scores, load_shimmer  # noqa: E402
from tagger import catalog_surfaces, _ascii, load_hgnc  # noqa: E402
from msd_vocab import SpanTagger  # noqa: E402

K, TIE_SEED = 10, 20261125
FORMS = ("catalog", "symbol", "mesh")
RESULTS = HERE / "results"; RESULTS.mkdir(exist_ok=True)


def load_fixture():
    pm = json.load(open(DATA / "msd" / "pubmed.json"))
    pmids, labels = [], []
    for line in open(FIX / "data" / "fixture_labels.tsv"):
        if not line.strip():
            continue
        p, _, lab = line.rstrip("\n").partition("\t")
        pmids.append(p); labels.append({int(x) for x in lab.split(",") if x})
    order = sorted(range(len(pmids)), key=lambda i: int(pmids[i]))
    pmids, labels = [pmids[i] for i in order], [labels[i] for i in order]
    texts = [(pm[p]["title"] + " " + pm[p]["abstract"]).strip() for p in pmids]
    concepts = list(csv.DictReader(open(FIX / "data" / "concepts.tsv"), delimiter="\t"))
    queries = []
    for c in concepts:
        idx = int(c["idx"])
        rel = {i for i, lab in enumerate(labels) if idx in lab}
        if not rel:
            continue
        forms = {"catalog": c["catalog"], "symbol": c["symbol"], "mesh": c["mesh"]}
        for f in FORMS:
            if forms[f]:
                queries.append({"idx": idx, "form": f, "text": forms[f], "rel": rel, "split": c["split"]})
    return texts, queries


def vocab():
    return json.load(open(HERE / "vb" / "tv" / "data" / "vocab.json"))


def canonical(c):
    """ASCII (Greek spelled) first '/' part of the catalog name without its parenthetical."""
    base = re.sub(r"\s*\([^)]*\)\s*", " ", c["catalog_names"][0]).strip() or c["catalog_names"][0]
    return _ascii(base.split("/")[0].strip())


class Rewriter:
    def __init__(self, repl: dict[str, str]):
        v = vocab()
        self.sp = SpanTagger(v["alias"], v["block"], v["case_free"]); self.repl = repl

    def __call__(self, text):
        out, last = [], 0
        for s, e, cid in self.sp.spans(text):
            out.append(text[last:s]); out.append(" " + self.repl[cid] + " "); last = e
        out.append(text[last:])
        return "".join(out)


def concept_ids():
    return list(vocab()["concepts"])


def token_names(n=None):
    return [f"msdc{k:04d}" for k in range(n or len(concept_ids()))]


def extend_tokenizer(tok, new_words):
    from tokenizers import Tokenizer
    j = json.loads(tok.to_str()); vv = j["model"]["vocab"]; n0 = len(vv)
    for i, w in enumerate(new_words):
        assert w not in vv; vv[w] = n0 + i
    return Tokenizer.from_str(json.dumps(j))


def make_model(C, tok, like):
    from model2vec.sparse import SparseStaticModel
    return SparseStaticModel(vectors=C, tokenizer=tok, k1=like.k1, norm_coefficient=like.norm_coefficient,
                             length_exponent=like.length_exponent, max_length=2048)


def closed_form(E, n_nb=15, min_sim=0.4, block=2000):
    """Shimmer's closed form from a static table E (V x d): see probe/p14.py, p17.py."""
    E = np.asarray(E, dtype=np.float32); V = len(E)
    norms = np.linalg.norm(E, axis=1); U = E / np.maximum(norms, 1e-12)[:, None]; d = norms / np.median(norms)
    rows, cols, vals = [np.arange(V)], [np.arange(V)], [d]
    for a in range(0, V, block):
        S = U[a:a + block] @ U.T; S[np.arange(S.shape[0]), np.arange(a, a + S.shape[0])] = -1
        ti = np.argpartition(S, -n_nb, axis=1)[:, -n_nb:]; ts = np.take_along_axis(S, ti, 1)
        m = ts >= min_sim; r = np.repeat(np.arange(a, a + S.shape[0]), n_nb).reshape(-1, n_nb)[m]
        rows.append(r); cols.append(ti[m]); vals.append(((ts[m] - min_sim) / (1 - min_sim)) * d[r])
    return csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(V, V), dtype=np.float32)


# ---------------------------------------------------------------- scoring
def per_query(S, queries, N):
    tie = np.random.default_rng(TIE_SEED).permutation(N).astype(float) * 1e-9
    out = []
    for j, q in enumerate(queries):
        s = S[j].astype(np.float64) + tie; order = np.argsort(-s, kind="stable"); rel = q["rel"]
        hits = sum(1 for i in order[:K] if i in rel); first = next(r for r, i in enumerate(order, 1) if i in rel)
        out.append((hits / min(len(rel), K), 1.0 / first))
    return np.array(out)


def encode_scores(model, dtexts, qtexts):
    D = model.encode_document(list(dtexts)); Q = model.encode_query(list(qtexts))
    return (Q @ D.T).toarray().astype(np.float32), D


def zfuse(sa, sb, wb=1.0, pool=100):
    cand = np.union1d(np.argsort(-sa, kind="stable")[:pool], np.argsort(-sb, kind="stable")[:pool])
    a, b = sa[cand], sb[cand]
    f = (a - a.mean()) / (a.std() + 1e-9) + wb * (b - b.mean()) / (b.std() + 1e-9)
    out = np.full(len(sa), -np.inf); out[cand] = f
    return out


def fuse_matrix(Sa, Sb, wb=1.0):
    return np.stack([zfuse(Sa[i].astype(np.float64), Sb[i].astype(np.float64), wb) for i in range(len(Sa))])


def summarize(per, queries, base=None, n_boot_seed=0):
    """per: (nq,2) array. Returns by-form dict with r10, mrr and paired CI vs base (same shape) if given."""
    forms = np.array([q["form"] for q in queries]); out = {}
    for form in (*FORMS, "all"):
        m = np.ones(len(queries), bool) if form == "all" else forms == form
        e = {"n": int(m.sum()), "r10": r4(per[m, 0].mean()), "mrr": r4(per[m, 1].mean())}
        if base is not None:
            idx = boot_idx(int(m.sum()))
            for i, met in enumerate(("r10", "mrr")):
                e["d_" + met] = {k: r4(v) for k, v in paired_ci(per[m, i] - base[m, i], idx).items()}
        out[form] = e
    return out
