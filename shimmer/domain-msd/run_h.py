"""Arm H: hierarchy nodes as extra dimensions on top of arm C. -> results/h.json

Needs run_abc.py (cache_rewrites.pkl, cache_C.pkl) and hier_sources.py (data/hier.json).
Node tokens msdfNNNN: one per kept hierarchy node, per source (mesh, hgnc). Arms:
  H0      family names in text add their node token (original words kept); node rows diagonal only
  H(a)    + each concept row codes its ancestors at a**depth (documents only: Shimmer queries are inference-free)
  Hd(a,k) as H(a) with ancestors of depth <= k
  S(a)    symmetric: queries also expanded, concept token -> ancestors at a**depth
  topk    document vectors truncated to their k largest dimensions
Query sets: identifier (the 260/115 catalog/symbol/MeSH queries), fam_mesh and fam_hgnc (one per kept node with
>= 2 fixture concepts; relevant = union of member concepts' documents). Split by node-name hash, 30% dev.
"""
import hashlib, itertools, json, pickle, re, time
import numpy as np
from scipy.sparse import csr_matrix
from lib import *

T0 = time.time()
texts, queries = load_fixture(); N = len(texts)
V = vocab(); cids = concept_ids(); n = len(cids); kidx = {c: k for k, c in enumerate(cids)}
H = json.load(open(HERE / "data" / "hier.json"))
rw = pickle.load(open(HERE / "cache_rewrites.pkl", "rb")); Cm = pickle.load(open(HERE / "cache_C.pkl", "rb"))["Cm"].tocoo()
M = load_shimmer(); tok0 = M.tokenizer; V0 = 30000; Vc = Cm.shape[0]
# fixture concept -> relevant docs (from the identifier queries)
rel_of = {}
for q in queries:
    rel_of[cids[q["idx"]]] = q["rel"]
fixture = set(rel_of)

# ---------------------------------------------------------------- nodes
GENERIC_FRAC = 0.2
nodes = []            # (src, name)
anc = {}              # (src, cid) -> [(node_i, depth)]
for src in ("mesh", "hgnc"):
    cover = {}
    for cid, al in H[src].items():
        for nm, d in al: cover.setdefault(nm, set()).add(cid)
    lim = GENERIC_FRAC * len(H[src])
    keep = sorted(nm for nm, s in cover.items() if len(s) <= lim)
    base = len(nodes); nodes += [(src, nm) for nm in keep]; ni = {nm: base + i for i, nm in enumerate(keep)}
    for cid, al in H[src].items():
        anc[(src, cid)] = [(ni[nm], d) for nm, d in al if nm in ni]
    print(src, "nodes kept", len(keep), "dropped as generic", len(cover) - len(keep), "limit", lim)
NN = len(nodes); ftok = [f"msdf{i:04d}" for i in range(NN)]


def variants(src, nm):
    out = {nm}
    if src == "mesh" and ", " in nm:
        a, b = nm.split(", ", 1); out.add(b + " " + a)
    for v in list(out):
        if v.endswith("s") and len(v) > 6: out.add(v[:-1])
    return {v for v in out if len(v) >= 5}


pats = []
for i, (src, nm) in enumerate(nodes):
    for v in sorted(variants(src, nm), key=len, reverse=True):
        pats.append((re.compile(r"(?<![\w-])" + re.escape(v) + r"(?![\w-])", re.I), i))


def fam_tokens(text, srcs):
    out = []
    for p, i in pats:
        if nodes[i][0] in srcs:
            out += [ftok[i]] * len(p.findall(text))
    return out


# ---------------------------------------------------------------- family queries
def split_of(name):
    return "dev" if int(hashlib.sha1(name.encode()).hexdigest(), 16) % 10 < 3 else "test"


fam_q = {"mesh": [], "hgnc": []}
for i, (src, nm) in enumerate(nodes):
    members = [cid for cid in fixture if any(j == i for j, _ in anc.get((src, cid), []))]
    if len(members) < 2:
        continue
    text = nm if src != "mesh" or ", " not in nm else (lambda a, b: b + " " + a)(*nm.split(", ", 1))
    rel = set().union(*(rel_of[c] for c in members))
    fam_q[src].append({"node": i, "form": "family", "text": text, "rel": rel, "split": split_of(src + ":" + nm),
                       "members": len(members)})
