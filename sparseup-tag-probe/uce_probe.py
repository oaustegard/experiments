"""Round 7: tag probe and citation retrieval on EG2 vectors and UCE Gemma concepts.

  python3 uce_probe.py fit ARM C [C ...]   # caches results/proba_{ARM}_C{c}.npy (gitignored)
  python3 uce_probe.py report              # -> results/uce_probe.json
  python3 uce_probe.py links               # -> data/links.json from the live store's refs
  python3 uce_probe.py retrieval           # -> results/uce_retrieval.json
"""
import importlib.util, json, sys, time
from pathlib import Path
import numpy as np
import scipy.sparse as sp
from sklearn.preprocessing import normalize
import probe
from common import DATA, load_fixture, memory_module

HERE = Path(__file__).resolve().parent
RESULTS = HERE / "results"
CUT = 0.92278
_s = importlib.util.spec_from_file_location("probe_select", HERE / "select.py")  # stdlib owns `select`
sel = importlib.util.module_from_spec(_s); _s.loader.exec_module(sel)


def features(arm):
    """All 3,457 rows. Arm = kind_view, e.g. uce-binary_full."""
    kind, view = arm.rsplit("_", 1)
    if kind.startswith("eg2"):
        V = np.load(DATA / f"eg2_{view}.npy").astype(np.float64)
        return normalize(V - V.mean(0)) if kind == "eg2-centred" else V
    U = sp.load_npz(DATA / f"uce_{view}.npz").tocsr().astype(np.float64)
    if kind == "uce-binary":
        U.data = (U.data > CUT).astype(np.float64); U.eliminate_zeros()
    elif kind == "uce-top128":
        U.data[:] = 1.0
    return U


def fit(arm, cs):
    Y, _, _ = sel.load_Y()
    fold = np.array(json.loads((RESULTS / "folds.json").read_text())["fold_of"])
    row = [i for i, m in enumerate(load_fixture()["memories"]) if m["labels"]]
    probe.N_JOBS = 1
    for c in cs:
        t0, probe.C = time.time(), float(c)
        if arm.startswith("tfidf"):
            t = json.loads((DATA / "texts.json").read_text())["texts"]
            P = probe.cv_predict_tfidf([t[i] for i in row], Y, fold, 5, arm.split("_")[1])
        else:
            P = probe.cv_predict_fixed(features(arm)[row], Y, fold, 5)
        np.save(RESULTS / f"proba_{arm}_C{float(c):g}.npy", P)
        print(f"{arm} C={c} micro-AP {sel.micro_ap(Y, P):.4f} {time.time() - t0:.0f}s", flush=True)


def report():
    Y, _, _ = sel.load_Y()
    out, best = {"arms": {}, "diffs": {}}, {}
    for arm, cs in sorted(sel.discover_Cs_per_arm().items()):
        grid = {f"{c:g}": sel.micro_ap(Y, sel.load_proba(arm, c)) for c in cs}
        c = max(cs, key=lambda c: grid[f"{c:g}"]); P = best[arm] = sel.load_proba(arm, c)
        out["arms"][arm] = {"C": c, "grid": grid, "micro_ap": grid[f"{c:g}"], "macro_ap": sel.macro_ap(Y, P),
                            "p_at_5": probe.p_at_5(Y, P)}
    ap = {a: v["micro_ap"] for a, v in out["arms"].items()}
    top = lambda pre: max((a for a in ap if a.startswith(pre) and a.endswith("full")), key=ap.get)
    u, e, t = top("uce"), top("eg2"), "tfidf_word+char"
    from joblib import Parallel, delayed
    pairs = ((u, t), (u, e), (e, t), ("uce-scores_full", "uce-binary_full"))
    ds = Parallel(n_jobs=4)(delayed(probe.bootstrap_ci_diff)(Y, best[a], best[b], sel.micro_ap, 100) for a, b in pairs)
    out["diffs"] = {f"{a} - {b}": d for (a, b), d in zip(pairs, ds)}  # 100 resamples over memories
    (RESULTS / "uce_probe.json").write_text(json.dumps(out, indent=1))
    for a, v in out["arms"].items():
        print(f"{a:20s} C={v['C']:<7g} micro {v['micro_ap']:.4f} macro {v['macro_ap']:.4f} P@5 {v['p_at_5']:.4f}", {k: round(x, 3) for k, x in v["grid"].items()})
    for k, v in out["diffs"].items():
        print(k, {x: round(y, 4) for x, y in v.items()})


