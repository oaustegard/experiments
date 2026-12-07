"""Score one codebook on BEIR-4, the muninn sets and the site queries, writing per-query arrays for paired CIs.

    python3 eval_grid.py --name n40_c0.25_h --neighbours 40 --min-cos 0.25 --hygiene --suites beir,muninn
    python3 eval_grid.py --name stock --model DIR ...      (any model directory instead of --neighbours/--min-cos)

Metric code is eval/common.py (metrics, topn, tie_key, shimmer scores), eval/beir.py (load, prep_qrels) and
eval/muninn.py (lex_top, score_posts); nothing is re-derived. Two index variants per suite:
  full   : float impacts, no floor (hygiene models still drop dimensions with query weight < 0.1)
  pruned : impacts quantized to u8 over [0, k1+1], floor raised from 16/255 until mean postings per chunk <= 300
"""
import argparse
import gzip
import json
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import diags

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "eval"))
import beir as B  # noqa: E402
import common as Cm  # noqa: E402
import muninn as MU  # noqa: E402
from muninn_corpus import page_dates, walk_corpus  # noqa: E402

BUDGET = 300
SITE_CORPUS = "/tmp/claude-0/s/871167151740/scratchpad/site-search/corpus.jsonl.gz"
SITE_QUERIES = HERE.parent / "eval" / "data" / "site_queries.json"
PERQ = HERE / "results" / "perq"


def load_model(a):
    from model2vec.sparse import SparseStaticModel
    import build_codebook as bc
    if a.model:
        m = SparseStaticModel.from_pretrained(a.model, force_download=False)
        al = Path(a.model) / "aliases.json"
        aliases = json.load(open(al)) if al.exists() else []
        hyg = "hygiene" in m.config
        return m, aliases, hyg
    m, aliases, _ = bc.build(a.neighbours, a.min_cos, a.hygiene, a.jargon)
    return m, aliases, a.hygiene


class Enc:
    def __init__(self, model, aliases, hyg):
        import build_codebook as bc
        self.m, self.aliases, self.hyg = model, aliases, hyg
        self.ap = (lambda t: bc.apply_aliases(t, aliases)) if aliases else (lambda t: t)
        self.mask = diags((model.query_weights >= 0.1).astype(np.float32)) if hyg else None

    def docs(self, texts):
        D = self.m.encode_document([self.ap(t) for t in texts]).tocsr()
        if self.mask is not None:
            D = (D @ self.mask).tocsr()
            D.eliminate_zeros()
        return D

    def queries(self, texts):
        return self.m.encode_query([self.ap(t) for t in texts])


ISO = {}  # stock's unpruned postings per chunk, per suite key: the size an "iso" variant is held to


def _prune(D, q, thr, k1p1):
    P = D.copy()
    P.data = np.where(q >= thr, q / 255 * k1p1, 0).astype(np.float32)
    P.eliminate_zeros()
    return P


def variants(D, k1p1, key=""):
    """-> {'full': float impacts, 'pruned': u8 + floor raised until <= BUDGET postings/chunk, 'iso': same, held to the
    stock model's unpruned postings/chunk}, plus postings per chunk and the floors."""
    q = np.rint(D.data / k1p1 * 255)
    n = D.shape[0]
    hist = np.bincount(q.astype(np.int64), minlength=256)

    def floor_for(b):
        thr = 16
        while hist[thr:].sum() / n > b and thr < 255:
            thr += 1
        return thr
    thr = floor_for(BUDGET)
    V = {"full": D, "pruned": _prune(D, q, thr, k1p1)}
    info = {"full": D.nnz / n, "floor": thr}
    if key in ISO:
        ti = floor_for(ISO[key])
        V["iso"] = _prune(D, q, ti, k1p1)
        info["floor_iso"] = ti
    for v in ("pruned", "iso"):
        if v in V:
            info[v] = V[v].nnz / n
    return V, info


# ---------------------------------------------------------------- BEIR
def suite_beir(enc, out):
    k1p1 = enc.m.k1 + 1
    for name in B.DS:
        dids, dtext, qids, qtext, qrel = B.load(name)
        qidx, ideal, npos, exclude = B.prep_qrels(dids, qids, qrel)
        tk = Cm.tie_key(dids)
        D = enc.docs(dtext)
        Q = enc.queries(qtext)
        V, info = variants(D, k1p1, f"beir/{name}")
        for v, Dv in V.items():
            S = (Q @ Dv.T).toarray().astype(np.float32)
            top, _ = Cm.topn(S, 100, exclude, tk)
            nd, rc = Cm.metrics(top, qidx, ideal, npos)
            out[f"beir/{name}/{v}/ndcg10"] = nd
            out[f"beir/{name}/{v}/r100"] = rc
        for k, val in info.items():
            out[f"info/beir/{name}/{k}"] = np.array(val)
        print(name, "ndcg full %.4f pruned %.4f" % (out[f"beir/{name}/full/ndcg10"].mean(), out[f"beir/{name}/pruned/ndcg10"].mean()), info, flush=True)


