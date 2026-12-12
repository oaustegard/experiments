"""2x2 of Shimmer codebooks: neighbour table (blink-8M, or EmbeddingGemma-2 pooled / wordmean) x setting (stock, winner).

    cd /tmp && python3 -I /home/user/experiments/shimmer-teacher/run_2x2.py --arms stock,winner
    python3 -I /home/user/experiments/shimmer-teacher/run_2x2.py --selftest

Arms (arm: neighbour table, n_neighbours, min_similarity, hygiene):
    stock      blink, 15, 0.4, no hygiene   (must reproduce stock Shimmer, asserted bit-exact)
    winner     blink, 15, 0.2, hygiene
    eg2pool_s  EG2 pooled,   15, 0.4, no hygiene      eg2pool_w  EG2 pooled,   15, 0.2, hygiene
    eg2word_s  EG2 wordmean, 15, 0.4, no hygiene      eg2word_w  EG2 wordmean, 15, 0.2, hygiene
The diagonal is always blink's norms. EG2 neighbour sims are quantile-matched to blink's pooled top-40 sims, then
build_codebook.codebook's formula is applied. EG2 arms refuse to run until all 60 chunks of cache/eg2_doc exist.

Reuses shimmer/codebook/build_codebook.py, shimmer/codebook/eval_grid.py and shimmer/eval/common.py unedited.
build_codebook's CACHE is repointed to this experiment's cache/, so nothing under shimmer/ is written.
Per-arm per-query arrays: results/perq/<arm>.beir.npz. Summary with paired CIs: results/2x2.json.
"""
import os

for _k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ[_k] = "4"  # the CPUs are shared with another job: 4 threads at most

import argparse  # noqa: E402
import json  # noqa: E402
import sys  # noqa: E402
from pathlib import Path  # noqa: E402

import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
SHIMMER = Path("/home/user/experiments/shimmer")
CACHE = HERE / "cache"
EG2_DIR = CACHE / "eg2_doc"
RESULTS = HERE / "results"
PERQ = RESULTS / "perq"
N_ROWS, DIM, K, CHUNK = 30000, 768, 40, 500
CHUNKS = [f"{c:06d}.npz" for c in range(0, N_ROWS, CHUNK)]
ARMS = {
    "stock": ("blink", 15, 0.4, False),
    "winner": ("blink", 15, 0.2, True),
    "eg2pool_s": ("pooled", 15, 0.4, False),
    "eg2pool_w": ("pooled", 15, 0.2, True),
    "eg2word_s": ("wordmean", 15, 0.4, False),
    "eg2word_w": ("wordmean", 15, 0.2, True),
}

sys.path.insert(0, str(SHIMMER / "codebook"))
sys.path.insert(0, str(SHIMMER / "eval"))
import build_codebook as bc  # noqa: E402
import common as Cm  # noqa: E402
import eval_grid as EG  # noqa: E402

bc.CACHE = CACHE  # blink_top40.npz is written here, not into shimmer/codebook/cache


# ---------------------------------------------------------------- neighbour tables
def missing_chunks():
    return [f for f in CHUNKS if not (EG2_DIR / f).exists()]


def topk_cos(U, k=K, block=2000):
    """Top-k neighbours by cosine, self excluded, blockwise exactly as build_codebook.blink_neighbours."""
    n = len(U)
    idx = np.zeros((n, k), dtype=np.int32)
    sim = np.zeros((n, k), dtype=np.float32)
    for a in range(0, n, block):
        S = U[a:a + block] @ U.T
        S[np.arange(S.shape[0]), np.arange(a, a + S.shape[0])] = -1
        ti = np.argpartition(S, -k, axis=1)[:, -k:]
        ts = np.take_along_axis(S, ti, 1)
        o = np.argsort(-ts, 1)
        idx[a:a + block] = np.take_along_axis(ti, o, 1)
        sim[a:a + block] = np.take_along_axis(ts, o, 1)
    return idx, sim


def eg2_neighbours(src):
    """Raw EG2 top-40 (index, cosine) for `pooled` or `wordmean`; cached to cache/eg2_<src>_top40.npz."""
    f = CACHE / f"eg2_{src}_top40.npz"
    if f.exists():
        z = np.load(f)
        return z["idx"], z["sim"]
    parts = []
    for c in CHUNKS:  # chunk file names are token-id offsets, so this is token-id order
        with np.load(EG2_DIR / c) as z:
            x = z[src].astype(np.float32)
        assert x.shape == (CHUNK, DIM), (c, src, x.shape)
        parts.append(x)
    X = np.concatenate(parts)
    assert X.shape == (N_ROWS, DIM), X.shape
    X = X - X.mean(0, keepdims=True)  # column mean over all 30k rows
    X /= np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-12)
    idx, sim = topk_cos(X)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez(f, idx=idx, sim=sim)
    return idx, sim


