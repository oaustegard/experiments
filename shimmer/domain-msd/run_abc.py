"""Arms A, B, C on the MSD fixture. Tunes C's edge weight on the dev split, scores on test. -> results/abc.json"""
import itertools, json, pickle, time
import numpy as np
from lib import *
from lib import _ascii

T0 = time.time(); tm = {}
def lap(k, t): tm[k] = round(time.time() - t, 2); print(k, tm[k], "s", flush=True)

texts, queries = load_fixture(); N = len(texts)
dev = [q for q in queries if q["split"] == "dev"]; test = [q for q in queries if q["split"] == "test"]
V = vocab(); cids = concept_ids(); n = len(cids)
M = load_shimmer(); tok0 = M.tokenizer; C0 = M.embedding.tocsr(); V0 = C0.shape[0]

# ---- A: alias rewrite to a canonical surface string
t = time.time()
canon = {c: canonical(V["concepts"][c]) for c in cids}
rwA = Rewriter(canon)
docsA = [rwA(x) for x in texts]; qA = [rwA(q["text"]) for q in queries]
lap("A_rewrite", t)
# ---- B/C: rewrite to a new whole-word token
words = token_names(n); rwB = Rewriter(dict(zip(cids, words)))
docsB = [rwB(x) for x in texts]; qB = [rwB(q["text"]) for q in queries]
pickle.dump({"canon": canon, "words": words, "docsA": docsA, "qA": qA, "docsB": docsB, "qB": qB}, open(HERE / "cache_rewrites.pkl", "wb"))
changed = sum(a != b for a, b in zip(texts, docsA)); print("docs changed by rewrite", changed, "of", N)

def score(model, d, q, idxs):
    S, D = encode_scores(model, d, [q_ for q_ in q]); return S

def evalq(S, qs_all, which):
    sel = [i for i, q in enumerate(qs_all) if q["split"] == which]
    return sel, per_query(S[sel], [qs_all[i] for i in sel], N)

res = {"config": {}, "arms": {}, "timing_s": tm}
# stock
t = time.time(); S0, D0 = encode_scores(M, texts, [q["text"] for q in queries]); lap("stock_encode", t)
selT = [i for i, q in enumerate(queries) if q["split"] == "test"]; selD = [i for i, q in enumerate(queries) if q["split"] == "dev"]
perT = {"stock": per_query(S0[selT], test, N)}; perD = {"stock": per_query(S0[selD], dev, N)}
print("stock test", perT["stock"].mean(0), "dev", perD["stock"].mean(0))
# bm25 baselines (raw and on rewritten text)
t = time.time(); Sbm, _ = bm25_scores(texts, [q["text"] for q in queries]); lap("bm25_raw", t)
SbmA, _ = bm25_scores(docsA, qA)
perT["bm25"] = per_query(Sbm[selT], test, N); perT["bm25_alias"] = per_query(SbmA[selT], test, N)
perD["bm25"] = per_query(Sbm[selD], dev, N); perD["bm25_alias"] = per_query(SbmA[selD], dev, N)

# A
t = time.time(); SA, _ = encode_scores(M, docsA, qA); lap("A_encode", t)
perT["A"] = per_query(SA[selT], test, N); perD["A"] = per_query(SA[selD], dev, N)

# B: diagonal-only rows
def extend(C, n_new):
    C = C.tocoo(); Vn = C.shape[0] + n_new
    r = np.concatenate([C.row, np.arange(C.shape[0], Vn)]); c = np.concatenate([C.col, np.arange(C.shape[0], Vn)])
    v = np.concatenate([C.data, np.ones(n_new, np.float32)])
    return r, c, v, Vn
tokX = extend_tokenizer(tok0, words)
r, c, v, Vn = extend(C0, n)
t = time.time(); MB = make_model(csr_matrix((v, (r, c)), shape=(Vn, Vn), dtype=np.float32), tokX, M)
SB, _ = encode_scores(MB, docsB, qB); lap("B_build_encode", t)
perT["B"] = per_query(SB[selT], test, N); perD["B"] = per_query(SB[selD], dev, N)
# sanity: new tokens are whole-word
assert tokX.encode("msdc0007").ids == [30000 + 7]

