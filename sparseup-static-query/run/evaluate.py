"""Score the four query arms against the same SparseUp v2 document vectors.

    python3 run/evaluate.py beir [dir]      # dir holds the su_job.py outputs (default cache/full) -> results/beir.json
    python3 run/evaluate.py msd  [dir]      # needs run/msd_encode.py's vectors in cache/         -> results/msd.json

Arms: encoder (full query encoder), tok_binary and tok_idf (the query's own folded tokens), weight (per-token
scalar table), expand (per-token expansion rows, max over the query's tokens). Everything after `# post hoc`
in ARMS was added after the first results and is reported as an ablation.
"""
import json
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp

HERE = Path(__file__).resolve().parent
X = HERE.parents[1]
CACHE = HERE.parent / "cache"
RESULTS = HERE.parent / "results"
sys.path[:0] = [str(X / "shimmer" / "eval")]
from common import (
    boot_idx,
    macro_paired_ci,
    metrics,
    paired_ci,
    r4,
    tie_key,
    topn,
)

SETS = ["scifact", "nfcorpus", "fiqa", "arguana"]
K_ROW, N_MIN = 12, 5
ARMS = ["encoder", "tok_binary", "tok_idf", "weight", "expand",
        # post hoc
        "expand_nospecial", "expand_single", "expand_k4", "expand_k8", "expand_k24", "expand_sum", "expand_idf"]


def topk_rows(rows, cols, vals, V, k):
    o = np.lexsort((-vals, rows))
    rows, cols, vals = rows[o], cols[o], vals[o]
    start = np.r_[0, np.flatnonzero(np.diff(rows)) + 1]
    rank = np.arange(len(rows)) - np.repeat(start, np.diff(np.r_[start, len(rows)]))
    m = rank < k
    return sp.csr_matrix((vals[m], (rows[m], cols[m])), shape=(V, V), dtype=np.float32)


class Tables:
    def __init__(self, d):
        d = Path(d)
        self.info = json.loads((d / "info.json").read_text())
        self.V, self.cls, self.sep = self.info["V"], self.info["cls"], self.info["sep"]
        self.fold = np.load(d / "fold.npy").astype(np.int64)
        fit, single = np.load(d / "fit.npz"), np.load(d / "single.npz")
        self.count = fit["count"]
        n1 = single["val"].shape[0]                       # smoke runs encode only the first tokens alone
        r1 = np.repeat(np.arange(n1), single["val"].shape[1])
        v1, c1 = single["val"].ravel(), single["dim"].ravel().astype(np.int64)
        self.single = (r1[v1 > 0], c1[v1 > 0], v1[v1 > 0])
        own1 = np.zeros(self.V, dtype=np.float32)
        own1[:n1] = single["own"]
        rows, cols = fit["keys"] // self.V, fit["keys"] % self.V
        self.ctx = (rows, cols, fit["sums"] / np.maximum(self.count[rows], 1))
        seen = self.count >= N_MIN
        self.seen = seen
        self.w = np.where(seen, fit["own_sum"] / np.maximum(self.count, 1), own1).astype(np.float32)
        self._T = {}

    def T(self, k=K_ROW, single_only=False):
        key = (k, single_only)
        if key not in self._T:
            r1, c1, v1 = self.single
            if single_only:
                rows, cols, vals = r1, c1, v1
            else:
                r, c, v = self.ctx
                a, b = self.seen[r], ~self.seen[r1]
                rows, cols, vals = np.r_[r[a], r1[b]], np.r_[c[a], c1[b]], np.r_[v[a], v1[b]]
            self._T[key] = topk_rows(rows, cols, vals.astype(np.float32), self.V, k)
        return self._T[key]


def unpack(meta):
    ids, pool, off = meta["ids"], meta["pool"], meta["off"]
    return [(ids[off[i]: off[i + 1]].astype(np.int64), pool[off[i]: off[i + 1]]) for i in range(len(off) - 1)]