def quantile_match(sim, ref):
    """Give each value of `sim` the value of `ref` at the same rank, both pooled over all entries.

    The map is monotone, so each row keeps its neighbour order. Ties are broken by flat index (earlier entry gets the
    higher rank), so equal sims inside a row stay in column order too.
    """
    flat = sim.ravel()
    assert flat.size == ref.size, (flat.size, ref.size)
    order = np.lexsort((-np.arange(flat.size), flat))  # ascending by value; among equal values, earlier index last
    out = np.empty(flat.size, dtype=np.float32)
    out[order] = np.sort(ref.ravel()).astype(np.float32)
    return out.reshape(sim.shape)


def codebook_from(norms, idx, sim, n_nb, min_sim):
    """build_codebook.codebook's formula on explicit neighbour tables. The diagonal is always from norms."""
    from scipy.sparse import csr_matrix
    n = len(norms)
    d = norms / np.median(norms)
    m = sim[:, :n_nb] >= min_sim
    rr = np.repeat(np.arange(n), n_nb).reshape(n, n_nb)[m]
    cc = idx[:, :n_nb][m]
    vv = ((sim[:, :n_nb] - min_sim) / (1 - min_sim))[m] * d[rr]
    return csr_matrix((np.concatenate([d, vv]), (np.concatenate([np.arange(n), rr]), np.concatenate([np.arange(n), cc]))),
                      shape=(n, n), dtype=np.float32)


def make_model(C, n_nb, min_cos, hyg, stock):
    """The SparseStaticModel constructor call of build_codebook.build, with an explicit (already hygienic if hyg) matrix."""
    from model2vec.sparse import SparseStaticModel
    from tokenizers import Tokenizer
    cfg = {k: v for k, v in stock.config.items()}
    cfg["codebook"] = {"n_neighbours": n_nb, "neighbour_weight": 1.0, "min_similarity": min_cos,
                       "norm_scale": cfg.get("codebook", {}).get("norm_scale", 1254.419921875)}
    if hyg:
        cfg["hygiene"] = {"row_cut": 0.1, "qw_cut": 0.1}
    return SparseStaticModel(vectors=C, tokenizer=Tokenizer.from_str(stock.tokenizer.to_str()), config=cfg,
                             base_model_name="minishlab/blink-8M", language=stock.language, max_length=stock.max_length,
                             k1=stock.k1, norm_coefficient=stock.norm_coefficient, length_exponent=stock.length_exponent)


# ---------------------------------------------------------------- arms
def run_arm(arm, stock):
    src, n_nb, min_sim, hyg = ARMS[arm]
    norms, bidx, bsim = bc.blink_neighbours()
    if src == "blink":
        C = bc.codebook(n_nb, min_sim)
        if arm == "stock":
            bc.assert_stock(stock)  # stock.embedding == codebook(15, 0.4), bit for bit, nnz 76292
    else:
        eidx, esim = eg2_neighbours(src)
        ref = bc.codebook(n_nb, min_sim)
        mine = codebook_from(norms, bidx, bsim, n_nb, min_sim)
        assert mine.nnz == ref.nnz and (mine != ref).nnz == 0, "codebook_from disagrees with build_codebook.codebook"
        print(f"[{arm}] EG2 {src}: rows whose top-1 cosine > 0.999: {int((esim[:, 0] > 0.999).sum())}", flush=True)
        C = codebook_from(norms, eidx, quantile_match(esim, bsim), n_nb, min_sim)
    if hyg:
        C = bc.hygiene(C)
    m = make_model(C, n_nb, min_sim, hyg, stock)
    print(f"[{arm}] code nnz {C.nnz} (table {src}, n_neighbours {n_nb}, min_similarity {min_sim}, hygiene {hyg})", flush=True)
    EG.ISO.clear()
    out = {}
    EG.suite_beir(EG.Enc(m, [], hyg), out)
    out["meta/code_nnz"] = np.array(C.nnz)
    PERQ.mkdir(parents=True, exist_ok=True)
    np.savez(PERQ / f"{arm}.beir.npz", **out)
    for ds in EG.B.DS:
        print(f"[{arm}] {ds} nDCG@10 full {out[f'beir/{ds}/full/ndcg10'].mean():.4f} "
              f"pruned {out[f'beir/{ds}/pruned/ndcg10'].mean():.4f}", flush=True)
    print(f"[{arm}] macro nDCG@10 full {np.mean([out[f'beir/{d}/full/ndcg10'].mean() for d in EG.B.DS]):.4f} "
          f"pruned {np.mean([out[f'beir/{d}/pruned/ndcg10'].mean() for d in EG.B.DS]):.4f}", flush=True)