for s in fam_q: print("family queries", s, len(fam_q[s]), "dev", sum(q["split"] == "dev" for q in fam_q[s]))

# rewritten family query text through the concept rewriter, like the identifier queries
words = rw["words"]; rwB = Rewriter(dict(zip(cids, words)))
qsets = {"ident": [dict(q, textB=rw["qB"][j]) for j, q in enumerate(queries)]}
for s in fam_q: qsets["fam_" + s] = [dict(q, textB=rwB(q["text"])) for q in fam_q[s]]

# ---------------------------------------------------------------- model building
tokX = extend_tokenizer(tok0, words + ftok); assert tokX.encode(ftok[3]).ids == [Vc + 3]
Vt = Vc + NN


def build(srcs, a, maxd=99):
    r = [Cm.row, np.arange(Vc, Vt)]; c = [Cm.col, np.arange(Vc, Vt)]; v = [Cm.data, np.ones(NN, np.float32)]
    rr, cc, vv = [], [], []
    if a > 0:
        for (src, cid), al in anc.items():
            if src not in srcs: continue
            for j, d in al:
                if d <= maxd:
                    rr.append(V0 + kidx[cid]); cc.append(Vc + j); vv.append(a ** d)
    if rr:
        r.append(np.array(rr)); c.append(np.array(cc)); v.append(np.array(vv, np.float32))
    return csr_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))), shape=(Vt, Vt), dtype=np.float32), len(rr)


def qexpand(srcs, a, maxd=99):
    rr, cc, vv = [], [], []
    for (src, cid), al in anc.items():
        if src not in srcs: continue
        for j, d in al:
            if d <= maxd: rr.append(V0 + kidx[cid]); cc.append(Vc + j); vv.append(a ** d)
    return csr_matrix((vv, (rr, cc)), shape=(Vt, Vt), dtype=np.float32)


def doc_texts(srcs):
    if not srcs: return rw["docsB"]
    return [d + " " + " ".join(fam_tokens(t, srcs)) for d, t in zip(rw["docsB"], texts)]


def q_texts(qs, srcs):
    return [q["textB"] + (" " + " ".join(fam_tokens(q["text"], srcs)) if srcs else "") for q in qs]


def topk_rows(D, k):
    D = D.tocsr(); out = D.copy()
    for i in range(D.shape[0]):
        s, e = D.indptr[i], D.indptr[i + 1]
        if e - s > k:
            seg = out.data[s:e]; cut = np.partition(seg, -k)[-k]; seg[seg < cut] = 0
    out.eliminate_zeros(); return out


def run(Cmat, srcs, Qexp=None, k=None):
    model = make_model(Cmat, tokX, M); D = model.encode_document(doc_texts(srcs))
    if k: D = topk_rows(D, k)
    out = {"nnz_doc": round(D.nnz / N, 1)}
    for name, qs in qsets.items():
        Q = model.encode_query(q_texts(qs, srcs))
        if Qexp is not None: Q = Q + Q @ Qexp
        S = (Q @ D.T).toarray().astype(np.float32)
        out[name] = {sp: per_query(S[[i for i, q in enumerate(qs) if q["split"] == sp]],
                                   [q for q in qs if q["split"] == sp], N) for sp in ("dev", "test")}
    return out


R = {}
C_base, _ = build((), 0)
R["C"] = run(C_base, ())
SRC = {"mesh": ("mesh",), "hgnc": ("hgnc",), "both": ("mesh", "hgnc")}
for sname, srcs in SRC.items():
    R[f"H0_{sname}"] = run(C_base, srcs)
    for a in (0.1, 0.25, 0.5, 0.75, 1.0):
        Cmat, ne = build(srcs, a); R[f"H_{sname}_{a}"] = run(Cmat, srcs); R[f"H_{sname}_{a}"]["edges"] = ne
        R[f"S_{sname}_{a}"] = run(Cmat, srcs, Qexp=qexpand(srcs, a))
        for md in (1, 2):
            R[f"Hd{md}_{sname}_{a}"] = run(build(srcs, a, md)[0], srcs)
    print(sname, "done", round(time.time() - T0, 1), flush=True)
