"""SPECTER3-base embeddings through SPECTER3's own compression baselines, remax and remex.

Scores every arm on the 29 selected SPECTER-Bench test sets in both settings of the report:
ranking (nDCG@10 of each labelled row, ties in favour of positives, as eval/metrics.py) and
whole-corpus retrieval (Recall@100 / @1000 and nDCG@10, ties against relevant documents).

    python3 bench.py DATA_ROOT MANIFEST EMB_DIR OUT_PREFIX [--arms a,b,...] [--sets s,t,...]

Arms (d = Matryoshka prefix, renormalised):
  float<d>        cosine on the truncated float vector                          (S3 baseline)
  bin<d>          sign bits, Hamming (computed as +-1 dot products)             (S3 baseline)
  rescore<d>      float query . sign-bit documents                              (S3 baseline)
  remax...        remax SignBitQuantizer / StackedSignBitQuantizer codes, rotation seed $BENCH_SEED (default 0): c = documents
                  centred on the pooled corpus mean before the rotation, sym = binarised query,
                  asym = float query rotated (uncentred), asymqc = float query centred too
  signc<d>        centred sign bits without rotation, float query (isolates the rotation)
  remex<b>c<d>    remex Quantizer, b bits, centred (mean = pooled corpus mean), scored as its search
                  paths score (Quantizer._score_vectors), float query; stores 8 B of fp32 per vector
  remex<b>u<d>    the same uncentred; stores 4 B per vector
  int8_<d>        one global symmetric int8 scale
  2st:<A>><B>     retrieval only: top 1,000 of arm A reranked by arm B
"""
from __future__ import annotations

import argparse
import os

SEED = int(os.environ.get("BENCH_SEED", "0"))  # rotation seed for remax / remex arms
import json
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import sbdata  # noqa: E402
from select_sets import selected  # noqa: E402

DIMS = (1024, 512, 256)
TOPK_2ST = 1000


# ---------------------------------------------------------------- embeddings
def load_emb(emb_dir: str):
    keys, embs = [], []
    for f in sorted(Path(emb_dir).glob("emb_*.npz")):
        z = np.load(f)
        keys += z["keys"].tolist()
        embs.append(z["emb"].astype(np.float32))
    E = np.concatenate(embs)
    return {k: i for i, k in enumerate(keys)}, E


def l2n(X):
    return X / np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-12)


def unpack_pm1(codes: np.ndarray, nbits: int) -> np.ndarray:
    return np.unpackbits(codes, axis=1)[:, :nbits].astype(np.float32) * 2.0 - 1.0


# ---------------------------------------------------------------- arms
class Arm:
    """Doc side: Y (n, m) and optional bias (n,), over all embedded texts. Query side: qmap(Q) (nq, m)."""

    def __init__(self, name, bytes_, Y, qmap, bias=None, family=""):
        self.name, self.bytes, self.Y, self.qmap, self.bias, self.family = name, bytes_, Y, qmap, bias, family

    def scores(self, Qidx_rows: np.ndarray, Didx: np.ndarray, Qraw: np.ndarray) -> np.ndarray:
        S = self.qmap(Qraw) @ self.Y[Didx].T
        if self.bias is not None:
            S = S + self.bias[Didx][None, :]
        return S