# ---------------------------------------------------------------- summary
def write_2x2():
    DS = list(EG.B.DS)
    have, missing = {}, []
    for a in ARMS:
        f = PERQ / f"{a}.beir.npz"
        if not f.exists():
            missing.append(a)
            continue
        with np.load(f) as z:
            have[a] = {k: z[k] for k in z.files}
    if not have:
        raise SystemExit("no per-query files in results/perq; nothing to summarise")
    first = next(iter(have.values()))
    n_q = {d: int(len(first[f"beir/{d}/full/ndcg10"])) for d in DS}
    idx = {d: Cm.boot_idx(n_q[d]) for d in DS}  # same resampling as beir.py: seed 0, per dataset

    def macro(z, v):
        return float(np.mean([z[f"beir/{d}/{v}/ndcg10"].mean() for d in DS]))

    deltas = {}
    for ref in ("stock", "winner"):
        if ref not in have:
            continue
        for a in have:
            if a == ref:
                continue
            deltas[f"{a} vs {ref}"] = {}
            for v in ("pruned", "full"):
                r = Cm.macro_paired_ci({d: have[a][f"beir/{d}/{v}/ndcg10"] - have[ref][f"beir/{d}/{v}/ndcg10"] for d in DS}, idx)
                deltas[f"{a} vs {ref}"][v] = {k: Cm.r4(x) for k, x in r.items()}
    summary = {
        "ci": "macro (mean over datasets) paired delta of nDCG@10; 95% percentile CI from 1000 query resamples per dataset, seed 0",
        "datasets": DS,
        "n_queries": n_q,
        "arms": {a: {"code_nnz": int(z["meta/code_nnz"]),
                     "macro_ndcg10": {v: Cm.r4(macro(z, v)) for v in ("full", "pruned")},
                     "per_dataset": {d: {v: Cm.r4(z[f"beir/{d}/{v}/ndcg10"].mean()) for v in ("full", "pruned")} for d in DS}}
                 for a, z in have.items()},
        "arms_without_perq": missing,
        "deltas": deltas,
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "2x2.json").write_text(json.dumps(summary, indent=1))
    print(f"wrote {RESULTS / '2x2.json'}", flush=True)
    for a, s in summary["arms"].items():
        print(f"{a:10s} nnz {s['code_nnz']:>8d}  macro full {s['macro_ndcg10']['full']:.4f}  pruned {s['macro_ndcg10']['pruned']:.4f}")
    for k, v in deltas.items():
        print(f"{k:22s} pruned {v['pruned']['d']:+.4f} [{v['pruned']['lo']:+.4f}, {v['pruned']['hi']:+.4f}]  "
              f"full {v['full']['d']:+.4f} [{v['full']['lo']:+.4f}, {v['full']['hi']:+.4f}]")


# ---------------------------------------------------------------- selftest
def selftest():
    rng = np.random.default_rng(0)
    # ties present, rows sorted descending like neighbour lists
    sim = -np.sort(-np.round(rng.random((50, 8)), 2), axis=1)
    ref = rng.random(400).astype(np.float32)
    out = quantile_match(sim, ref)
    assert out.shape == sim.shape and out.dtype == np.float32
    assert np.array_equal(np.sort(out.ravel()), np.sort(ref)), "output distribution is not the reference distribution"
    assert np.all(np.diff(out, axis=1) <= 0), "row order not preserved"
    o = np.argsort(sim.ravel(), kind="stable")  # ties (not strict steps) may run either way: tie rule is by index
    s_sorted, v_sorted = sim.ravel()[o], out.ravel()[o]
    assert np.all(np.diff(v_sorted)[np.diff(s_sorted) > 0] >= 0), "mapping not monotone across distinct sims"
    # distinct values: exact rank mapping
    sim2 = -np.sort(-rng.permutation(400).reshape(50, 8).astype(np.float32), axis=1)
    ref2 = np.sort(rng.random(400)).astype(np.float32)
    rank = np.empty(400, dtype=np.int64)
    rank[np.argsort(sim2.ravel())] = np.arange(400)
    out2 = quantile_match(sim2, ref2)
    assert np.array_equal(out2, np.sort(ref2)[rank].reshape(50, 8)), "not the rank-matched value"
    assert np.all(np.diff(out2, axis=1) < 0)
    raised = False
    try:
        quantile_match(sim, ref[:10])
    except AssertionError:
        raised = True
    assert raised, "size mismatch not refused"
    print("selftest ok: monotone mapping, row order preserved (with ties), output distribution equals reference, "
          "exact rank match on distinct values, size mismatch refused")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arms", default=",".join(ARMS), help="comma list of: " + ", ".join(ARMS))
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        selftest()
        return
    arms = [x.strip() for x in a.arms.split(",") if x.strip()]
    bad = [x for x in arms if x not in ARMS]
    if bad:
        raise SystemExit(f"unknown arm(s) {bad}; choose from {list(ARMS)}")
    eg2 = [x for x in arms if ARMS[x][0] != "blink"]
    if eg2:
        miss = missing_chunks()
        if miss:
            raise SystemExit(f"refusing EG2 arm(s) {','.join(eg2)}: {len(CHUNKS) - len(miss)} of {len(CHUNKS)} chunks present "
                             f"in {EG2_DIR}; {len(miss)} still missing (first: {miss[0]}). The distill job is still writing them. "
                             f"Run blink arms only with --arms stock,winner.")
    stock = bc.load_stock()
    for arm in arms:
        run_arm(arm, stock)
    write_2x2()


if __name__ == "__main__":
    main()
