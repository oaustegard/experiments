"""ArguAna final scoring: config tuned on training-prefixed pairs, held-out check on
validation-prefixed pairs, then the BEIR test qrels (pytrec_eval ndcg_cut.10).

Exact score ties happen (109 reply texts appear twice in the corpus under different ids), and
pytrec_eval breaks ties by doc id. To keep ids out of the ranking the test score is the mean
over 10 runs with a tiny seeded jitter added to the scores."""
import json, collections, numpy as np
from arguana import *
from common import *

G = Arg()
corpus, queries, qrels = load("arguana")
st = json.load(open(CACHE / "arg2_tuned2.json")); w, kw = st["w"], st["kw"]
rpos = {r: i for i, r in enumerate(G.rids)}
qids = list(qrels["test"])
qrow = np.array([G.apos[rpos[q]] for q in qids])
SEEDS = range(10)

def test_score(F):
    Fq = F[qrow].astype(np.float64)
    vals, pers = [], []
    for s in SEEDS:
        J = Fq + 1e-7 * np.random.RandomState(s).rand(*Fq.shape)
        run = topk_run(J, qids, G.dids, 100)
        # trec_eval reads scores as 32-bit floats, which would erase the jitter: emit ranks instead
        run = {q: {d: float(100 - i) for i, d in enumerate(sorted(r, key=r.get, reverse=True))} for q, r in run.items()}
        t, per = ndcg10(qrels["test"], run, per_query=True)
        vals.append(t); pers.append(per)
    per = {q: float(np.mean([p[q] for p in pers])) for q in qids}
    return float(np.mean(vals)), float(np.min(vals)), float(np.max(vals)), per

def raw(wv, cue):
    S = sum(wk * G.Z[k] for k, wk in wv.items() if wk)
    ok = G.selfcol >= 0; S[np.where(ok)[0], G.selfcol[ok]] = -1e9
    if cue:
        nb = np.setdiff1d(np.arange(G.nd), G.B); S[:, nb] -= kw["pen"]
    return S

out = {"config": {"weights": w, **kw}, "n_points": int(len(G.A)), "n_reply_candidates": int(len(G.B)),
       "n_train_pairs": int(len(G.TR[0])), "n_val_pairs": int(len(G.VA[0])), "n_test_queries": len(qids),
       "n_test_queries_not_in_corpus": sum(1 for q in qids if q not in corpus), "tie_break_seeds": len(SEEDS)}
arms = {
    "bm25_only": lambda: raw({"bm25": 1}, False),
    "fused_views": lambda: raw({k: v for k, v in w.items() if k != "refnext"}, False),
    "fused_plus_reply_cue": lambda: raw(w, True),
    "matched": lambda: G.score_matrix(w, **kw),
}
# reply texts that occur more than once in the corpus (label-free)
cnt = collections.Counter(d["text"].strip() for d in corpus.values())
out["n_duplicated_texts"] = sum(1 for v in cnt.values() if v > 1)
for name, mk in arms.items():
    F = mk()
    t, lo, hi, per = test_score(F)
    out[name] = {"train_pairs": round(pair_score(F, G.TR)[0], 2), "val_pairs": round(pair_score(F, G.VA)[0], 2),
                 "train_top1": round(pair_score(F, G.TR)[1], 2), "val_top1": round(pair_score(F, G.VA)[1], 2),
                 "test": round(t, 2), "test_min_seed": round(lo, 2), "test_max_seed": round(hi, 2)}
    print(name, out[name], flush=True)
    if name == "matched":
        dup = np.array([any(cnt[corpus[d]["text"].strip()] > 1 for d in qrels["test"][q] if d in corpus) for q in qids])
        v = np.array([per[q] for q in qids])
        out["matched"]["test_reply_text_unique"] = {"n": int((~dup).sum()), "ndcg10": round(float(v[~dup].mean()), 2)}
        out["matched"]["test_reply_text_duplicated"] = {"n": int(dup.sum()), "ndcg10": round(float(v[dup].mean()), 2)}
        json.dump(per, open(RESULTS / "arguana_per_query.json", "w"))
        print(out["matched"])
isb_true = np.array([d.endswith("b") for d in G.dids]); nt = np.array([not d.startswith("test") for d in G.dids])
out["reply_cue_accuracy_nontest_pct"] = round(100 * float((G.isb[nt] == isb_true[nt]).mean()), 2)
va_c = G.VA[1]; out["val_true_reply_flagged_as_reply_pct"] = round(100 * float(np.isin(va_c, G.B).mean()), 2)
save_json("arguana.json", out)