def links():
    ids = [m["id"] for m in load_fixture()["memories"]]; known = set(ids)
    mem, pairs, t = memory_module(), set(), {}
    for i in range(0, len(ids), 200):
        ch = ids[i:i + 200]
        for r in mem._exec(f"SELECT id, refs, created_at FROM memories WHERE id IN ({','.join('?' * len(ch))})", ch):
            t[r["id"]] = r["created_at"]
            refs = r["refs"] or []
            for x in (json.loads(refs) if isinstance(refs, str) else refs):
                x = x if isinstance(x, str) else (x or {}).get("id") or ""
                hit = [x] if x in known else [i for i in known if len(x) >= 8 and i.startswith(x)]  # refs may be 8-hex prefixes
                if len(hit) == 1 and hit[0] != r["id"]:
                    pairs.add((r["id"], hit[0]))
    (DATA / "links.json").write_text(json.dumps({"pairs": sorted(pairs), "t": t}))
    print(len(pairs), "pairs", len({q for q, _ in pairs}), "queries (round 3: 466, 235)")


def retrieval():
    import retrieval as R
    from sklearn.feature_extraction.text import TfidfVectorizer
    mems = load_fixture()["memories"]; pos = {m["id"]: i for i, m in enumerate(mems)}
    rel = {}
    for q, x in json.loads((DATA / "links.json").read_text())["pairs"]:
        rel.setdefault(pos[q], set()).add(pos[x])
    q = sorted(rel); rels = [rel[i] for i in q]
    idf = lambda M: normalize(M @ sp.diags(np.log(M.shape[0] / np.maximum(np.asarray((M != 0).sum(0)).ravel(), 1))))
    tags = sorted({x for m in mems for x in m["tags"]}); ti = {x: j for j, x in enumerate(tags)}
    r, c = zip(*[(i, ti[x]) for i, m in enumerate(mems) for x in m["tags"]])
    T = sp.csr_matrix((np.ones(len(r)), (r, c)), shape=(len(mems), len(tags)))
    texts = json.loads((DATA / "texts.json").read_text())["texts"]
    X = normalize(sp.hstack([TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=2).fit_transform(texts),
        TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, min_df=2).fit_transform(texts)]).tocsr())
    B = features("uce-binary_full")
    reps = {"tag-binary": normalize(T), "tfidf word+char": X, "eg2_full": features("eg2_full"), "eg2_512": features("eg2_512"),
            "eg2-centred_full": features("eg2-centred_full"), "uce-binary": normalize(B), "uce-binary idf": idf(B),
            "uce-top128 idf": idf(features("uce-top128_full")), "uce-scores": normalize(features("uce-scores_full"))}
    ranks = {}
    for k, M in reps.items():
        s = M[q] @ M.T
        ranks[k] = R.rank_rows(s.toarray() if sp.issparse(s) else s, q)

    def rrf(a, b, k=60):
        o = []
        for x, y in zip(a, b):
            s = np.zeros(len(mems)); w = 1 / (k + np.arange(1, len(mems) + 1)); s[x] += w; s[y] += w; o.append(np.argsort(-s, kind="stable"))
        return o
    ranks["rrf(tag, eg2)"] = rrf(ranks["tag-binary"], ranks["eg2_full"])
    ranks["rrf(uce-binary idf, eg2)"] = rrf(ranks["uce-binary idf"], ranks["eg2_full"])
    m = {k: R.evaluate(v, rels) for k, v in ranks.items()}; base = R.per_query(ranks["eg2_full"], rels)[0]
    d = {k: R.boot_diff(R.per_query(v, rels)[0], base) for k, v in ranks.items() if k != "eg2_full"}
    (RESULTS / "uce_retrieval.json").write_text(json.dumps({"n_queries": len(q), "n_pairs": sum(map(len, rels)), "metrics": m, "recall@10_minus_eg2_full": d}, indent=1))
    for k, v in m.items():
        print(f"{k:26s}", {a: round(b, 3) for a, b in v.items()}, {a: round(b, 3) for a, b in d.get(k, {}).items()})


if __name__ == "__main__":
    c = sys.argv[1]
    fit(sys.argv[2], sys.argv[3:]) if c == "fit" else {"report": report, "links": links, "retrieval": retrieval}[c]()