# C: dictionary edges. tokens of each concept's names / symbol / HGNC name
hg = {r_["hgnc_id"]: r_ for r_ in csv.DictReader(open(HERE / "data" / "hgnc.txt"), delimiter="\t")}
toks = M.tokens
def concept_tokens(pieces):
    out = []
    for cid in cids:
        cc = V["concepts"][cid]; strs = []
        for a in cc["catalog_names"]: strs += catalog_surfaces(a)
        if cc["symbol"]: strs.append(cc["symbol"])
        if cc["hgnc"] and cc["hgnc"] in hg: strs.append(hg[cc["hgnc"]]["name"])
        ids = set()
        for s_ in strs:
            for i in tok0.encode(_ascii(s_)).ids:
                w = toks[i]
                if i == 0 or (w.startswith("##") and not pieces) or len(w.lstrip("#")) < 3 or w.lstrip("#").isdigit(): continue
                ids.add(i)
        out.append(sorted(ids))
    df = {}
    for ids in out:
        for i in ids: df[i] = df.get(i, 0) + 1
    return out, df
def build_C(w, mode, pieces, maxdf=5):
    ids, df = concept_tokens(pieces); d0 = C0.diagonal()
    rr, cc, vv = [], [], []
    for k, il in enumerate(ids):
        for i in il:
            if df[i] > maxdf or d0[i] <= 0: continue
            rr.append(V0 + k); cc.append(i); vv.append(w)                    # concept row codes its name tokens
            if mode == "both": rr.append(i); cc.append(V0 + k); vv.append(w * d0[i])  # and the name token codes the concept
    return csr_matrix((np.concatenate([v, vv]), (np.concatenate([r, rr]), np.concatenate([c, cc]))), shape=(Vn, Vn), dtype=np.float32), len(vv)
sweep = []
tC = time.time()
for w_, mode, pieces in itertools.product([0.1, 0.25, 0.5, 1.0], ["fwd", "both"], [False, True]):
    Cm, ne = build_C(w_, mode, pieces); MC = make_model(Cm, tokX, M); S, _ = encode_scores(MC, docsB, qB)
    p = per_query(S[selD], dev, N); sweep.append({"w": w_, "mode": mode, "pieces": pieces, "edges": ne, "dev_r10": r4(p[:, 0].mean()), "dev_mrr": r4(p[:, 1].mean())})
    print(sweep[-1], flush=True)
lap("C_sweep_total", tC)
best = max(sweep, key=lambda s: (s["dev_r10"], s["dev_mrr"]))
print("best on dev", best)
Cm, ne = build_C(best["w"], best["mode"], best["pieces"]); MC = make_model(Cm, tokX, M); SC, _ = encode_scores(MC, docsB, qB)
perT["C"] = per_query(SC[selT], test, N); perD["C"] = per_query(SC[selD], dev, N)
pickle.dump({"Cm": Cm, "best": best}, open(HERE / "cache_C.pkl", "wb"))

res["config"] = {"dev_queries": len(dev), "test_queries": len(test), "n_concepts": n, "C_sweep_grid": "w{0.1,0.25,0.5,1.0} x mode{fwd,both} x pieces{no,yes}, maxdf 5, selected on dev R@10 then MRR",
                 "C_best": best, "docs_changed_by_rewrite": changed, "canonical_example": {c: canon[c] for c in cids[:8]}}
res["C_sweep"] = sweep
for a in perT:
    res["arms"][a] = {"test": summarize(perT[a], test, perT["stock"] if a != "stock" else None),
                      "dev": summarize(perD[a], dev, perD["stock"] if a != "stock" else None)}
for a in ("B", "C"):
    res["arms"][a]["test_vs_A"] = summarize(perT[a], test, perT["A"])["all"]
res["arms"]["A"]["test_vs_bm25_alias"] = summarize(perT["A"], test, perT["bm25_alias"])["all"]
np.savez(HERE / "cache_scores.npz", S0=S0, SA=SA, SB=SB, SC=SC, Sbm=Sbm, SbmA=SbmA)
json.dump(res, open(RESULTS / "abc.json", "w"), indent=1)
tm["total"] = round(time.time() - T0, 1)
for a in perT: print(a, "test all r10 %.4f mrr %.4f" % tuple(perT[a].mean(0)), "dev r10 %.4f" % perD[a][:, 0].mean(),
                    ("d vs stock", res["arms"][a]["test"]["all"].get("d_r10")) if a != "stock" else "")
print("total", tm["total"])
