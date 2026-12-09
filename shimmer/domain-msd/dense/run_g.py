"""Arm G, step 2: SPECTER3-base alone and z-fused with the sparse arms, on identifier and description queries.

Reads ../cache_scores.npz, ../cache_sparseup_alias.npz (identifier queries, as run_f.py) and cache_g_*.npz
(encode.py). Every choice is made on the dev split, pooled over both query sets (one deployed configuration):
  dense variant = documents raw or alias-rewritten x query instruction none / search / biomed
  partner weight lambda in {0.25, 0.5, ..., 32} (doubling) for the dense side of each fusion
Systems: C (Shimmer + dictionary), SU (stock SparseUp v2 on alias text), F4 = C + SU (lambda 1, as run_f.py),
D (SPECTER3-base), C + D, F4 + D; with cache_g_dense_small.npz present, also Ds (SPECTER3-small, its variant chosen the
same way), C + Ds, F4 + Ds; likewise Dl for SPECTER3-late (cache_g_dense_late.npz, encode_late.py). Scored once on test, per query set, R@10 and MRR, paired bootstrap CIs vs F4 and vs D.
-> ../results/g.json
"""
from __future__ import annotations

import json, sys
from pathlib import Path

import numpy as np

G = Path(__file__).resolve().parent
sys.path.insert(0, str(G.parent))
from lib import HERE, RESULTS, load_fixture, per_query, boot_idx, paired_ci, r4  # noqa: E402
from encode import description_queries, PROMPTS  # noqa: E402

LAM = [0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0]

texts, ident = load_fixture(); N = len(texts)
desc, leak = description_queries(ident)
QS = {"id": ident, "desc": desc}
sc = np.load(HERE / "cache_scores.npz"); su = np.load(HERE / "cache_sparseup_alias.npz")
gs = np.load(G / "cache_g_sparse.npz")
DENSE = {"D": np.load(G / "cache_g_dense.npz")}
for tag, fn in (("Ds", "cache_g_dense_small.npz"), ("Dl", "cache_g_dense_late.npz")):
    if (G / fn).exists():
        DENSE[tag] = np.load(G / fn)
# the recomputed identifier scores must match the cached ones the earlier arms used
assert np.allclose(gs["SC_id"], sc["SC"], atol=1e-4), "Shimmer C drifted"
assert np.corrcoef(gs["SU_id"].ravel(), su["S"].ravel())[0, 1] > 0.9999, "SparseUp drifted"
S = {"id": {"C": sc["SC"], "SU": su["S"]}, "desc": {"C": gs["SC_desc"], "SU": gs["SU_desc"]}}
for qs in ("id", "desc"):
    for dv in ("raw", "alias"):
        for pn in PROMPTS:
            for tag, gd in DENSE.items():
                S[qs][f"{tag}_{dv}_{pn}"] = gd[f"{qs}_{dv}|{pn}"]


def zfuse_n(rows, weights, pool=100):
    cand = np.unique(np.concatenate([np.argsort(-r, kind="stable")[:pool] for r in rows]))
    f = sum(w * (r[cand] - r[cand].mean()) / (r[cand].std() + 1e-9) for r, w in zip(rows, weights))
    out = np.full(len(rows[0]), -np.inf); out[cand] = f
    return out


def system(qs, keys, weights):
    M = [S[qs][k].astype(np.float64) for k in keys]
    if len(keys) == 1:
        return M[0]
    return np.stack([zfuse_n([m[i] for m in M], weights) for i in range(len(M[0]))])


def per(qs, keys, weights, split):
    sel = [i for i, q in enumerate(QS[qs]) if q["split"] == split]
    return per_query(system(qs, keys, weights)[sel], [QS[qs][i] for i in sel], N)


def dev_pooled(keys, weights):
    return np.concatenate([per(qs, keys, weights, "dev") for qs in QS])[:, 0].mean()


def compare(p, base):
    idx = boot_idx(len(p))
    return {m: {k: r4(v) for k, v in paired_ci(p[:, i] - base[:, i], idx).items()} for i, m in enumerate(("r10", "mrr"))}