def query_matrices(tb, toks, D, Q_enc, arms=ARMS):
    """-> {arm: CSR [nq, V]} for the token lists `toks`; D gives the corpus IDF."""
    V, nq = tb.V, len(toks)
    df = np.asarray((D > 0).sum(0)).ravel()
    idf = np.log1p((D.shape[0] - df + 0.5) / (df + 0.5)).astype(np.float32)
    content = [ids[(pool > 0) & (ids != tb.cls) & (ids != tb.sep)] for ids, pool in toks]
    out = {"encoder": Q_enc.tocsr()}

    def from_dims(weight_of):
        r, c, v = [], [], []
        for i, t in enumerate(content):
            dims, w = tb.fold[t], weight_of(t)
            u = np.unique(dims)
            wmax = np.zeros(len(u), dtype=np.float32)
            np.maximum.at(wmax, np.searchsorted(u, dims), w)
            r.append(np.full(len(u), i)); c.append(u); v.append(wmax)
        return sp.csr_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))), shape=(nq, V), dtype=np.float32)

    out["tok_binary"] = from_dims(lambda t: np.ones(len(t), dtype=np.float32))
    out["tok_idf"] = from_dims(lambda t: idf[tb.fold[t]])
    out["weight"] = from_dims(lambda t: tb.w[t])

    def expand(T, special=True, how="max"):
        rows = []
        for t in content:
            t = np.r_[tb.cls, t, tb.sep] if special else t
            sub = T[t]
            rows.append(sp.csr_matrix(sub.max(axis=0)) if how == "max" else sp.csr_matrix(sub.sum(axis=0)))
        return sp.vstack(rows).tocsr().astype(np.float32)

    out["expand"] = expand(tb.T())
    if "expand_nospecial" in arms:
        out["expand_nospecial"] = expand(tb.T(), special=False)
        out["expand_single"] = expand(tb.T(single_only=True), special=False)
        for k in (4, 8, 24):
            out[f"expand_k{k}"] = expand(tb.T(k))
        out["expand_sum"] = expand(tb.T(), how="sum")
        out["expand_idf"] = out["expand"].multiply(idf[None, :]).tocsr().astype(np.float32)
    return {a: out[a] for a in arms if a in out}, content


def diagnostics(tb, content, Qs):
    enc = Qs["encoder"]
    lex_nnz, lex_mass = [], []
    for i, t in enumerate(content):
        row = enc[i]
        own = np.isin(row.indices, tb.fold[t])
        lex_nnz.append(own.mean() if row.nnz else 0.0)
        lex_mass.append((row.data[own] ** 2).sum() / max((row.data ** 2).sum(), 1e-12))
    d = {"encoder_lexical_share_nnz": r4(np.mean(lex_nnz)), "encoder_lexical_share_mass": r4(np.mean(lex_mass)),
         "content_tokens_per_query": r4(np.mean([len(t) for t in content])),
         "content_tokens_unseen_share": r4(1 - np.mean(np.concatenate([tb.seen[t] for t in content]))),
         "nnz_per_query": {a: r4(q.getnnz() / q.shape[0]) for a, q in Qs.items()}, "cosine_to_encoder": {}}
    en = np.sqrt(np.asarray(enc.multiply(enc).sum(1)).ravel())
    for a, q in Qs.items():
        qn = np.sqrt(np.asarray(q.multiply(q).sum(1)).ravel())
        d["cosine_to_encoder"][a] = r4(np.mean(np.asarray(q.multiply(enc).sum(1)).ravel() / np.maximum(qn * en, 1e-12)))
    return d


def load_qrels(name, dids, qids):
    from datasets import load_dataset
    qr = load_dataset(f"mteb/{name}", "default")["test"]
    pos = {d: i for i, d in enumerate(dids)}
    rel = {}
    for r in qr:
        if str(r["corpus-id"]) in pos:
            rel.setdefault(str(r["query-id"]), {})[pos[str(r["corpus-id"])]] = int(r["score"])
    return [rel.get(q, {}) for q in qids]


