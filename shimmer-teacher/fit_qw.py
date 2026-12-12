"""Rung 2: fit Shimmer's 30,000 query weights through its scoring formula on reranker-labelled NQ pairs.

Documents are encoded once by the wider codebook (15 neighbours, cos >= 0.2, hygiene) and frozen, so the score of a
(query, passage) pair is phi . w with phi[t] = sqrt(count_q(t)) * D[passage, t]: linear in the query weights w.

    cd /tmp && python3 -I /home/user/experiments/shimmer-teacher/fit_qw.py features   # cache/phi_nq.npz
    cd /tmp && python3 -I /home/user/experiments/shimmer-teacher/fit_qw.py fit        # results/qw/<arm>_<lam>.npy
    cd /tmp && python3 -I /home/user/experiments/shimmer-teacher/fit_qw.py eval       # BEIR-4 per arm, results/rung2.json

Data: lightonai/embeddings-fine-tuning-filtered-en, split nq_en (documents, queries, scores parquet) in
/home/user/data/lighton. Each scores row lists the positive first, then 10 mined negatives, with mxbai-rerank-large-v2
scores. Ten random passages per query are added as easy negatives (teacher logit = row minimum - 5 for arm B).
"""
import os

os.environ.setdefault("OMP_NUM_THREADS", "4")
import json  # noqa: E402
import sys  # noqa: E402
import time  # noqa: E402
from pathlib import Path  # noqa: E402

import numpy as np  # noqa: E402
import pyarrow.parquet as pq  # noqa: E402
from scipy.sparse import csr_matrix, vstack  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import run_2x2 as R  # noqa: E402  (puts shimmer/codebook and shimmer/eval on sys.path, repoints bc.CACHE)

bc, Cm, EG = R.bc, R.Cm, R.EG
DATA = Path("/home/user/data/lighton")
PHI = R.CACHE / os.environ.get("PHI_NAME", "phi_nq.npz")
QW = HERE / "results" / "qw"
N_RAND, N_MINED, SEED = 10, 11, 0
N_VAL = int(os.environ.get("N_VAL", 10_000))
LAMS = [1e-5, 1e-4, 1e-3, 1e-2]


def wider():
    stock = bc.load_stock()
    C = bc.hygiene(bc.codebook(15, 0.2))
    m = R.make_model(C, 15, 0.2, True, stock)
    return m, EG.Enc(m, [], True)


def features():
    m, enc = wider()
    w0 = np.asarray(m.query_weights, dtype=np.float32).copy()
    sc = pq.read_table(DATA / "scores/nq_en-00000-of-00001.parquet").to_pandas()
    qs = pq.read_table(DATA / "queries/nq_en-00000-of-00001.parquet").to_pandas()
    docs = pq.read_table(DATA / "documents/nq_en-00000-of-00001.parquet").to_pandas()
    sc = sc[sc["document_ids"].map(len) == N_MINED].reset_index(drop=True)
    qtext = dict(zip(qs["query_id"], qs["query"]))
    sc = sc[sc["query_id"].isin(qtext)].reset_index(drop=True)
    if os.environ.get("LIMIT"):
        sc = sc.iloc[:int(os.environ["LIMIT"])].reset_index(drop=True)
    did = docs["document_id"].to_numpy(); drow = {d: i for i, d in enumerate(did)}
    rng = np.random.default_rng(SEED)
    nq = len(sc)
    mined = np.array([[drow[d] for d in r] for r in sc["document_ids"]], dtype=np.int64)
    rand = rng.integers(0, len(did), size=(nq, N_RAND))
    cand = np.concatenate([mined, rand], 1)                      # (nq, 21) doc rows; column 0 is the positive
    rr = np.stack(sc["rerank_scores"].map(np.asarray).to_list()).astype(np.float32)
    teach = np.concatenate([rr, np.repeat(rr.min(1, keepdims=True) - 5, N_RAND, 1)], 1)
    # queries: sqrt(count) per token, the query encoder with every weight 1
    ids, off = m._tokenize_flat([qtext[q] for q in sc["query_id"]], m.max_length)
    qbag, _ = m._bag(ids, off)
    qbag = qbag.tocsr(); qbag.data = np.sqrt(qbag.data).astype(np.float32)
    # documents: encode every candidate row once, in chunks; phi rows = qbag[q] * D[doc]
    need = np.unique(cand)
    pos_of = np.full(len(did), -1, dtype=np.int64); pos_of[need] = np.arange(len(need))
    flat_q = np.repeat(np.arange(nq), cand.shape[1]); flat_d = cand.ravel()
    order = np.argsort(pos_of[flat_d], kind="stable")
    phi_parts, idx_parts = [], []
    texts = docs["document"].to_numpy()
    CH = 50_000
    t0 = time.time()
    for a in range(0, len(need), CH):
        rows = need[a:a + CH]
        D = enc.docs(list(texts[rows])).tocsr().astype(np.float32)
        sel = order[(pos_of[flat_d[order]] >= a) & (pos_of[flat_d[order]] < a + CH)]
        Dp = D[pos_of[flat_d[sel]] - a]
        Qp = qbag[flat_q[sel]]
        P = Qp.multiply(Dp).tocsr(); P.eliminate_zeros()
        phi_parts.append(P); idx_parts.append(sel)
        print(f"docs {a + len(rows)}/{len(need)}  pairs {sum(len(s) for s in idx_parts)}  {time.time() - t0:.0f}s", flush=True)
    sel = np.concatenate(idx_parts); Phi = vstack(phi_parts).tocsr()
    inv = np.empty_like(sel); inv[sel] = np.arange(len(sel))
    Phi = Phi[inv]                                               # back to (query, candidate) order
    np.savez(PHI, data=Phi.data, indices=Phi.indices, indptr=Phi.indptr, shape=np.array(Phi.shape), teach=teach,
             w0=w0, nq=np.array(nq), ncand=np.array(cand.shape[1]))
    print(f"phi {Phi.shape} nnz {Phi.nnz}; wrote {PHI}", flush=True)


