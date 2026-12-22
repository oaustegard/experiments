#!/usr/bin/env python3
"""Fit and score the students that learn Jev's difficulty rating, against the same held-out turns as local_score.py.

    python3 student_fit.py [--ettin data/<job>] [--qwen data/<job> ...] [--save results/students.json]

--ettin: a student_job.js result (logits z_<size>_<seed>, already cross-fitted by session fold).
--qwen: a local_job.js result over every turn (data/local_all) with `feat`: a small head is trained here on h_<variant>
and the letter log-probabilities lp_<variant>, with the same folds. The penalty is picked on each fold's validation sessions.
"""
import argparse, json
from pathlib import Path
import numpy as np
import torch
from local_prompts import H
from local_score import median, score, soft
from student_data import fold, is_val, ratings

torch.set_num_threads(4)
EFF = np.array([0, 0, 1, 2])
KL = lambda P, J: float((J * (np.log(J + 1e-9) - np.log(P + 1e-9))).sum(1).mean())


def fit_head(X, J, l2, prior):
    """Softmax regression to Jev's probabilities; the letter offsets start at the training mean."""
    X, J = torch.tensor(X, dtype=torch.float32), torch.tensor(J, dtype=torch.float32)
    W = torch.zeros(X.shape[1], 4, requires_grad=True)
    b = torch.tensor(np.log(prior + 1e-6), dtype=torch.float32, requires_grad=True)
    opt = torch.optim.LBFGS([W, b], max_iter=200, line_search_fn="strong_wolfe")

    def closure():
        opt.zero_grad()
        loss = -(J * torch.log_softmax(X @ W + b, 1)).sum(1).mean() + l2 * (W ** 2).sum()
        loss.backward()
        return loss
    opt.step(closure)
    return W.detach().numpy(), b.detach().numpy()


def crossfit(F, J, F_, V_, sizes=(0,), seed=0):
    """{size: probabilities for every held-out turn}, each from a head that did not see the turn's session."""
    out, picks = {}, []
    for size in sizes:
        P = np.full_like(J, np.nan)
        for f in range(3):
            tr, va, te = (F_ != f) & ~V_, (F_ != f) & V_, F_ == f
            idx = np.flatnonzero(tr)
            if size:
                idx = np.random.default_rng(seed).permutation(idx)[:size]
            mu, sd = F[idx].mean(0), F[idx].std(0) + 1e-6
            X = (F - mu) / sd / np.sqrt(F.shape[1])
            best = min(((KL(soft(X[va] @ W + b), J[va]), l2, W, b) for l2 in (1e-4, 3e-4, 1e-3, 3e-3, 1e-2)
                        for W, b in [fit_head(X[idx], J[idx], l2, J[idx].mean(0))]), key=lambda t: t[0])
            picks.append(best[1]); P[te] = soft(X[te] @ best[2] + best[3])
        out[size] = P
    return out, picks


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--ettin", type=Path); ap.add_argument("--qwen", type=Path, nargs="*", default=[])
    ap.add_argument("--sizes", default="0"); ap.add_argument("--save")
    o = ap.parse_args()
    R_, arms, rng = ratings(), {}, np.random.default_rng(0)
    turns = json.loads((H / "data/student/turns.json").read_text())
    J = np.array([R_[i] for i in turns]); J = J / J.sum(1, keepdims=True)
    sid = np.array([t.split("#")[0] for t in turns])
    F_, V_ = np.array([fold(s) for s in sid]), np.array([is_val(s) for s in sid])
    test = F_ >= 0
    prior = J[~test].mean(0)
    print(test.sum(), "held-out turns; KL of the mean rating", round(KL(np.tile(prior, (test.sum(), 1)), J[test]), 3))
    if o.ettin:
        zs = {p.stem: np.load(p).reshape(-1, 4) for p in sorted(o.ettin.glob("z_*.npy"))}
        for size in sorted({k.split("_")[1] for k in zs}, key=int):
            S = [soft(z) for k, z in zs.items() if k.split("_")[1] == size]
            name = "Ettin-17m LoRA" + (f", {size} turns" if size != "0" else "")
            for s, p in enumerate(S):
                arms[f"{name}, seed {s}"] = p
            if len(S) > 1:
                arms[f"{name}, {len(S)} seeds averaged"] = np.mean(S, 0)
    order = json.loads((H / "data/local_all/turns.json").read_text()) if o.qwen else []
    back = {t: i for i, t in enumerate(order)}
    ix = np.array([back[t] for t in turns]) if o.qwen else None
    for d in o.qwen:
        for p in sorted(d.glob("h_*.npy")):
            v = p.stem[2:]
            F = np.load(p).reshape(len(order), -1)[ix]; L = np.load(d / f"lp_{v}.npy").reshape(-1, 4)[ix]
            F = np.c_[F - F.mean(1, keepdims=True), L]     # logits carry an arbitrary shared level
            res, picks = crossfit(F, J, F_, V_, [int(s) for s in o.sizes.split(",")])
            print(d.name, v, "penalties", picks)
            for size, P in res.items():
                arms[f"{d.name.split('-')[1]} head" + (f", {size} turns" if size else "")] = P
    base = [k for k in arms if "turns" not in k and "seed 0" not in k and "seed 1" not in k and "seed 2" not in k]
    if len(base) > 1:
        arms["mean of " + " + ".join(base)] = np.mean([arms[k] for k in base], 0)
    b = median(J[test])
    out = {"n": int(test.sum()), "always_routine": {"effort": float((EFF[b] == 0).mean())}, "arms": {}}
    for k, P in arms.items():
        r = {**score(P[test], J[test], sid[test], rng), "kl": KL(P[test], J[test])}; out["arms"][k] = r
        print(f"{k:46s} effort {r['effort']:.3f} [{r['effort_ci'][0]:.3f},{r['effort_ci'][1]:.3f}] rating {r['rating']:.3f} AUC {r['auc_moderate_up']:.3f} "
              f"recall {r['recall_moderate_up']:.2f} false {r['false_moderate_up']:.2f} KL {r['kl']:.3f} picks {r['picks']}")
    if o.save:
        json.dump(out, open(H / o.save, "w"), indent=1)