def beir(d):
    tb = Tables(d)
    res = {"fit": {"queries": tb.info.get("fit_queries"), "tokens_seen_n_min": int(tb.seen.sum()), "V": tb.V,
                   "table_nnz": int(tb.T().nnz), "table_rows": int((tb.T().getnnz(1) > 0).sum())}, "sets": {}, "macro": {}}
    held = unpack(np.load(Path(d) / "heldout.npz"))
    Hq = sp.load_npz(Path(d) / "heldout_vec.npz")
    Qs, content = query_matrices(tb, held, Hq, Hq, arms=["encoder", "tok_binary", "weight", "expand", "expand_nospecial",
                                                          "expand_single", "expand_k4", "expand_k8", "expand_k24", "expand_sum"])
    res["heldout_msmarco"] = diagnostics(tb, content, Qs)
    per, idx = {}, {}
    for name in SETS:
        if not (Path(d) / f"{name}_docs.npz").exists():
            continue
        D = sp.load_npz(Path(d) / f"{name}_docs.npz").tocsr()
        meta = np.load(Path(d) / f"{name}_meta.npz")
        dids, qids = [str(x) for x in meta["dids"]], [str(x) for x in meta["qids"]]
        qrel = load_qrels(name, dids, qids)
        Qs, content = query_matrices(tb, unpack(meta), D, sp.load_npz(Path(d) / f"{name}_queries.npz"))
        ideal = np.array([(np.sort(np.maximum(np.array(list(r.values()) or [0], dtype=float), 0))[::-1][:10]
                           * (1 / np.log2(np.arange(2, 12)))[: min(10, len(r) or 1)]).sum() for r in qrel])
        npos = np.array([max(1, sum(1 for v in r.values() if v > 0)) for r in qrel])
        tk = tie_key(dids)
        # ArguAna's queries are corpus documents: BEIR drops the query's own document from its ranking
        pos = {x: i for i, x in enumerate(dids)}
        excl = [(i, pos[q]) for i, q in enumerate(qids) if q in pos] if name == "arguana" else None
        DT = D.T.tocsr()
        per[name] = {}
        for a, Q in Qs.items():
            S = (Q @ DT).toarray().astype(np.float32)
            top, _ = topn(S, 100, excl, tk)
            per[name][a] = metrics(top, qrel, ideal, npos)
        idx[name] = boot_idx(len(qids))
        e = {"n_queries": len(qids), "n_docs": len(dids), "doc_nnz": r4(D.getnnz() / D.shape[0]), "arms": {},
             "diagnostics": diagnostics(tb, content, Qs)}
        for a in Qs:
            nd, rc = per[name][a]
            e["arms"][a] = {"ndcg10": r4(nd.mean()), "r100": r4(rc.mean()),
                            "d_vs_encoder": {k: r4(v) for k, v in paired_ci(nd - per[name]["encoder"][0], idx[name]).items()}}
        res["sets"][name] = e
        print(name, {a: e["arms"][a]["ndcg10"] for a in Qs}, flush=True)
    for a in ARMS:
        if all(a in per[n] for n in per):
            res["macro"][a] = {"ndcg10": r4(np.mean([per[n][a][0].mean() for n in per])),
                               "d_vs_encoder": {k: r4(v) for k, v in macro_paired_ci({n: per[n][a][0] - per[n]["encoder"][0] for n in per}, idx).items()}}
    for a, b in (("expand", "weight"), ("expand", "tok_idf"), ("weight", "tok_idf"), ("tok_idf", "tok_binary")):
        res["macro"][f"{a}_minus_{b}"] = {k: r4(v) for k, v in macro_paired_ci({n: per[n][a][0] - per[n][b][0] for n in per}, idx).items()}
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / ("beir.json" if len(per) == len(SETS) else "beir_smoke.json")).write_text(json.dumps(res, indent=1) + "\n")
    print("macro", {a: v.get("ndcg10", v.get("d")) for a, v in res["macro"].items()})


def msd(d):
    sys.path.insert(0, str(X / "shimmer" / "domain-msd"))
    import lib
    tb = Tables(d)
    texts, queries = lib.load_fixture()
    N = len(texts)
    sel = {s: [i for i, q in enumerate(queries) if q["split"] == s] for s in ("dev", "test")}
    qs = {s: [queries[i] for i in sel[s]] for s in sel}
    SC = np.load(X / "shimmer" / "domain-msd" / "cache_scores.npz")["SC"]
    LAM = [0.25, 0.5, 1.0, 2.0]

    def zfuse(rows, weights, pool=100):
        cand = np.unique(np.concatenate([np.argsort(-r, kind="stable")[:pool] for r in rows]))
        f = sum(w * (r[cand] - r[cand].mean()) / (r[cand].std() + 1e-9) for r, w in zip(rows, weights))
        out = np.full(len(rows[0]), -np.inf)
        out[cand] = f
        return out

    def fused(S, lam, s):
        return np.stack([zfuse([SC[i].astype(np.float64), S[i].astype(np.float64)], [1, lam]) for i in sel[s]])

    res = {"C_alone_test_r10": r4(lib.per_query(SC[sel["test"]], qs["test"], N)[:, 0].mean()), "variants": {}}
    for var in ("alias", "raw"):
        D = sp.load_npz(CACHE / f"msd_{var}_docs.npz").tocsr()
        Qs, content = query_matrices(tb, unpack(np.load(CACHE / f"msd_{var}_meta.npz")), D, sp.load_npz(CACHE / f"msd_{var}_queries.npz"))
        e = {"diagnostics": diagnostics(tb, content, Qs), "arms": {}}
        base = {}
        for a, Q in Qs.items():
            S = (Q @ D.T).toarray().astype(np.float32)
            alone = lib.per_query(S[sel["test"]], qs["test"], N)
            dv = {lam: lib.per_query(fused(S, lam, "dev"), qs["dev"], N)[:, 0].mean() for lam in LAM}
            lam = max(dv, key=dv.get)
            fz = lib.per_query(fused(S, lam, "test"), qs["test"], N)
            if a == "encoder":
                base = {"alone": alone, "fused": fz}
            e["arms"][a] = {"alone": lib.summarize(alone, qs["test"], base["alone"]), "lambda_dev": lam,
                            "fused_with_C": lib.summarize(fz, qs["test"], base["fused"])}
        res["variants"][var] = e
        print(var, {a: (v["alone"]["all"]["r10"], v["fused_with_C"]["all"]["r10"]) for a, v in e["arms"].items()}, flush=True)
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "msd.json").write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    which = sys.argv[1]
    d = sys.argv[2] if len(sys.argv) > 2 else CACHE / "full"
    {"beir": beir, "msd": msd}[which](d)