def build_arm(name: str, E: np.ndarray, mu: dict) -> Arm:
    import remax
    from remex import Quantizer
    kind = name.rstrip("0123456789")
    d = int(name[len(kind):]) if kind != name else None

    def X(dd):
        return E if dd == E.shape[1] else l2n(E[:, :dd])

    def T(dd):  # query map: truncate + renormalise
        return (lambda Q: Q) if dd == E.shape[1] else (lambda Q: l2n(Q[:, :dd]))

    if kind == "float":
        return Arm(name, 4 * d, X(d), T(d), family="float")
    if kind == "bin":
        sgn = lambda A: np.where(A >= 0, 1.0, -1.0).astype(np.float32)
        return Arm(name, d / 8, sgn(E[:, :d]), lambda Q: sgn(Q[:, :d]), family="S3 binary")
    if kind == "rescore":
        sgn = lambda A: np.where(A >= 0, 1.0, -1.0).astype(np.float32)
        return Arm(name, d / 8, sgn(E[:, :d]), lambda Q: Q[:, :d], family="S3 binary")
    if kind == "signc":
        m = mu[d]
        Y = np.where(X(d) - m > 0, 1.0, -1.0).astype(np.float32)
        return Arm(name, d / 8, Y, T(d), family="ablation")
    if kind.startswith("int8_"):
        Xd = X(d)
        s = np.abs(Xd).max() / 127.0
        return Arm(name, d, np.round(Xd / s).astype(np.float32) * s, T(d), family="int8")
    if kind.startswith("remax"):
        # remax<k>_<mode>_<c|u><d>, e.g. remax1_asym_c1024
        spec, rest = kind[len("remax"):].split("_", 1)
        k = int(spec)
        mode, cu = rest.rsplit("_", 1)
        center = cu == "c"
        Xd, m = X(d), (mu[d] if center else 0.0)
        if k == 1:
            q = remax.SignBitQuantizer(d, seed=SEED)
            R = q.rotation_
        else:
            q = remax.StackedSignBitQuantizer(d, k, seed=SEED)
            R = q._rotation_matrix
        Y = unpack_pm1(q.encode((Xd - m).astype(np.float32)), k * d)
        tq = T(d)
        if mode == "sym":
            qmap = lambda Q: unpack_pm1(q.encode((tq(Q) - m).astype(np.float32)), k * d)
        elif mode == "asym":
            qmap = lambda Q: tq(Q) @ R
        elif mode == "asymqc":
            qmap = lambda Q: (tq(Q) - m) @ R
        else:
            raise ValueError(name)
        return Arm(name, k * d / 8, Y, qmap, family="remax")
    if kind.startswith("remex"):
        # remex<b><c|u><d>, e.g. remex2c512
        b, cu = int(kind[5]), kind[6]
        Xd = X(d)
        qz = Quantizer(d, bits=b, seed=SEED, mean=mu[d] if cu == "c" else None)
        Y, bias = qz._score_vectors(qz.encode(Xd))
        extra = 8 if cu == "c" else 4
        return Arm(name, d * b / 8 + extra, np.ascontiguousarray(Y, np.float32), T(d),
                   bias=None if bias is None else np.asarray(bias, np.float32), family="remex")
    raise ValueError(f"unknown arm {name}")


# ---------------------------------------------------------------- metrics
def rank_ndcg10(S: np.ndarray, npos: np.ndarray, valid: np.ndarray) -> np.ndarray:
    """Rows of candidate scores, positives first; padded entries invalid. Stable sort: ties favour positives."""
    S = np.where(valid, S, -np.inf)
    order = np.argsort(-S, axis=1, kind="stable")[:, :10]
    gains = (order < npos[:, None]).astype(np.float64)
    disc = 1.0 / np.log2(np.arange(2, 12))
    dcg = (gains * disc[: gains.shape[1]]).sum(1)
    ideal = np.array([disc[: min(10, p)].sum() for p in npos])
    return dcg / ideal


def retrieval_row(s: np.ndarray, rel_idx: np.ndarray, keep: np.ndarray) -> tuple[float, float, float]:
    """R@100, R@1000, nDCG@10 of one query; skipped docs removed; ties against relevant documents."""
    s = s[keep]
    relmask = np.zeros(len(keep), bool)
    relmask[rel_idx] = True
    relmask = relmask[keep]
    r_s = np.sort(s[relmask])[::-1]
    nrel = len(r_s)
    if nrel == 0:
        return 0.0, 0.0, 0.0
    nonrel = s[~relmask]
    above = np.searchsorted(np.sort(-nonrel), -r_s, side="right")  # non-relevant with score >= r (ties count above)
    ranks = above + np.arange(nrel)  # relevant ones keep their order among themselves
    disc = lambda r: 1.0 / np.log2(r + 2)
    ideal = disc(np.arange(min(nrel, 10))).sum()
    ndcg = disc(ranks[ranks < 10]).sum() / ideal
    return float((ranks < 100).sum() / nrel), float((ranks < 1000).sum() / nrel), float(ndcg)


