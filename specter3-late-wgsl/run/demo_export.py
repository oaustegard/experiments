"""Data for the demo page (web/index.html): the alias rewriter's tables and the compressed MSD document index.

    python3 run/demo_export.py rewrite     # web/rewrite.json + test/rewrite_cases.json (+ out/rewrite_docs.json)
    python3 run/demo_export.py index       # out/msd-index.bin + web/msd-docs.json + test/index_cases.json
    python3 run/demo_export.py measure     # results/demo.json: the page's configuration on the MSD test queries
    python3 run/demo_export.py page_cases  # test/page_cases.json: top-10s test/page_check.mjs expects from the page

The 1,241 MSD documents were indexed after alias rewriting (shimmer/domain-msd: every tagged surface form of a
catalog concept replaced by its canonical name), so the page has to rewrite a query the same way before encoding
it. rewrite.json holds what web/rewrite.js needs to do that: the tagger's alias and block keys, the case-free keys
and the canonical name per concept.

The index is remex 2.2.1's centred 2-bit RemexIndex (seed 42) over the late model's token vectors of those
documents, the configuration shimmer/domain-msd/RESULTS.md measures at 13.1 KB per document. Its search score for
query token q against document token t is

    q . Y_t + b_t,     Y_t = unrotate(c[codes_t]) * s_t + mu

(Quantizer._score_vectors). unrotate is linear, so with M = unrotate(I) the page computes q' = q M^T once per query
token and scores s_t * (q' . c[codes_t]) + b_t + q . mu. The binary file (little-endian) holds, in order:
    header   4 u32: magic 0x3158534d ("MSX1"), dim 128, n_docs, n_tok
    M        128 x 128 f32
    mu       128 f32
    c        4 f32 (the 2-bit centroids)
    doff     n_docs + 1 u32 (token offsets)
    s        n_tok f32
    b        n_tok f32
    codes    n_tok x 8 u32 (dimension j of a token at bits 2*(j % 16) of word j / 16)
"""
from __future__ import annotations

import json
import pickle
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent.parent
MSD = Path("/home/user/experiments/shimmer/domain-msd")
sys.path[:0] = [str(MSD), str(MSD / "dense")]


def rewrite():
    from lib import load_fixture, Rewriter, vocab
    from encode import description_queries, fixture_fields
    v = vocab()
    rw = pickle.load(open(MSD / "cache_rewrites.pkl", "rb"))
    rwA = Rewriter(rw["canon"])
    tables = {"alias": v["alias"], "block": sorted(set(v["block"])), "case_free": sorted(set(v["case_free"])),
              "canon": rw["canon"]}
    (HERE / "web" / "rewrite.json").write_text(json.dumps(tables, separators=(",", ":"), ensure_ascii=False))
    _, ident = load_fixture()
    desc, _ = description_queries(ident)
    fields = fixture_fields()
    small = [q["text"] for q in ident] + [q["text"] for q in desc] + [t for t, _ in fields]
    cases = [[t, rwA(t)] for t in small]
    assert [o for _, o in cases[:len(ident)]] == rw["qA"]
    (HERE / "test" / "rewrite_cases.json").write_text(json.dumps({"cases": cases}, ensure_ascii=False))
    (HERE / "out").mkdir(exist_ok=True)
    big = [[a, rwA(a)] for _, a in fields]
    (HERE / "out" / "rewrite_docs.json").write_text(json.dumps({"cases": big}, ensure_ascii=False))
    print(f"rewrite.json {len(json.dumps(tables)) / 1e6:.2f} MB; {len(cases)} query/title cases, {len(big)} abstracts")


def load_index():
    """The centred 2-bit RemexIndex over the stored document tokens, as shimmer/domain-msd/dense/late_compress.py
    builds it, and the stored HF query tokens."""
    from remex import RemexIndex
    z = np.load(MSD / "dense" / "data" / "late_tokens.npz")
    docs = np.split(z["D"].astype(np.float32), z["doff"][1:-1])
    qm = {k: np.split(z[f"q_{k}"].astype(np.float32), z[f"q_{k}_off"][1:-1]) for k in ("id", "desc")}
    ix = RemexIndex(None, bits=2, similarity="maxsim", center=True, dim=128, seed=42)
    ix.add(docs)
    return ix, docs, qm


