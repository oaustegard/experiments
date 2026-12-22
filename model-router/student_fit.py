#!/usr/bin/env python3
"""Fit and score the students that learn Jev's difficulty rating, against the same held-out turns as local_score.py.

    python3 student_fit.py [--ettin data/<job> ...] [--qwen data/<job> ...] [--save results/students.json]

--ettin: a student_job.js result (logits z_<size>_<seed>, already cross-fitted by session fold).
--qwen: a local_job.js result over every turn (data/local_all) with `feat`: a small head is trained here on h_<variant>
and the letter log-probabilities lp_<variant>, with the same folds. The penalty is picked on each fold's validation sessions.
"""
import argparse, json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
import torch
from local_prompts import H
from local_score import fit_offset, median, score, soft
from student_data import fold, is_val, ratings

torch.set_num_threads(1)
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


def fit_fold(a):
    """(size, fold, held-out rows, their probabilities, penalty): the head that did not see this fold's sessions."""
    F, J, F_, V_, size, f, seed = a
    idx, va, te = np.flatnonzero((F_ != f) & ~V_), (F_ != f) & V_, F_ == f
    if size:
        idx = np.random.default_rng(seed).permutation(idx)[:size]
    X = (F - F[idx].mean(0)) / (F[idx].std(0) + 1e-6) / np.sqrt(F.shape[1])
    fits = [(KL(soft(X[va] @ W + b), J[va]), l2, W, b) for l2 in (1e-5, 3e-5, 1e-4, 3e-4, 1e-3) for W, b in [fit_head(X[idx], J[idx], l2, J[idx].mean(0))]]
    _, l2, W, b = min(fits, key=lambda t: t[0])
    return size, f, te, soft(X[te] @ W + b), l2