def load_phi():
    z = np.load(PHI)
    Phi = csr_matrix((z["data"], z["indices"], z["indptr"]), shape=tuple(z["shape"]))
    return Phi, z["teach"], z["w0"], int(z["nq"]), int(z["ncand"])


def fit():
    import torch
    torch.set_num_threads(4)
    Phi, teach, w0, nq, nc = load_phi()
    rng = np.random.default_rng(SEED); perm = rng.permutation(nq)
    val, tr = np.sort(perm[:N_VAL]), np.sort(perm[N_VAL:])

    def T(rows):
        sub = Phi[(rows[:, None] * nc + np.arange(nc)).ravel()].tocoo()
        i = torch.tensor(np.vstack([sub.row, sub.col]), dtype=torch.long)
        return torch.sparse_coo_tensor(i, torch.tensor(sub.data), sub.shape).coalesce()

    Ptr, Pva = T(tr), T(val)
    tea_tr, tea_va = torch.tensor(teach[tr]), torch.tensor(teach[val])
    live = torch.tensor(w0 > 0)
    th0 = torch.tensor(np.log(np.where(w0 > 0, w0, 1.0)).astype(np.float32))
    seen = torch.tensor(np.asarray((Phi[(tr[:, None] * nc + np.arange(nc)).ravel()] != 0).sum(0)).ravel() > 0)
    print(f"train {len(tr)} val {len(val)} queries; tokens seen in training {int(seen.sum())}", flush=True)

    def scores(P, th, la):
        w = torch.where(live, torch.exp(th), torch.zeros_like(th))
        return (torch.exp(la) * torch.sparse.mm(P, w.unsqueeze(1)).squeeze(1)).view(-1, nc)

    def losses(S, tea, arm):
        lp = torch.log_softmax(S, 1)
        if arm == "A":
            return -lp[:, 0].mean()
        return torch.nn.functional.kl_div(lp, torch.log_softmax(tea, 1), log_target=True, reduction="batchmean")

    def mrr(S):
        r = 1 + (S[:, 1:] > S[:, :1]).sum(1) + 0.5 * (S[:, 1:] == S[:, :1]).sum(1)
        return float((1.0 / r.float()).mean())

    QW.mkdir(parents=True, exist_ok=True)
    log = {}
    for arm in ["A", "B"]:
        # scale first, with the weights at wider's values: step 0 is wider itself
        la = torch.zeros((), requires_grad=True)
        opt = torch.optim.Adam([la], lr=0.1)
        for _ in range(200):
            opt.zero_grad(); L = losses(scores(Ptr, th0, la), tea_tr, arm); L.backward(); opt.step()
        with torch.no_grad():
            S0 = scores(Pva, th0, la)
            base = {"val_loss": float(losses(S0, tea_va, arm)), "val_mrr": mrr(S0), "train_loss": float(L)}
        print(f"[{arm}] step 0 (wider): {base}", flush=True)
        log[f"{arm}/init"] = base
        la0 = la.detach().clone()
        for lam in LAMS:
            th = th0.clone().requires_grad_(True); la = la0.clone().requires_grad_(True)
            opt = torch.optim.Adam([th, la], lr=0.03)
            for step in range(600):
                opt.zero_grad()
                L = losses(scores(Ptr, th, la), tea_tr, arm)
                pen = lam * ((th - th0)[seen] ** 2).sum()
                (L + pen).backward(); opt.step()
                if step % 150 == 0 or step == 599:
                    print(f"[{arm} lam {lam:g}] step {step} train {float(L):.4f} pen {float(pen):.4f}", flush=True)
            with torch.no_grad():
                S = scores(Pva, th, la)
                d = (th - th0)[seen & live]
                rec = {"val_loss": float(losses(S, tea_va, arm)), "val_mrr": mrr(S), "train_loss": float(L),
                       "dlog_abs_mean": float(d.abs().mean()), "dlog_p95": float(d.abs().quantile(0.95))}
            print(f"[{arm} lam {lam:g}] {rec}", flush=True)
            log[f"{arm}/{lam:g}"] = rec
            w = np.where(w0 > 0, np.exp(th.detach().numpy()), 0).astype(np.float32)
            np.save(QW / f"{arm}_{lam:g}.npy", w)
        best = max(LAMS, key=lambda x: log[f"{arm}/{x:g}"]["val_mrr"])
        log[f"{arm}/selected"] = f"{best:g}"
        print(f"[{arm}] selected lam {best:g} by NQ val MRR", flush=True)
    (HERE / "results" / "rung2_fit.json").write_text(json.dumps(log, indent=1))


