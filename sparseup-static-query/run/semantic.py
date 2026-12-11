"""Search by meaning on the Post Search corpus: queries that share no word with the post, and dense embedders.

    python3 run/semantic.py encode     # dense document vectors -> cache/posts/dense_<name>.npy
    python3 run/semantic.py            # -> results/semantic_posts.json

Needs cache/posts/post-search.bin (see RESULTS.md, Reproduce), data/post_queries_1000.jsonl, the SparseUp weights
in sparseup-v2/pack/hf, and for the two tuned embedders the sentence-transformers checkpoints of the
`ettin-native-20261021` release unzipped under cache/dense/.
"""
import json
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "shimmer" / "eval")]
import first_pass as fp
from common import boot_idx, paired_ci, r4
from evaluate import Tables, query_matrices, unpack

CACHE, RESULTS, X = fp.CACHE, fp.RESULTS, fp.X
DENSE = {
    "potion": "minishlab/potion-retrieval-32M",
    "leaf-ir": "MongoDB/mdbr-leaf-ir",
    "leaf-ir tuned": str(CACHE / "dense" / "st-leafirc" / "epoch2"),
    "ettin17 tuned": str(CACHE / "dense" / "st-e17c" / "epoch1"),
}
KINDS = {"kw": "keyword", "nl": "natural language", "sem": "no-overlap"}


def unit(v):
    v = np.asarray(v, dtype=np.float32)
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)


def dense_encode(name, texts, kind):
    if name == "potion":
        from model2vec import StaticModel
        return unit(StaticModel.from_pretrained(DENSE[name]).encode(list(texts)))
    from sentence_transformers import SentenceTransformer
    m = SentenceTransformer(DENSE[name], device="cpu")
    kw = {"prompt_name": kind} if kind in (m.prompts or {}) else {}
    return unit(m.encode(list(texts), batch_size=64, show_progress_bar=False, **kw))


def corpus():
    h, rows, (r, c, v), vocab = fp.load_snapshot(CACHE / "posts" / "post-search.bin")
    dtext = [fp.normalize_links(fp.PREFIX.sub("", row[2]).strip()).strip()
             + (" " + row[6]["title"] if isinstance(row[6], dict) and row[6].get("title") else "") for row in rows]
    return h, rows, (r, c, v), vocab, dtext


def dense_docs(name, dtext, built):
    f = CACHE / "posts" / f"dense_{name.replace(' ', '_')}_{built[:10]}.npy"
    if not f.exists():
        np.save(f, dense_encode(name, dtext, "document"))
        print("encoded", name, flush=True)
    return np.load(f)


def rrf(lists, depth=fp.DEPTH):
    """Reciprocal rank fusion of any number of rankings: 1/(60 + rank) over each one's top 300."""
    out = np.full((lists[0].shape[0], len(lists) * depth), -1, dtype=np.int64)
    for i in range(out.shape[0]):
        f = {}
        for lst in lists:
            for r, d in enumerate(lst[i][lst[i] >= 0]):
                f[int(d)] = f.get(int(d), 0.0) + 1 / (fp.RRF_K + r + 1)
        o = sorted(f, key=lambda d: -f[d])
        out[i, :len(o)] = o
    return out