def crossfit(F, J, F_, V_, pool, sizes=(0,), seed=0):
    out, picks = {z: np.full_like(J, np.nan) for z in sizes}, []
    for size, f, te, P, l2 in pool.map(fit_fold, [(F, J, F_, V_, z, f, seed) for z in sizes for f in range(3)]):
        out[size][te] = P; picks.append(l2)
    return out, picks


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--ettin", type=Path, nargs="*", default=[]); ap.add_argument("--qwen", type=Path, nargs="*", default=[])
    ap.add_argument("--nemotron", type=Path, help="nemotron_job.py results: untrained, heads, and lora_<fold>.json if present")
    ap.add_argument("--sizes", default="0"); ap.add_argument("--pair", help="'arm - arm'"); ap.add_argument("--save")
    o = ap.parse_args()
    R_, arms, rng = ratings(), {}, np.random.default_rng(0)
    turns = json.loads((H / "data/student/turns.json").read_text())
    J = np.array([R_[i] for i in turns]); J = J / J.sum(1, keepdims=True)
    sid = np.array([t.split("#")[0] for t in turns])
    F_, V_ = np.array([fold(s) for s in sid]), np.array([is_val(s) for s in sid])
    test = F_ >= 0
    prior = J[~test].mean(0)
    print(test.sum(), "held-out turns; KL of the mean rating", round(KL(np.tile(prior, (test.sum(), 1)), J[test]), 3))
    for e in o.ettin:
        zs = [np.load(p).reshape(-1, 4) for p in sorted(e.glob("z_*.npy"))]
        size = next(e.glob("z_*.npy")).stem.split("_")[1]
        name = "Ettin-17m" + (f", {size} turns" if size != "0" else "")
        arms |= {f"{name}, seed {i}": soft(z) for i, z in enumerate(zs)}
        arms[name] = np.mean([soft(z) for z in zs], 0)
    pool = ProcessPoolExecutor(4)
    order = json.loads((H / "data/local_all/turns.json").read_text()) if o.qwen else []
    back = {t: i for i, t in enumerate(order)}
    ix = np.array([back[t] for t in turns]) if o.qwen else None
    for d in o.qwen:
        for p in sorted(d.glob("h_*.npy")):
            v = p.stem[2:]
            F = np.load(p).reshape(len(order), -1)[ix]; L = np.load(d / f"lp_{v}.npy").reshape(-1, 4)[ix]
            F = np.c_[F - F.mean(1, keepdims=True), L]     # logits carry an arbitrary shared level
            res, picks = crossfit(F, J, F_, V_, pool, [int(s) for s in o.sizes.split(",")])
            print(d.name, v, "penalties", picks)
            for size, P in res.items():
                arms[f"{d.name.split('-')[1].replace('qwen0', 'qwen0.')} head" + (" +shots" if v.endswith("_shots") else "") + (f", {size} turns" if size else "")] = P
    if o.nemotron:                                      # rows are in data/student order; offsets are fitted on the dev turns
        lay = {"state_sees_own_question": "", "state_sees_no_questions": " shared"}
        for q in ("q4", "bf16"):
            for l, tag in lay.items():
                rd = lambda k, t, w: np.fromfile(o.nemotron / f"{q}_{l}_{k}.bin", t).reshape(len(turns), w).astype(np.float32)
                z, name = rd("z", np.float32, 4), f"nemotron {q}{tag}"
                w = fit_offset(z[~test], J[~test])
                arms[name] = soft(z); arms[name + " +offset"] = soft(z * np.exp(w[0]) + np.r_[0, w[1:]])
                res, picks = crossfit(np.c_[rd("h", np.float16, 4096), z - z.mean(1, keepdims=True)], J, F_, V_, pool, [int(s) for s in o.sizes.split(",")])
                print(name, "penalties", picks)
                for size, P in res.items():
                    arms[name + " head" + (f", {size} turns" if size else "")] = P
        fs = sorted(o.nemotron.glob("lora_*.json"))
        if len(fs) == 3:                                # each fold's epoch is the one with the lowest validation loss
            P = np.full_like(J, np.nan)
            for f in map(lambda x: json.loads(x.read_text()), fs):
                ep = min(f["log"][1:], key=lambda e: e["val_kl"])["epoch"]; print("lora fold", f["fold"], "epoch", ep)
                P[f["test_i"]] = soft(np.array(f["test_z"][str(ep)]))
            arms["nemotron q4 LoRA"] = P
    b = median(J[test])
    out = {"n": int(test.sum()), "always_routine": {"effort": float((EFF[b] == 0).mean())}, "arms": {}}
    for k, P in arms.items():
        r = {**score(P[test], J[test], sid[test], rng), "kl": KL(P[test], J[test])}; out["arms"][k] = r
        print(f"{k:46s} effort {r['effort']:.3f} [{r['effort_ci'][0]:.3f},{r['effort_ci'][1]:.3f}] rating {r['rating']:.3f} AUC {r['auc_moderate_up']:.3f} "
              f"recall {r['recall_moderate_up']:.2f} false {r['false_moderate_up']:.2f} KL {r['kl']:.3f} picks {r['picks']}")
    if o.pair:                                          # paired differences in effort agreement, resampling sessions
        a, c = o.pair.split(" - ")
        ok = lambda k: (EFF[median(arms[k][test])] == EFF[b]) * 1.0
        d, u = ok(a) - ok(c), [np.flatnonzero(sid[test] == s) for s in np.unique(sid[test])]
        bs = [d[np.concatenate([u[k] for k in rng.integers(0, len(u), len(u))])].mean() for _ in range(1000)]
        out["pair"] = {"arms": o.pair, "diff": float(d.mean()), "ci": [float(x) for x in np.percentile(bs, [2.5, 97.5])]}
        m = np.abs(J[test][:, 2:].sum(1) - 0.5)
        out["by_jev_margin"] = {f"{lo}-{hi}": {"n": int(((m >= lo) & (m < hi)).sum()), "effort": float(ok(a)[(m >= lo) & (m < hi)].mean())}
                                for lo, hi in ((0, .1), (.1, .25), (.25, .51))}
        e = EFF[median(arms[a][test])]
        out["lower"], out["higher"] = float((e < EFF[b]).mean()), float((e > EFF[b]).mean())
        print({k: out[k] for k in ("pair", "by_jev_margin", "lower", "higher")})
    if o.save:
        json.dump(out, open(H / o.save, "w"), indent=1)
