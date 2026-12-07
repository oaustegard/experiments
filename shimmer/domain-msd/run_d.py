"""Arm D: distill a model2vec StaticModel from a biomedical teacher with the concept tokens in its vocabulary, closed form -> Shimmer.
Usage: python3 run_d.py [teacher] [tag]     -> results/d_<tag>.json, model_<tag>/ (static table, not for commit)
"""
import json, re, sys, time, resource
import numpy as np
from lib import *

teacher = sys.argv[1] if len(sys.argv) > 1 else "NeuML/pubmedbert-base-embeddings"
tag = sys.argv[2] if len(sys.argv) > 2 else "pubmedbert"
with_concepts = (sys.argv[3] if len(sys.argv) > 3 else "1") == "1"
def cpu():  # process + children CPU seconds
    r = resource.getrusage(resource.RUSAGE_SELF); return r.ru_utime + r.ru_stime
T0, C0_ = time.time(), cpu(); tm = {}
texts, queries = load_fixture(); N = len(texts)
dev = [q for q in queries if q["split"] == "dev"]; test = [q for q in queries if q["split"] == "test"]
selT = [i for i, q in enumerate(queries) if q["split"] == "test"]; selD = [i for i, q in enumerate(queries) if q["split"] == "dev"]
V = vocab(); cids = concept_ids()
sq = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
words = [sq(canonical(V["concepts"][c])) for c in cids]
# distill() unrolled so the teacher pass can checkpoint: same calls, same order as model2vec.distill.distillation.distill_from_model
import os
from transformers import AutoModel, AutoTokenizer
from model2vec.distill.distillation import _prepare_tokenizer, _create_static_model
from model2vec.distill.inference import create_embeddings, compute_weights, apply_pca
from model2vec.tokenizer import turn_tokens_into_ids
from skeletoken.external.transformers import reshape_embeddings
t, c0 = time.time(), cpu()
hf_tok = AutoTokenizer.from_pretrained(teacher); hf_model = AutoModel.from_pretrained(teacher)
orig_tm, new_tm = _prepare_tokenizer(hf_tok, sorted(set(words)) if with_concepts else None, None)
token_ids = turn_tokens_into_ids(new_tm.sorted_vocabulary, orig_tm)
hf_model = reshape_embeddings(hf_model, orig_tm)
CK = HERE / f"ckpt_{tag}"; CK.mkdir(exist_ok=True); CH = 2048; parts = []
for k, a in enumerate(range(0, len(token_ids), CH)):
    f = CK / f"chunk_{k:03d}.npy"
    if not f.exists():
        tt = time.time(); np.save(f, create_embeddings(tokenized=token_ids[a:a + CH], model=hf_model, device="cpu", pad_token_id=orig_tm.pad_token_id or 0))
        print(f"chunk {k} ({a + CH}/{len(token_ids)}) {time.time() - tt:.0f}s", flush=True)
    parts.append(np.load(f))
emb = np.concatenate(parts); w_ = compute_weights(len(emb), sif_coefficient=1e-4); emb = apply_pca(emb, 256) * w_[:, None]
cfg = {"model_type": "model2vec", "architectures": ["StaticModel"], "tokenizer_name": teacher, "apply_pca": 256, "sif_coefficient": 1e-4,
       "hidden_dim": emb.shape[1], "seq_length": 1000000, "normalize": True, "pooling": "mean"}
sm = _create_static_model(embeddings=emb.astype(np.float32), tokenizer_model=new_tm, config=cfg, model_name=teacher)
tm["distill_wall_s"] = round(time.time() - t, 1); tm["distill_cpu_s"] = round(cpu() - c0, 1); print(tm, flush=True)
sm.save_pretrained(str(HERE / f"model_{tag}"))
E_ = np.asarray(sm.embedding, dtype=np.float32); print("table", E_.shape, flush=True)
tok = sm.tokenizer
inv = {w: i for i, w in enumerate(sm.tokens)}
miss = [w for w in words if w not in inv]; print("concept words missing from distilled vocab:", len(miss), flush=True)
rw = Rewriter(dict(zip(cids, words))) if with_concepts else Rewriter({c: sq(canonical(V["concepts"][c])) for c in cids})
t = time.time(); docsD = [rw(x) for x in texts]; qD = [rw(q["text"]) for q in queries]; tm["rewrite_s"] = round(time.time() - t, 1)
# the stock shimmer model object gives the k1 / norm_coefficient / length_exponent defaults
M = load_shimmer(); res = {"teacher": teacher, "with_concepts": with_concepts, "timing": tm, "table_shape": list(E_.shape), "n_missing": len(miss), "sweep": []}
Smats = {}
tc = time.time(); c0 = cpu()
for ms in (0.4, 0.5, 0.6, 0.7):
    t = time.time(); C = closed_form(E_, 15, ms); tcf = time.time() - t
    MD = make_model(C, tok, M); S, D = encode_scores(MD, docsD, qD); Smats[ms] = S
    p = per_query(S[selD], dev, N)
    res["sweep"].append({"min_sim": ms, "nnz": int(C.nnz), "nnz_per_row": round(C.nnz / C.shape[0], 2), "closed_form_s": round(tcf, 1),
                         "dev_r10": r4(p[:, 0].mean()), "dev_mrr": r4(p[:, 1].mean()), "doc_nnz_mean": round(float(D.nnz / D.shape[0]), 1)})
    print(res["sweep"][-1], flush=True)
tm["closed_form_sweep_wall_s"] = round(time.time() - tc, 1)
best = max(res["sweep"], key=lambda s: (s["dev_r10"], s["dev_mrr"])); res["best"] = best; print("best", best)
S = Smats[best["min_sim"]]
base = np.load(HERE / "cache_scores.npz")
pst = per_query(base["S0"][selT], test, N)
pD = per_query(S[selT], test, N); pdD = per_query(S[selD], dev, N); pAt = per_query(base["SA"][selT], test, N)
res["test"] = summarize(pD, test, pst); res["test_vs_A"] = summarize(pD, test, pAt)["all"]
res["dev"] = summarize(pdD, dev, per_query(base["S0"][selD], dev, N))
np.save(HERE / f"cache_S_{tag}.npy", S)
tm["total_wall_s"] = round(time.time() - T0, 1); tm["total_cpu_s"] = round(cpu() - C0_, 1)
json.dump(res, open(RESULTS / f"d_{tag}.json", "w"), indent=1)
print("D test all", res["test"]["all"], "vs A", res["test_vs_A"]["d_r10"], tm)