# ---------------------------------------------------------------- set data
def prepare(root, sets, kidx):
    """Index-only view of every set: ranking rows and retrieval partitions as embedding row ids."""
    out = []
    for s in sets:
        qp = sbdata.query_prefix(s)
        rows = sbdata.load_ranking(root, s)
        q = np.array([kidx[sbdata.key(qp + r["query"])] for r in rows])
        cands = [[kidx[sbdata.key(t)] for t in r["pos"] + r["neg"]] for r in rows]
        npos = np.array([len(r["pos"]) for r in rows])
        maxc = max(map(len, cands))
        C = np.zeros((len(rows), maxc), np.int64)
        V = np.zeros((len(rows), maxc), bool)
        for i, c in enumerate(cands):
            C[i, : len(c)] = c
            V[i, : len(c)] = True
        parts = []
        for p in sbdata.load_retrieval(root, s):
            dkeys = list(p["docs"])
            pos = {k: i for i, k in enumerate(dkeys)}
            D = np.array([kidx[sbdata.key(p["docs"][k])] for k in dkeys])
            Q = np.array([kidx[sbdata.key(qp + x["query"])] for x in p["queries"]])
            rel = [np.array([pos[k] for k in p["relevant"].get(x["qid"], ())], np.int64) for x in p["queries"]]
            skip = [np.array([pos[k] for k in p["skip"].get(x["qid"], ())], np.int64) for x in p["queries"]]
            parts.append(dict(D=D, Q=Q, rel=rel, skip=skip))
        deep = all(len(pp["D"]) - len(sk) > 1000 for pp in parts for sk in pp["skip"])
        out.append(dict(name=s["name"], q=q, C=C, V=V, npos=npos, parts=parts, deep=deep))
    return out


def eval_rank(arm: Arm, E, st) -> np.ndarray:
    res = []
    for lo in range(0, len(st["q"]), 128):
        q, C, V = st["q"][lo:lo + 128], st["C"][lo:lo + 128], st["V"][lo:lo + 128]
        Qm = arm.qmap(E[q])
        Yc = arm.Y[C]  # (r, c, m)
        S = np.einsum("rm,rcm->rc", Qm, Yc)
        if arm.bias is not None:
            S = S + arm.bias[C]
        res.append(rank_ndcg10(S, st["npos"][lo:lo + 128], V))
    return np.concatenate(res)