def main():
    from su_job import SU, pack_ids
    h, rows, (r, c, v), vocab, dtext = corpus()
    tb = Tables(CACHE / "full")
    D = sp.csr_matrix((v, (r, c)), shape=(len(rows), tb.V), dtype=np.float32)
    pos = {row[0]: i for i, row in enumerate(rows)}
    qrows = [json.loads(x) for x in (HERE.parent / "data" / "post_queries_1000.jsonl").read_text().splitlines() if x.strip()]
    qrows = [q for q in qrows if q["id"] in pos]
    target = np.array([pos[q["id"]] for q in qrows])
    text, terms = fp.TextBM25(dtext), fp.TermsBM25(D, vocab)
    su = SU(X / "sparseup-v2" / "pack" / "hf", "cpu", threads=4)
    from common import load_shimmer
    shim = load_shimmer()
    Dsh = shim.encode_document(dtext)
    Dd = {name: dense_docs(name, dtext, h["built"]) for name in DENSE}
    res = {"snapshot_built": h["built"], "n_posts": len(rows), "n_queries_per_kind": len(qrows), "kinds": {}}
    ranks = {}
    for kind, label in KINDS.items():
        qtext = [q[kind] for q in qrows]
        qt = [su.tokenize(t, "query") for t in qtext]
        Q, _ = query_matrices(tb, unpack(pack_ids(qt)), D, su.encode_tok(qt, 2048), arms=["encoder", "tok_binary"])
        R = {
            "text": fp.ranked(text.score(qtext, and_rule=True)),
            "terms": fp.ranked(terms.score(qtext)),
            "tokens": fp.ranked((Q["tok_binary"] @ D.T.tocsr()).toarray()),
            "shimmer": fp.ranked(np.asarray((shim.encode_query(qtext) @ Dsh.T).todense())),
            "sparseup": fp.ranked((Q["encoder"] @ D.T.tocsr()).toarray()),
        }
        for name in DENSE:
            R[name] = fp.ranked(dense_encode(name, qtext, "query") @ Dd[name].T + 2.0)      # +2 keeps cosines positive
        single = [a for a in R if a != "text"]
        R["text+terms"] = rrf([R["text"], R["terms"]])
        for a in single[1:]:
            R[f"text+{a}"] = rrf([R["text"], R[a]])
        for a in single[2:]:
            R[f"text+tokens+{a}"] = rrf([R["text"], R["tokens"], R[a]])
        for a in DENSE:
            R[f"tokens+{a}"] = rrf([R["tokens"], R[a]])
            R[f"sparseup+{a}"] = rrf([R["sparseup"], R[a]])
        rank = {a: np.array([next((k for k, x in enumerate(top[i]) if x == target[i]), 10 ** 6) for i in range(len(qtext))])
                for a, top in R.items()}
        ranks[kind] = rank
        res["kinds"][kind] = {"label": label, "query_words": r4(np.mean([len(fp.content(q)) for q in qtext])),
                              "arms": {a: {"r1": r4((k < 1).mean()), "r10": r4((k < 10).mean()), "r100": r4((k < 100).mean()),
                                           "mrr10": r4(np.where(k < 10, 1 / (k + 1), 0).mean())} for a, k in rank.items()}}
        print(kind, {a: x["r10"] for a, x in res["kinds"][kind]["arms"].items()}, flush=True)
    arms = list(ranks["kw"])
    res["mean_r10"] = {a: r4(np.mean([(ranks[k][a] < 10).mean() for k in KINDS])) for a in arms}
    res["mean_mrr10"] = {a: r4(np.mean([np.where(ranks[k][a] < 10, 1 / (ranks[k][a] + 1), 0).mean() for k in KINDS])) for a in arms}
    bi = boot_idx(len(qrows))
    best = max(arms, key=lambda a: res["mean_r10"][a])
    pairs = [("sparseup", "tokens"), ("tokens", "shimmer"), ("leaf-ir tuned", "sparseup"), ("ettin17 tuned", "sparseup"),
             ("leaf-ir tuned", "leaf-ir"), ("leaf-ir tuned", "ettin17 tuned"), ("potion", "shimmer"), ("ettin17 tuned", "potion"),
             ("text+tokens+ettin17 tuned", "text+sparseup"), ("text+tokens+leaf-ir tuned", "text+sparseup"),
             ("text+tokens+leaf-ir tuned", "text+tokens+ettin17 tuned"), ("text+tokens+ettin17 tuned", "text+tokens"),
             ("text+tokens+ettin17 tuned", "text+ettin17 tuned"), ("text+tokens+sparseup", "text+sparseup"),
             ("text+tokens+ettin17 tuned", "ettin17 tuned"), (best, "text+sparseup"), ("text+tokens", "text+terms")]
    res["best_mean_r10"] = best
    res["pairs"] = {}
    for a, b in pairs:
        e = {k: {m: r4(x) for m, x in paired_ci((ranks[k][a] < 10).astype(float) - (ranks[k][b] < 10), bi).items()} for k in KINDS}
        allk = np.mean([(ranks[k][a] < 10).astype(float) - (ranks[k][b] < 10) for k in KINDS], axis=0)
        e["mean"] = {m: r4(x) for m, x in paired_ci(allk, bi).items()}
        res["pairs"][f"{a} - {b}"] = e
    (RESULTS / "semantic_posts.json").write_text(json.dumps(res, indent=1) + "\n")
    print("mean r10", dict(sorted(res["mean_r10"].items(), key=lambda kv: -kv[1])))


if __name__ == "__main__":
    if sys.argv[1:] == ["encode"]:
        h, rows, _, _, dtext = corpus()
        for name in DENSE:
            dense_docs(name, dtext, h["built"])
    else:
        main()
