"""Shared code: the three test sets, the term matcher, the overlay model builder and scoring.

An overlay is {"concepts": [[surface, ...], ...], "edges": [[src, dst, weight], ...]}. Each concept gets one new
vocabulary row; a text that contains any of its surfaces gets the concept's token. Edge endpoints are a concept
number or "t:<stock token>"; an edge puts weight on dst in every document that contains src.
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix, csr_matrix

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DATA = HERE / "data"
RESULTS = HERE / "results"
OVERLAYS = HERE / "overlays"
sys.path.insert(0, str(ROOT / "shimmer" / "eval"))
from common import (  # noqa: F401
    bm25_scores,
    boot_idx,
    load_shimmer,
    metrics,
    paired_ci,
    r4,
    tie_key,
    topn,
)

SETS = ("msd", "scifact", "nfcorpus")
DEV_SPLIT = {"scifact": "train", "nfcorpus": "dev"}
MSD_FIX = ROOT / "sparseup-v2-msd-probe" / "tag-vector" / "data"
MSD_PUBMED = ROOT / "shimmer" / "eval" / "data" / "msd" / "pubmed.json"
TIE_SEED = 20261125

GREEK = dict(zip("αβγδεζηθικλμνξπρστφχψω", ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau", "phi", "chi", "psi", "omega"]))
WORD = re.compile(r"[A-Za-z0-9" + "".join(GREEK) + "".join(GREEK).upper() + r"]+")
MAX_WORDS = 6


# ------------------------------------------------------------------ data
def _beir_files(name):
    from huggingface_hub import hf_hub_download
    d = DATA / "beir" / name
    out = {}
    for repo, fn in [(f"BeIR/{name}", "corpus/corpus-00000-of-00001.parquet"), (f"BeIR/{name}", "queries/queries-00000-of-00001.parquet"),
                     (f"BeIR/{name}-qrels", "test.tsv"), (f"BeIR/{name}-qrels", DEV_SPLIT[name] + ".tsv")]:
        out[fn] = hf_hub_download(repo, fn, repo_type="dataset", local_dir=d / repo.split("/")[1])
    return out


def load_beir(name):
    """Documents as title + ' ' + text and the test and dev queries that have a positive label, as shimmer/eval/beir.py does."""
    import pandas as pd
    from beir import prep_qrels
    f = _beir_files(name)
    corpus = pd.read_parquet(f["corpus/corpus-00000-of-00001.parquet"])
    queries = pd.read_parquet(f["queries/queries-00000-of-00001.parquet"])
    qtext = dict(zip(queries["_id"].astype(str), queries["text"]))
    dids = corpus["_id"].astype(str).tolist()
    dtext = [((t or "") + " " + (x or "")).strip() for t, x in zip(corpus["title"], corpus["text"])]
    out = {"name": name, "metric": "ndcg10", "dids": dids, "docs": dtext, "tiekey": tie_key(dids)}
    for split, fn in (("test", "test.tsv"), ("dev", DEV_SPLIT[name] + ".tsv")):
        qr = pd.read_csv(f[fn], sep="\t")
        qrel = {}
        for q, c, s in zip(qr["query-id"].astype(str), qr["corpus-id"].astype(str), qr["score"].astype(int)):
            qrel.setdefault(q, {})[c] = s
        qids = [q for q in qrel if any(v > 0 for v in qrel[q].values()) and q in qtext]
        qidx, ideal, npos, exclude = prep_qrels(dids, qids, qrel)
        out[split] = {"qids": qids, "queries": [qtext[q] for q in qids], "qidx": qidx, "ideal": ideal, "npos": npos, "exclude": exclude}
    return out


def load_msd():
    """The MSD analyte catalog fixture of shimmer/domain-msd: 1,241 abstracts, queries that name an analyte."""
    pm = json.loads(MSD_PUBMED.read_text())
    pmids, labels = [], []
    for line in (MSD_FIX / "fixture_labels.tsv").read_text().splitlines():
        if line.strip():
            p, _, lab = line.rstrip("\n").partition("\t")
            pmids.append(p); labels.append({int(x) for x in lab.split(",") if x})
    order = sorted(range(len(pmids)), key=lambda i: int(pmids[i]))
    pmids, labels = [pmids[i] for i in order], [labels[i] for i in order]
    docs = [(pm[p]["title"] + " " + pm[p]["abstract"]).strip() for p in pmids]
    out = {"name": "msd", "metric": "r10", "dids": pmids, "docs": docs, "dev": {"queries": [], "rel": [], "form": []},
           "test": {"queries": [], "rel": [], "form": []}}
    for c in csv.DictReader((MSD_FIX / "concepts.tsv").read_text().splitlines(), delimiter="\t"):
        rel = {i for i, lab in enumerate(labels) if int(c["idx"]) in lab}
        for form in ("catalog", "symbol", "mesh"):
            if rel and c[form]:
                s = out[c["split"]]; s["queries"].append(c[form]); s["rel"].append(rel); s["form"].append(form)
    return out


def load_set(name):
    return load_msd() if name == "msd" else load_beir(name)


def per_query(ds, split, S):
    """The set's metric for each query from a score matrix (queries x documents)."""
    sp = ds[split]
    if ds["metric"] == "ndcg10":
        top, _ = topn(S.astype(np.float32), 100, sp["exclude"], ds["tiekey"])
        return metrics(top, sp["qidx"], sp["ideal"], sp["npos"])[0]
    tie = np.random.default_rng(TIE_SEED).permutation(S.shape[1]).astype(float) * 1e-9
    out = []
    for j, rel in enumerate(sp["rel"]):
        order = np.argsort(-(S[j].astype(np.float64) + tie), kind="stable")[:10]
        out.append(sum(1 for i in order if i in rel) / min(len(rel), 10))
    return np.array(out)