def index_arrays(ix):
    q, comp = ix.quantizer, ix.compressed
    codes = np.asarray(q._resolve_indices(comp, None)).astype(np.uint32)  # (n_tok, 128) in 0..3
    assert codes.max() < 4 and codes.shape[1] == 128
    M = q._unrotate_rows(np.eye(128, dtype=np.float32)).astype(np.float32)
    s = q._score_norms(comp).astype(np.float32)
    b = q._row_bias(comp).astype(np.float32)
    c = np.asarray(q.centroids, np.float32)
    mu = np.asarray(q.mean, np.float32)
    Y, bias = q._score_vectors(comp)                                    # what search scores with
    mine = (c[codes] @ M) * s[:, None] + mu
    assert np.abs(mine - Y).max() < 1e-5 and np.array_equal(bias.astype(np.float32), b), np.abs(mine - Y).max()
    words = np.zeros((len(codes), 8), np.uint32)
    for j in range(128):
        words[:, j // 16] |= codes[:, j] << np.uint32(2 * (j % 16))
    return dict(M=M, mu=mu, c=c, doff=np.asarray(ix.offsets, np.uint32), s=s, b=b, words=words)


def maxsim(a, qv):
    """The page's score for one query (token rows qv) against every document."""
    if "cv" not in a:
        a["cv"] = a["c"][unpack(a["words"])]                            # (n_tok, 128) decoded rotated codes
    S = a["s"][None] * ((qv @ a["M"].T) @ a["cv"].T) + a["b"][None] + (qv @ a["mu"])[:, None]
    return np.maximum.reduceat(S, a["doff"][:-1].astype(np.int64), axis=1).sum(0)


def unpack(words):
    j = np.arange(128)
    return (words[:, j // 16] >> (2 * (j % 16)).astype(np.uint32)) & 3


def index():
    from lib import FIX, DATA, load_fixture, vocab
    from encode import description_queries
    ix, docs, qm = load_index()
    a = index_arrays(ix)
    n_tok, n_docs = len(a["s"]), len(docs)
    assert (np.diff(a["doff"].astype(np.int64)) > 0).all()
    head = np.array([0x3158534D, 128, n_docs, n_tok], "<u4").tobytes()
    blob = head + b"".join(a[k].astype("<f4" if a[k].dtype == np.float32 else "<u4").tobytes()
                    for k in ("M", "mu", "c", "doff", "s", "b", "words"))
    (HERE / "out").mkdir(exist_ok=True)
    (HERE / "out" / "msd-index.bin").write_bytes(blob)
    print(f"msd-index.bin {len(blob) / 1e6:.2f} MB: {n_docs} docs, {n_tok} tokens, {len(blob) / n_docs:.0f} B/doc"
          f" (remex nbytes {ix.nbytes / n_docs:.0f} B/doc)")
    # Parity of the page's formula with RemexIndex.search, then cases for test/index_check.mjs.
    _, ident = load_fixture()
    desc, _ = description_queries(ident)
    pick = [("id", i) for i in [k for k, q in enumerate(ident) if q["split"] == "test"][:3]] + \
           [("desc", i) for i in [k for k, q in enumerate(desc) if q["split"] == "test"][:3]]
    cases = []
    for kind, i in pick:
        qv = qm[kind][i]
        ref = np.zeros(n_docs, np.float32)
        for r in ix.search(qv[None], top_k=n_docs)[0]:
            ref[r["corpus_id"]] = r["score"]
        mine = maxsim(a, qv)
        assert np.abs(mine - ref).max() < 1e-3, np.abs(mine - ref).max()
        cases.append({"text": (ident if kind == "id" else desc)[i]["text"], "n": len(qv),
                      "qvecs": [float(x) for x in qv.ravel()], "scores": [float(x) for x in ref]})
    (HERE / "test" / "index_cases.json").write_text(json.dumps({"cases": cases}))
    print("formula matches RemexIndex.search on", len(cases), "queries")
    # Document list for the page: PMID, title, the MSD catalog concepts the document is labelled with (concept ids
    # as the rewriter's spans name them), and example queries drawn at random from the test split.
    import random
    v = vocab()
    cids = list(v["concepts"])                                          # label k is concept k
    pm = json.load(open(DATA / "msd" / "pubmed.json"))
    rows = [l.rstrip("\n").partition("\t") for l in open(FIX / "data" / "fixture_labels.tsv") if l.strip()]
    rows.sort(key=lambda r: int(r[0]))
    docs_out = [{"pmid": p, "title": pm[p]["title"].strip(), "c": [cids[int(x)] for x in lab.split(",") if x]}
                for p, _, lab in rows]
    assert len(docs_out) == n_docs
    used = sorted({c for d in docs_out for c in d["c"]})
    rng = random.Random(20261210)
    ex = [{"text": q["text"], "kind": "identifier", "c": cids[q["idx"]]}
          for q in rng.sample([q for q in ident if q["split"] == "test"], 5)]
    ex += [{"text": q["text"], "kind": "description", "c": cids[q["idx"]]}
           for q in rng.sample([q for q in desc if q["split"] == "test"], 5)]
    out = {"concepts": {c: v["concepts"][c]["catalog_names"][0] for c in used}, "docs": docs_out, "examples": ex}
    (HERE / "web" / "msd-docs.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))

def measure():
    """R@10 of what the page runs (the shipped gq4+embed_rtn4 query encoder against the 2-bit index) on the MSD
    test queries, next to the fp32 encoder and the uncompressed bf16 document tokens. Paired bootstrap CIs are
    against fp32 queries on bf16 tokens."""
    import time
    import torch
    sys.path.insert(0, str(HERE / "run"))
    import late
    import quant
    from lib import per_query, boot_idx, paired_ci, r4
    torch.set_num_threads(4)
    N, QS, QT, D, off = quant.msd()
    ix, _, _ = load_index()
    a = index_arrays(ix)
    tok = late.tokenizer()
    W = late.load_weights()
    test = {k: [i for i, q in enumerate(QS[k]) if q["split"] == "test"] for k in QS}
    ids = {k: [late.query_ids(tok, QT[k][i]) for i in test[k]] for k in QS}
    vecs = {}
    for v in ("ref", "gq4+embed_rtn4"):
        t0 = time.time()
        Wv = dict(W)
        if v != "ref":
            Wv.update({n: w for n, (_, w) in quant.variant_weights(v, W).items()})
        m = late.Late(Wv)
        vecs[v] = {k: [m.encode_ids(x).numpy() for x in ids[k]] for k in QS}
        print(f"{v}: {sum(len(x) for x in ids.values())} queries in {time.time() - t0:.0f} s", flush=True)
    arms = {"fp32 queries, bf16 tokens": ("ref", "float"), "fp32 queries, 2-bit index": ("ref", "index"),
            "shipped queries, bf16 tokens": ("gq4+embed_rtn4", "float"),
            "shipped queries, 2-bit index (the page)": ("gq4+embed_rtn4", "index")}
    res, base = {"bytes_per_doc_index": round(len((HERE / "out" / "msd-index.bin").read_bytes()) / N, 1)}, {}
    for name, (v, docs) in arms.items():
        rec = {}
        for k in QS:
            if docs == "float":
                S = np.stack([np.maximum.reduceat(q @ D.T, off, axis=1).sum(0) for q in vecs[v][k]])
            else:
                S = np.stack([maxsim(a, q) for q in vecs[v][k]])
            p = per_query(S, [QS[k][i] for i in test[k]], N)
            rec[k] = {"n": len(p), "r10": r4(p[:, 0].mean()), "mrr": r4(p[:, 1].mean())}
            if k not in base:
                base[k] = p
            else:
                rec[k]["vs_first"] = {kk: r4(x) for kk, x in paired_ci(p[:, 0] - base[k][:, 0], boot_idx(len(p))).items()}
        res[name] = rec
        d = "".join(f"  Δ {k} {rec[k]['vs_first']['d']:+.4f} [{rec[k]['vs_first']['lo']:+.4f}, {rec[k]['vs_first']['hi']:+.4f}]"
                    for k in QS if "vs_first" in rec[k])
        print(f"{name:42s} id {rec['id']['r10']:.4f}  desc {rec['desc']['r10']:.4f}{d}", flush=True)
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / "demo.json").write_text(json.dumps(res, indent=1))


PAGE_QUERIES = ["IL-6", "TNF-α in rheumatoid arthritis synovial fluid"]


def page_cases():
    """What the page should show for a few queries: the shipped encoder on the decoded weights (run/late.py), the
    rewriter, and the index formula, all in Python."""
    import torch
    sys.path.insert(0, str(HERE / "run"))
    import late
    import quant
    from lib import Rewriter
    torch.set_num_threads(4)
    rwA = Rewriter(pickle.load(open(MSD / "cache_rewrites.pkl", "rb"))["canon"])
    docs = json.loads((HERE / "web" / "msd-docs.json").read_text())
    texts = PAGE_QUERIES + [e["text"] for e in docs["examples"][5:7]]
    ix, _, _ = load_index()
    a = index_arrays(ix)
    tok = late.tokenizer()
    W = late.load_weights()
    W.update({n: w for n, (_, w) in quant.variant_weights("gq4+embed_rtn4", W).items()})
    m = late.Late(W)
    cases = []
    for t in texts:
        ids = late.query_ids(tok, quant.INSTR + rwA(t))
        sc = maxsim(a, m.encode_ids(ids).numpy())
        top = np.argsort(-sc, kind="stable")[:10]
        cases.append({"text": t, "rewritten": rwA(t), "tokens": len(ids),
                      "top10": [docs["docs"][i]["pmid"] for i in top], "scores": [float(sc[i]) for i in top]})
        print(t, "->", cases[-1]["top10"][:3], flush=True)
    (HERE / "test" / "page_cases.json").write_text(json.dumps({"cases": cases}, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    {"rewrite": rewrite, "index": index, "measure": measure, "page_cases": page_cases}[sys.argv[1]]()
