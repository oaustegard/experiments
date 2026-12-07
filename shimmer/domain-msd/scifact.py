"""General-retrieval guard: SciFact nDCG@10 for the arms that change the model (and A, which only rewrites text).
Rewrites SciFact docs and queries exactly as on MSD (the deployed pipeline). -> results/scifact.json"""
import json, pickle, re, sys, time
import numpy as np
from lib import *
from beir import load, prep_qrels
from common import metrics, tie_key, topn

tm = {}
dids, dtext, qids, qtext, qrel = load("scifact"); qidx, ideal, npos, exclude = prep_qrels(dids, qids, qrel); tk = tie_key(dids)
M = load_shimmer(); V = vocab(); cids = concept_ids(); n = len(cids); sq = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
cache = pickle.load(open(HERE / "cache_rewrites.pkl", "rb")); canon, words = cache["canon"], cache["words"]
def rewrite_all(rw):
    t = time.time(); d = [rw(x) for x in dtext]; q = [rw(x) for x in qtext]; return d, q, round(time.time() - t, 1)
dA, qA, tm["rewrite_A_s"] = rewrite_all(Rewriter(canon)); dB, qB, tm["rewrite_B_s"] = rewrite_all(Rewriter(dict(zip(cids, words))))
print("rewritten docs changed:", sum(a != b for a, b in zip(dtext, dA)), "of", len(dtext), flush=True)
tokX = extend_tokenizer(M.tokenizer, words)
Cm = pickle.load(open(HERE / "cache_C.pkl", "rb"))["Cm"]
C0 = M.embedding.tocoo(); Vn = C0.shape[0] + n
Bm = csr_matrix((np.concatenate([C0.data, np.ones(n, np.float32)]), (np.concatenate([C0.row, np.arange(C0.shape[0], Vn)]), np.concatenate([C0.col, np.arange(C0.shape[0], Vn)]))), shape=(Vn, Vn), dtype=np.float32)
runs = {"stock": (M, dtext, qtext), "A": (M, dA, qA), "B": (make_model(Bm, tokX, M), dB, qB), "C": (make_model(Cm, tokX, M), dB, qB)}
if len(sys.argv) > 1:   # D: tag and the min_sim chosen on dev
    from model2vec import StaticModel
    tag = sys.argv[1]; dj = json.load(open(RESULTS / f"d_{tag}.json")); sm = StaticModel.from_pretrained(str(HERE / f"model_{tag}"))
    wd = [sq(canonical(V["concepts"][c])) for c in cids]
    dD, qD, tm["rewrite_D_s"] = rewrite_all(Rewriter(dict(zip(cids, wd))))
    runs["D_" + tag] = (make_model(closed_form(np.asarray(sm.embedding, np.float32), 15, dj["best"]["min_sim"]), sm.tokenizer, M), dD, qD)
per = {}; out = {"n_docs": len(dids), "n_queries": len(qids), "arms": {}, "timing_s": tm}
for a, (model, d, q) in runs.items():
    t = time.time(); S, D = encode_scores(model, d, q); top, _ = topn(S, 100, exclude, tk); nd, rc = metrics(top, qidx, ideal, npos)
    per[a] = nd; tm[f"encode_{a}_s"] = round(time.time() - t, 1); print(a, round(nd.mean(), 4), tm[f"encode_{a}_s"], flush=True)
idx = boot_idx(len(qids))
for a in per:
    e = {"ndcg10": r4(per[a].mean())}
    if a != "stock": e["d_vs_stock"] = {k: r4(v) for k, v in paired_ci(per[a] - per["stock"], idx).items()}
    out["arms"][a] = e
json.dump(out, open(RESULTS / ("scifact.json" if len(sys.argv) < 2 else f"scifact_{sys.argv[1]}.json"), "w"), indent=1)