def eval_retrieval(arm: Arm, E, st, rerank: Arm | None = None) -> np.ndarray:
    out = []
    for p in st["parts"]:
        S = arm.scores(None, p["D"], E[p["Q"]])
        S2 = rerank.scores(None, p["D"], E[p["Q"]]) if rerank is not None else None
        for i in range(len(p["Q"])):
            keep = np.ones(len(p["D"]), bool)
            keep[p["skip"][i]] = False
            s = S[i]
            if S2 is not None:
                ss = np.where(keep, s, -np.inf)
                top = np.argpartition(-ss, TOPK_2ST)[:TOPK_2ST] if len(ss) > TOPK_2ST else np.arange(len(ss))
                s = s.astype(np.float64)  # float64: an offset in float32 would round S2 into ties
                s2 = S2[i][top].astype(np.float64)
                s[top] = s2 - s2.min() + s[keep].max() + 1.0  # every reranked doc above every other
            out.append(retrieval_row(s, p["rel"][i], keep))
    return np.array(out)


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root")
    ap.add_argument("manifest")
    ap.add_argument("emb_dir")
    ap.add_argument("out")
    ap.add_argument("--arms", default="")
    ap.add_argument("--sets", default="")
    a = ap.parse_args()

    t0 = time.time()
    kidx, E = load_emb(a.emb_dir)
    sets = selected(a.manifest)
    if a.sets:
        want = set(a.sets.split(","))
        sets = [s for s in sets if s["name"] in want]
    data = prepare(a.root, sets, kidx)
    print(f"{len(kidx)} embeddings, {len(data)} sets prepared in {time.time() - t0:.0f}s", flush=True)

    # one centring mean per prefix: pooled over every retrieval-corpus document of every set, once each
    corpus_rows = np.unique(np.concatenate([p["D"] for st in data for p in st["parts"]]))
    mu = {d: (E[corpus_rows] if d == E.shape[1] else l2n(E[corpus_rows, :d])).mean(0) for d in DIMS}
    for d in DIMS:
        Xd = E[corpus_rows] if d == E.shape[1] else l2n(E[corpus_rows, :d])
        rng = np.random.default_rng(0)
        i, j = rng.integers(0, len(Xd), 20000), rng.integers(0, len(Xd), 20000)
        print(f"d={d}: ||mean|| = {np.linalg.norm(mu[d]):.3f}, random-pair cosine {np.mean((Xd[i] * Xd[j]).sum(1)):.3f}",
              flush=True)

    default = []
    for d in DIMS:
        default += [f"float{d}", f"bin{d}", f"rescore{d}",
                    f"remax1_sym_c{d}", f"remax1_asym_c{d}", f"remax1_asymqc_c{d}", f"remax1_asym_u{d}", f"signc{d}",
                    f"remex1c{d}", f"remex2c{d}", f"remex4c{d}"]
    default += ["remex3c1024", "remex8c512", "remex2u1024", "remex4u1024", "remax2_asym_c1024", "remax2_asym_c512",
                "int8_1024", "int8_512"]
    arms = a.arms.split(",") if a.arms else default
    twostage = [x for x in arms if x.startswith("2st:")]
    arms = [x for x in arms if not x.startswith("2st:")]

    results, per = [], {}
    cache = {}
    for name in arms + [x for t in twostage for x in t[4:].split(">") if x not in arms]:
        t1 = time.time()
        arm = build_arm(name, E, mu)
        cache[name] = arm if any(name in t for t in twostage) else None
        rk = {st["name"]: eval_rank(arm, E, st) for st in data}
        rt = {st["name"]: eval_retrieval(arm, E, st) for st in data}
        per[name] = dict(rank=rk, ret=rt)
        row = summarize(name, arm, rk, rt, data)
        results.append(row)
        print(json.dumps(row), f"{time.time() - t1:.0f}s", flush=True)
        del arm
    for t in twostage:
        A, B = t[4:].split(">")
        t1 = time.time()
        rt = {st["name"]: eval_retrieval(cache[A], E, st, rerank=cache[B]) for st in data}
        per[t] = dict(rank={}, ret=rt)
        row = summarize(t, None, {}, rt, data)
        row["bytes"] = f"{cache[A].bytes:g} + {cache[B].bytes:g}"
        results.append(row)
        print(json.dumps(row), f"{time.time() - t1:.0f}s", flush=True)

    meta = dict(n_embeddings=len(kidx), sets=[st["name"] for st in data],
                deep_sets=[st["name"] for st in data if st["deep"]],
                mean_norm={d: float(np.linalg.norm(mu[d])) for d in DIMS})
    json.dump(dict(meta=meta, results=results), open(a.out + ".json", "w"), indent=1)
    flat = {}
    for arm_name, v in per.items():
        for st, x in v["rank"].items():
            flat[f"{arm_name}|rank|{st}"] = x
        for st, x in v["ret"].items():
            flat[f"{arm_name}|ret|{st}"] = x
    np.savez_compressed(a.out + "_perquery.npz", **flat)
    print(f"done in {time.time() - t0:.0f}s", flush=True)


def summarize(name, arm, rk, rt, data):
    deep = [st["name"] for st in data if st["deep"]]
    row = dict(arm=name, family=arm.family if arm else "two-stage", bytes=arm.bytes if arm else None)
    if rk:
        row["rank_ndcg10"] = round(float(np.mean([rk[s].mean() for s in rk])), 4)
    row["ret_r100"] = round(float(np.mean([rt[s][:, 0].mean() for s in deep])), 4)
    row["ret_r1000"] = round(float(np.mean([rt[s][:, 1].mean() for s in deep])), 4)
    row["ret_ndcg10"] = round(float(np.mean([rt[s][:, 2].mean() for s in rt])), 4)
    return row


if __name__ == "__main__":
    main()
