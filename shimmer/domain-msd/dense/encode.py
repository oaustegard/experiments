"""Arm G, step 1: score the MSD fixture's identifier queries and the new description queries with every arm.

Run ../run_abc.py and ../run_f_encode.py first (dense/setup.sh does). Writes, each as soon as it is done:
  cache_g_sparse.npz   Shimmer C and stock SparseUp v2 (alias-rewritten text) scores for the description queries,
                       plus the identifier-query scores recomputed from the same encodings (a check against cache_scores
                       / cache_sparseup_alias)
  cache_g_dense.npz    SPECTER3-base cosine scores, documents raw or alias-rewritten, queries with each instruction,
                       for both query sets
Description queries: queries/description_queries.jsonl (Claude Haiku, from concepts.tsv names; prompt in queries/PROMPT.md).
A query is dropped if the alias tagger finds its own analyte in it (a name leak).
"""
from __future__ import annotations

import json, os, pickle, sys, time
from pathlib import Path

import numpy as np
import scipy.sparse as sp

G = Path(__file__).resolve().parent
sys.path.insert(0, str(G.parent))
from lib import (HERE, load_fixture, vocab, concept_ids, Rewriter, load_shimmer, extend_tokenizer, make_model,  # noqa: E402
                 encode_scores)

# DENSE=small encodes SPECTER3-small (Gemma 3, needs eager attention) into cache_g_dense_small.npz
SIZE = os.environ.get("DENSE", "base")
MODEL = f"allenai/specter3-{SIZE}"
DENSE_CACHE = "cache_g_dense.npz" if SIZE == "base" else f"cache_g_dense_{SIZE}.npz"
PROMPTS = {"none": "",
           "search": "Instruct: Given a query, find relevant scientific papers using their title and abstract.\nQuery: ",
           "biomed": "Instruct: Given a biomedical question, find relevant scientific papers using their title and abstract.\nQuery: "}


def description_queries(queries):
    cids = concept_ids(); rw = pickle.load(open(HERE / "cache_rewrites.pkl", "rb")); rwA = Rewriter(rw["canon"])
    rel = {q["idx"]: (q["rel"], q["split"]) for q in queries}
    keep, leak = [], []
    for line in open(G / "queries" / "description_queries.jsonl"):
        o = json.loads(line)
        if o["idx"] not in rel:
            continue
        for t in o["queries"]:
            own = cids[o["idx"]] in {c for _, _, c in rwA.sp.spans(t)}
            (leak if own else keep).append({"idx": o["idx"], "form": "desc", "text": t,
                                           "rel": rel[o["idx"]][0], "split": rel[o["idx"]][1]})
    return keep, leak


def fixture_fields():
    """Title and abstract per fixture document, in load_fixture order (PMIDs sorted numerically)."""
    from lib import FIX, DATA
    pm = json.load(open(DATA / "msd" / "pubmed.json"))
    pmids = sorted((l.split("\t")[0] for l in open(FIX / "data" / "fixture_labels.tsv") if l.strip()), key=int)
    return [(pm[p]["title"].strip(), pm[p]["abstract"].strip()) for p in pmids]


def main():
    texts, ident = load_fixture(); N = len(texts)
    desc, leak = description_queries(ident)
    print(f"{len(ident)} identifier queries, {len(desc)} description queries kept, {len(leak)} dropped as name leaks", flush=True)
    rw = pickle.load(open(HERE / "cache_rewrites.pkl", "rb")); cids = concept_ids()
    rwA = Rewriter(rw["canon"]); rwB = Rewriter(dict(zip(cids, rw["words"])))
    dq = [q["text"] for q in desc]

    out = G / "cache_g_sparse.npz"
    if not out.exists():
        t = time.time()
        M = load_shimmer(); tokX = extend_tokenizer(M.tokenizer, rw["words"])
        MC = make_model(pickle.load(open(HERE / "cache_C.pkl", "rb"))["Cm"], tokX, M)
        SC_id, _ = encode_scores(MC, rw["docsB"], rw["qB"]); SC_desc, _ = encode_scores(MC, rw["docsB"], [rwB(x) for x in dq])
        import torch
        PACK = HERE.parents[1] / "sparseup-v2" / "pack"; sys.path.insert(0, str(PACK))
        from ref import Reference
        ref = Reference(PACK / "hf", threads=4)

        def enc(items, kind):
            with torch.inference_mode():
                return sp.vstack([sp.csr_matrix(ref.encode_ids(*ref.tokenize(x, kind, 512)).numpy()[None, :]) for x in items]).tocsr()
        D = enc(rw["docsA"], "document")
        SU_id = (enc(rw["qA"], "query") @ D.T).toarray().astype(np.float32)
        SU_desc = (enc([rwA(x) for x in dq], "query") @ D.T).toarray().astype(np.float32)
        np.savez(out, SC_id=SC_id, SC_desc=SC_desc, SU_id=SU_id, SU_desc=SU_desc, seconds=time.time() - t)
        print("sparse done", round(time.time() - t, 1), "s", flush=True)

    out = G / DENSE_CACHE
    if not out.exists():
        import torch
        from sentence_transformers import SentenceTransformer
        torch.set_num_threads(4)
        m = SentenceTransformer(MODEL, device="cpu",
                                model_kwargs={"attn_implementation": "eager"} if SIZE == "small" else None)
        m.max_seq_length = 1024
        fields = fixture_fields()
        docs = {"raw": [f"Title: {a}\n\nAbstract: {b}" for a, b in fields],
                "alias": [f"Title: {rwA(a).strip()}\n\nAbstract: {rwA(b).strip()}" for a, b in fields]}
        qsets = {"id_raw": [q["text"] for q in ident], "id_alias": rw["qA"], "desc_raw": dq, "desc_alias": [rwA(x) for x in dq]}
        res, t = {}, time.time()
        Dm = {}
        for v, d in docs.items():
            Dm[v] = m.encode(d, batch_size=8, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)
            print("docs", v, round(time.time() - t, 1), "s", flush=True)
        for qname, qs in qsets.items():
            v = qname.split("_")[1]
            for pn, pre in PROMPTS.items():
                Q = m.encode([pre + x for x in qs], batch_size=32, normalize_embeddings=True, convert_to_numpy=True,
                             show_progress_bar=False)
                res[f"{qname}|{pn}"] = (Q @ Dm[v].T).astype(np.float32)
        np.savez(out, seconds=time.time() - t, **res, **{f"docs_{k}": x.astype(np.float16) for k, x in Dm.items()})
        print("dense done", round(time.time() - t, 1), "s", flush=True)


if __name__ == "__main__":
    main()