# ---------------------------------------------------------------- muninn
def suite_muninn(enc, out):
    CUT = MU.CUT
    chunks = list(walk_corpus())
    dates = page_dates()
    post = MU.post
    chunks = [c for c in chunks if post(c.id) != MU.EXCLUDE_POST and (dates[post(c.id)] is None or dates[post(c.id)][:10] <= CUT)]
    cids = [c.id for c in chunks]
    D = enc.docs([c.text for c in chunks])
    V, info = variants(D, enc.m.k1 + 1, "muninn")
    for k, f in MU.QSETS.items():
        Qs = json.load(open(MU.ETTIN / "data" / f))
        Q = enc.queries([q["query"] for q in Qs])
        for v, Dv in V.items():
            S = (Q @ Dv.T).toarray()
            per = np.zeros((len(Qs), 3))
            for j, q in enumerate(Qs):
                ts = MU.lex_top(S[j], MU.POOL)
                per[j] = MU.score_posts(ts, cids, post(q["chunk_id"]))
            out[f"muninn/{k}/{v}/hit5"] = per[:, 1]
            out[f"muninn/{k}/{v}/mrr10"] = per[:, 2]
        print("muninn", k, "mrr full %.4f pruned %.4f" % (out[f"muninn/{k}/full/mrr10"].mean(), out[f"muninn/{k}/pruned/mrr10"].mean()), info, flush=True)
    for k, val in info.items():
        out[f"info/muninn/{k}"] = np.array(val)


# ---------------------------------------------------------------- site
def site_docs():
    rows = [json.loads(l) for l in gzip.open(SITE_CORPUS, "rt")]
    doc_ids, titles, texts, owner = [], {}, [], []
    for r in rows:
        titles.setdefault(r["doc_id"], r["title"])
    order = list(titles)
    ix = {d: i for i, d in enumerate(order)}
    for r in rows:  # heading-context prefix per ARCHITECTURE 1.6
        pre = r["title"] + ". " + (r["heading"] + ". " if r.get("heading") else "")
        texts.append(pre + r["text"])
        owner.append(ix[r["doc_id"]])
    for d in order:  # title as its own chunk
        texts.append(titles[d])
        owner.append(ix[d])
    return order, texts, np.array(owner)


def suite_site(enc, out):
    order, texts, owner = site_docs()
    ix = {d: i for i, d in enumerate(order)}
    nd = len(order)
    sq = json.load(open(SITE_QUERIES))
    sq = sq["queries"] if isinstance(sq, dict) and "queries" in sq else sq
    D = enc.docs(texts)
    V, info = variants(D, enc.m.k1 + 1, "site")
    Q = enc.queries([q["query"] for q in sq])
    kinds = np.array([q.get("type") or q.get("kind") for q in sq])
    tgt = [[ix[t] for t in (q["doc_ids"] if "doc_ids" in q else [q["doc_id"]]) if t in ix] for q in sq]
    for v, Dv in V.items():
        S = (Q @ Dv.T).toarray()
        order_idx = np.argsort(owner, kind="stable")
        so = owner[order_idx]
        starts = np.r_[0, np.flatnonzero(np.diff(so)) + 1]
        P = np.maximum.reduceat(S[:, order_idx], starts, axis=1)
        mrr, hit = np.zeros(len(sq)), np.zeros(len(sq))
        for i in range(len(sq)):
            s = P[i]
            if not tgt[i]:
                continue
            best = min(1 + int((s > s[t]).sum()) if s[t] > 0 else 10 ** 9 for t in tgt[i])
            mrr[i] = 1 / best if best <= 10 else 0
            hit[i] = float(best <= 5)
        out[f"site/{v}/mrr10"] = mrr
        out[f"site/{v}/hit5"] = hit
        out["site/kind"] = kinds
        print("site", v, "mrr %.4f hit5 %.4f" % (mrr.mean(), hit.mean()), {k: round(float(mrr[kinds == k].mean()), 3) for k in set(kinds)}, info, flush=True)
    for k, val in info.items():
        out[f"info/site/{k}"] = np.array(val)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", required=True)
    ap.add_argument("--neighbours", type=int)
    ap.add_argument("--min-cos", type=float)
    ap.add_argument("--hygiene", action="store_true")
    ap.add_argument("--jargon")
    ap.add_argument("--model")
    ap.add_argument("--suites", default="beir,muninn")
    a = ap.parse_args()
    PERQ.mkdir(parents=True, exist_ok=True)
    enc = Enc(*load_model(a))
    for s in a.suites.split(","):
        ref = PERQ / f"stock.{s}.npz"
        ISO.clear()
        if a.name != "stock" and ref.exists():
            z = np.load(ref)
            ISO.update({k[5:-5]: float(z[k]) for k in z.files if k.startswith("info/") and k.endswith("/full")})
        out = {}
        {"beir": suite_beir, "muninn": suite_muninn, "site": suite_site}[s](enc, out)
        np.savez(PERQ / f"{a.name}.{s}.npz", **out)


if __name__ == "__main__":
    main()