def delta(a, b):
    """Mean of a - b per query with a 95% bootstrap interval over queries."""
    return {k: r4(v) for k, v in paired_ci(a - b, boot_idx(len(a))).items()}


def zfuse(Sa, Sb, wb=1.0, pool=100):
    """z(a) + wb z(b) per query over the union of each side's top `pool`; other documents get -inf."""
    out = np.full(Sa.shape, -np.inf)
    for i in range(Sa.shape[0]):
        cand = np.union1d(np.argpartition(-Sa[i], pool)[:pool], np.argpartition(-Sb[i], pool)[:pool])
        a, b = Sa[i, cand].astype(np.float64), Sb[i, cand].astype(np.float64)
        out[i, cand] = (a - a.mean()) / (a.std() + 1e-9) + wb * (b - b.mean()) / (b.std() + 1e-9)
    return out


# ------------------------------------------------------------------ terms
def norm_word(w):
    return "".join(GREEK.get(c, c) for c in w.lower())


def key(s):
    """Case, hyphen, space and Greek-letter variants of a term share one key: 'IL-6', 'IL 6' and 'il6' give 'il6'."""
    return "".join(norm_word(m.group()) for m in WORD.finditer(s))


class Matcher:
    """Finds concept surfaces in text by greedy longest match over words.

    A one-word surface written with a capital whose lowercase form is an ordinary vocabulary word (MET, CAT, REST)
    matches only in its own spelling; every other surface matches by key.
    """

    def __init__(self, concepts, stock_vocab):
        self.ci, self.cs = {}, {}
        for cid, surfaces in enumerate(concepts):
            for s in surfaces:
                ws = WORD.findall(s)
                if not ws or len(ws) > MAX_WORDS:
                    continue
                if len(ws) == 1 and s != s.lower() and ws[0].lower() in stock_vocab:
                    self.cs.setdefault(ws[0], cid)
                elif len(key(s)) >= 2:
                    self.ci.setdefault(key(s), cid)

    def spans(self, text):
        ws = [(m.start(), m.end(), m.group()) for m in WORD.finditer(text)]
        keys = [norm_word(w[2]) for w in ws]
        i, out = 0, []
        while i < len(ws):
            hit = None
            for n in range(min(MAX_WORDS, len(ws) - i), 0, -1):
                # words of one surface sit next to each other, separated by at most a space, hyphen or slash
                if n > 1 and any(ws[j + 1][0] - ws[j][1] > 1 for j in range(i, i + n - 1)):
                    continue
                cid = self.ci.get("".join(keys[i:i + n]))
                if cid is None and n == 1:
                    cid = self.cs.get(ws[i][2])
                if cid is not None:
                    hit = (ws[i][0], ws[i + n - 1][1], cid, n); break
            if hit:
                out.append(hit[:3]); i += hit[3]
            else:
                i += 1
        return out

    def rewrite(self, text, names, replace=False):
        """Put each matched concept's token after its surface, or in place of it."""
        out, last = [], 0
        for s, e, cid in self.spans(text):
            out.append(text[last:s] if replace else text[last:e]); out.append(" " + names[cid] + " "); last = e
        out.append(text[last:])
        return "".join(out)


def token_names(n):
    return [f"zq{k:05d}x" for k in range(n)]


# ------------------------------------------------------------------ model
def extend_tokenizer(tok, new_words):
    from tokenizers import Tokenizer
    j = json.loads(tok.to_str()); vv = j["model"]["vocab"]; n0 = len(vv)
    for i, w in enumerate(new_words):
        assert w not in vv; vv[w] = n0 + i
    return Tokenizer.from_str(json.dumps(j))


def build_model(stock, overlay, g=1.0, w=1.0):
    """The stock codes, one row per concept with its own weight g, and the overlay's edges scaled by w."""
    from model2vec.sparse import SparseStaticModel
    n = len(overlay["concepts"]); C0 = stock.embedding.tocoo(); V0 = C0.shape[0]
    vocab = stock.tokenizer.get_vocab()
    rows, cols, vals = [C0.row, np.arange(V0, V0 + n)], [C0.col, np.arange(V0, V0 + n)], [C0.data, np.full(n, g, np.float32)]
    er, ec, ev = [], [], []
    for src, dst, wt in overlay.get("edges", []):
        ends = []
        for x in (src, dst):
            ends.append(V0 + x if isinstance(x, int) else vocab.get(x[2:]))
        if None in ends or ends[0] == ends[1]:
            continue
        er.append(ends[0]); ec.append(ends[1]); ev.append(w * wt)
    if er:
        rows.append(np.array(er)); cols.append(np.array(ec)); vals.append(np.array(ev, np.float32))
    C = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(V0 + n, V0 + n), dtype=np.float32)
    C.sum_duplicates()
    names = token_names(n)
    model = SparseStaticModel(vectors=csr_matrix(C), tokenizer=extend_tokenizer(stock.tokenizer, names), k1=stock.k1,
                              norm_coefficient=stock.norm_coefficient, length_exponent=stock.length_exponent, max_length=2048)
    return model, names


def score(model, docs, queries):
    D = model.encode_document(list(docs)); Q = model.encode_query(list(queries))
    return (Q @ D.T).toarray().astype(np.float32)


def load_overlay(name, source):
    return json.loads((OVERLAYS / name / f"{source}.json").read_text())


def save_overlay(name, source, overlay):
    p = OVERLAYS / name; p.mkdir(parents=True, exist_ok=True)
    (p / f"{source}.json").write_text(json.dumps(overlay, ensure_ascii=False))
    print(f"{name}/{source}: {len(overlay['concepts'])} concepts, {len(overlay.get('edges', []))} edges", flush=True)