def eval_():
    names = ["init"] + [f"{a}_{lam:g}" for a in "AB" for lam in LAMS]
    for name in names:
        m, enc = wider()                                          # hygiene mask fixed from wider's own weights
        if name != "init":
            m._query_weights = np.load(QW / f"{name}.npy")
        EG.ISO.clear(); out = {}
        EG.suite_beir(enc, out)
        R.PERQ.mkdir(parents=True, exist_ok=True)
        np.savez(R.PERQ / f"qw_{name}.beir.npz", **out)
        print(f"[qw_{name}] macro nDCG@10 full {np.mean([out[f'beir/{d}/full/ndcg10'].mean() for d in EG.B.DS]):.4f} "
              f"pruned {np.mean([out[f'beir/{d}/pruned/ndcg10'].mean() for d in EG.B.DS]):.4f}", flush=True)
    summarize(names)


def summarize(names):
    DS = EG.B.DS
    ref = np.load(R.PERQ / "winner.beir.npz")
    n_q = {d: len(ref[f"beir/{d}/pruned/ndcg10"]) for d in DS}
    idx = {d: Cm.boot_idx(n_q[d]) for d in DS}
    fitlog = json.loads((HERE / "results" / "rung2_fit.json").read_text())
    res = {"selected": {a: fitlog[f"{a}/selected"] for a in "AB"}, "arms": {}}
    for name in names:
        z = np.load(R.PERQ / f"qw_{name}.beir.npz"); r = {}
        for v in ("pruned", "full"):
            r[v] = float(np.mean([z[f"beir/{d}/{v}/ndcg10"].mean() for d in DS]))
            r[f"{v}_per_ds"] = {d: float(z[f"beir/{d}/{v}/ndcg10"].mean()) for d in DS}
            r[f"{v}_vs_winner"] = Cm.macro_paired_ci({d: z[f"beir/{d}/{v}/ndcg10"] - ref[f"beir/{d}/{v}/ndcg10"] for d in DS}, idx)
        res["arms"][name] = r
        print(f"{name:10s} pruned {r['pruned']:.4f} {r['pruned_vs_winner']}  full {r['full']:.4f}", flush=True)
    (HERE / "results" / "rung2.json").write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    {"features": features, "fit": fit, "eval": eval_}[sys.argv[1]]()