# BM25 reference on family queries (raw text)
Sb = {}
for name, qs in qsets.items():
    S, _ = bm25_scores(texts, [q["text"] for q in qs])
    Sb[name] = {sp: per_query(S[[i for i, q in enumerate(qs) if q["split"] == sp]], [q for q in qs if q["split"] == sp], N) for sp in ("dev", "test")}
R["bm25_raw"] = Sb


# ---------------------------------------------------------------- summaries
def m(per): return r4(per[:, 0].mean()) if len(per) else None


def ci(a, b):
    if not len(a): return None
    return {k_: r4(v_) for k_, v_ in paired_ci(a[:, 0] - b[:, 0], boot_idx(len(a))).items()}


def famavg(r, sp):
    """dev selection score: mean R@10 over both family sets, identifier set as a guard."""
    return np.mean([m(r["fam_mesh"][sp]), m(r["fam_hgnc"][sp])])


table = {}
for arm, r in R.items():
    e = {"nnz_doc": r.get("nnz_doc"), "edges": r.get("edges")}
    for qs in qsets:
        e[qs] = {"dev": m(r[qs]["dev"]), "test": m(r[qs]["test"]), "test_mrr": r4(r[qs]["test"][:, 1].mean())}
        if arm != "C": e[qs]["d_test_vs_C"] = ci(r[qs]["test"], R["C"][qs]["test"])
    table[arm] = e
# dev-chosen alpha per source (family-set mean on dev, ties -> smaller alpha)
choice = {}
for sname in SRC:
    cands = [(famavg(R[f"H_{sname}_{a}"], "dev"), -a, a) for a in (0.1, 0.25, 0.5, 0.75, 1.0)]
    choice[sname] = max(cands)[2]
# truncation by top-k on C and the dev-chosen both-source arm
best_both, _ = build(SRC["both"], choice["both"])
trunc = {}
for k in (8, 16, 32, 64, 128):
    for nm, (Cmat, srcs) in {"C": (C_base, ()), "H_both": (best_both, SRC["both"])}.items():
        r = run(Cmat, srcs, k=k); trunc[f"{nm}_top{k}"] = {qs: m(r[qs]["test"]) for qs in qsets} | {"nnz_doc": r["nnz_doc"]}
        trunc[f"{nm}_top{k}"]["d_ident_vs_full"] = ci(r["ident"]["test"], (R["C"] if nm == "C" else R[f"H_both_{choice['both']}"])["ident"]["test"])
out = {"config": {"generic_frac": GENERIC_FRAC, "n_nodes": NN, "nodes_by_src": {s: sum(1 for x in nodes if x[0] == s) for s in ("mesh", "hgnc")},
                  "n_queries": {k_: {sp: sum(q["split"] == sp for q in v_) for sp in ("dev", "test")} for k_, v_ in qsets.items()},
                  "dev_choice_alpha": choice, "family_queries": {s: [{"text": q["text"], "split": q["split"], "members": q["members"], "n_rel": len(q["rel"])} for q in fam_q[s]] for s in fam_q}},
       "arms": table, "truncation_topk": trunc, "seconds": round(time.time() - T0, 1)}
json.dump(out, open(RESULTS / "h.json", "w"), indent=1)
pickle.dump({a: {qs: R[a][qs]["test"] for qs in qsets} for a in R}, open(HERE / "cache_h_per.pkl", "wb"))
print(json.dumps(out["config"]["dev_choice_alpha"]), out["seconds"], "s")
for arm in ["C", "bm25_raw"] + [a for a in table if a not in ("C", "bm25_raw") and (a.startswith("H0") or a.startswith("H_") or a.startswith("S_"))]:
    e = table[arm]; print(f"{arm:16s}", " ".join(f"{qs} {e[qs]['test']:.3f}/{e[qs]['dev']:.3f}" for qs in qsets), "nnz", e["nnz_doc"])
for k_, v_ in trunc.items(): print(k_, v_)