out = {"queries": {qs: {"dev": sum(q["split"] == "dev" for q in QS[qs]), "test": sum(q["split"] == "test" for q in QS[qs])} for qs in QS},
       "desc_dropped_name_leak": len(leak), "dense_variants_dev": {}, "systems": {}}
# dense variant on dev
for k in S["id"]:
    if k.split("_")[0] in DENSE:
        out["dense_variants_dev"][k] = {"pooled_r10": r4(dev_pooled([k], [1])),
                                        **{qs: r4(per(qs, [k], [1], "dev")[:, 0].mean()) for qs in QS}}
specs = {"C": (["C"], None), "SU": (["SU"], None), "F4": (["C", "SU"], None)}
out["dense_choice"] = {}
for tag in DENSE:
    cand = [k for k in out["dense_variants_dev"] if k.split("_")[0] == tag]
    Dk = max(cand, key=lambda k: out["dense_variants_dev"][k]["pooled_r10"])
    out["dense_choice"][tag] = Dk
    print(tag, "variants (dev pooled R@10):", {k: out["dense_variants_dev"][k]["pooled_r10"] for k in cand}, "->", Dk, flush=True)
    specs.update({tag: ([Dk], None), f"C+{tag}": (["C", Dk], lambda l: [1, l]),
                  f"F4+{tag}": (["C", "SU", Dk], lambda l: [1, 1, l])})
chosen = {}
for name, (keys, wf) in specs.items():
    if wf is None:
        chosen[name] = (keys, [1] * len(keys), None)
        continue
    dv = {l: dev_pooled(keys, wf(l)) for l in LAM}
    lb = max(dv, key=dv.get); chosen[name] = (keys, wf(lb), lb)
    out.setdefault("lambda_dev", {})[name] = {"by_lambda": {str(l): r4(x) for l, x in dv.items()}, "chosen": lb}
test = {name: {qs: per(qs, k, w, "test") for qs in QS} for name, (k, w, _) in chosen.items()}
for name in chosen:
    rec = {}
    for qs in QS:
        p = test[name][qs]
        rec[qs] = {"r10": r4(p[:, 0].mean()), "mrr": r4(p[:, 1].mean())}
        if name != "F4":
            rec[qs]["vs_F4"] = compare(p, test["F4"][qs])
        if name not in ("D",):
            rec[qs]["vs_D"] = compare(p, test["D"][qs])
        if "+" in name:  # fusion vs its dense model alone
            rec[qs]["vs_dense"] = compare(p, test[name.split("+")[-1]][qs])
        for t in ("Ds", "Dl"):  # the same system with SPECTER3-base in place of small / late
            if t in name:
                rec[qs]["vs_base"] = compare(p, test[name.replace(t, "D")][qs])
    both = np.concatenate([test[name][qs] for qs in QS])
    rec["both"] = {"r10": r4(both[:, 0].mean())}
    if name != "F4":
        rec["both"]["vs_F4"] = compare(both, np.concatenate([test["F4"][qs] for qs in QS]))
    out["systems"][name] = {"keys": chosen[name][0], "weights": chosen[name][1], **rec}
    print(f"{name:6s} id {rec['id']['r10']:.4f}  desc {rec['desc']['r10']:.4f}  both {rec['both']['r10']:.4f}",
          "" if name == "F4" else f" vs F4: id {rec['id']['vs_F4']['r10']} desc {rec['desc']['vs_F4']['r10']}",
          "" if "vs_base" not in rec["id"] else f" vs base: id {rec['id']['vs_base']['r10']} desc {rec['desc']['vs_base']['r10']}", flush=True)
# per-form breakdown of identifier queries for the main systems
forms = np.array([q["form"] for q in ident if q["split"] == "test"])
out["id_by_form"] = {n: {f: r4(test[n]["id"][forms == f, 0].mean()) for f in ("catalog", "symbol", "mesh")} for n in chosen}
out["desc_examples_dropped"] = [q["text"] for q in leak[:10]]
json.dump(out, open(RESULTS / "g.json", "w"), indent=1)
