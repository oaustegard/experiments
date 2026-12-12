"""Lowercase queries against the token ranking on the posts (PLAN.md addendum 3).

    python3 run/lowercase.py      # -> results/lowercase_posts.json

Needs cache/posts/post-search.bin (the snapshot) and, in cache/pack/, the model pack's tokenizer.json and fold.bin
(token id -> term id, 50,370 u16; the copy Post Search serves at bsky/post-search/sparseup/fold.bin).
"""
import json
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp
from tokenizers import Tokenizer

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "shimmer" / "eval")]
import first_pass as fp
from common import boot_idx, paired_ci, r4

CACHE, RESULTS = HERE.parent / "cache", HERE.parent / "results"
CLS, SEP, V = 50281, 50282, 50400


def main():
    h, rows, (r, c, v), vocab = fp.load_snapshot(CACHE / "posts" / "post-search.bin")
    D = sp.csr_matrix((v, (r, c)), shape=(len(rows), V), dtype=np.float32)
    DT = D.T.tocsr()
    tok = Tokenizer.from_file(str(CACHE / "pack" / "tokenizer.json"))
    fold = np.fromfile(CACHE / "pack" / "fold.bin", dtype="<u2")
    dtext = [fp.normalize_links(fp.PREFIX.sub("", row[2]).strip()).strip() + (" " + row[6]["title"] if isinstance(row[6], dict) and row[6].get("title") else "")
             for row in rows]
    pos = {row[0]: i for i, row in enumerate(rows)}
    qrows = [json.loads(x) for x in (HERE.parent / "data" / "post_queries_1000.jsonl").read_text().splitlines() if x.strip()]
    qrows = [q for q in qrows if q["id"] in pos]
    target = np.array([pos[q["id"]] for q in qrows])
    text, bi = fp.TextBM25(dtext), boot_idx(len(qrows))

    def tokens(q):
        ids = tok.encode("[Q] " + q).ids      # as the model tokenizes a query; position 1 is the prefix token
        return {int(fold[i]) for j, i in enumerate(ids) if j != 1 and i not in (CLS, SEP)}

    def word_dims(q):
        return {i for w in fp.content(q) for k in {w, fp.stem(w)} for i in vocab.get(k, [])}

    def split_dims(q):
        """Tokens, except that a word the tokenizer splits and the vocab section knows uses the vocab's term ids."""
        dims, add = tokens(q), set()
        for w in set(fp.words(q)):
            ids = [i for k in {w, fp.stem(w)} for i in vocab.get(k, [])]
            pieces = tok.encode(" " + w, add_special_tokens=False).ids
            if ids and len(pieces) > 1:
                dims -= {int(fold[i]) for i in pieces}
                add |= set(ids)
        return dims | add

    def matrix(sets):
        rr = [i for i, s in enumerate(sets) for _ in s]
        cc = [d for s in sets for d in s]
        return sp.csr_matrix((np.ones(len(rr), dtype=np.float32), (rr, cc)), shape=(len(sets), V))

    res = {"snapshot_built": h["built"], "n_posts": len(rows), "n_queries_per_kind": len(qrows), "sets": {}}
    rank = {}
    for kind in ("kw", "nl"):
        for case in ("written", "lower"):
            qs = [q[kind] if case == "written" else q[kind].lower() for q in qrows]
            T = fp.ranked(text.score(qs, and_rule=True))
            arms = {"tokens": [tokens(q) for q in qs], "words": [word_dims(q) for q in qs]}
            arms["both"] = [a | b for a, b in zip(arms["tokens"], arms["words"])]
            arms["split"] = [split_dims(q) for q in qs]      # addendum 3b
            e = {"queries_changed_by_lowercasing": r4(np.mean([q[kind] != q[kind].lower() for q in qrows])), "arms": {}}
            for a, sets in arms.items():
                R = fp.ranked((matrix(sets) @ DT).toarray())
                for name, top in ((a, R), (f"text+{a}", fp.rrf(T, R))):
                    k = np.array([next((j for j, x in enumerate(top[i]) if x == target[i]), 10 ** 6) for i in range(len(qs))])
                    rank[kind, case, name] = k
                    e["arms"][name] = {"r10": r4((k < 10).mean()), "mrr10": r4(np.where(k < 10, 1 / (k + 1), 0).mean())}
            res["sets"][f"{kind}/{case}"] = e
            print(kind, case, {a: x["r10"] for a, x in e["arms"].items()}, flush=True)
    res["pairs"] = {}
    for kind in ("kw", "nl"):
        for (ca, a), (cb, b) in [(("lower", "tokens"), ("written", "tokens")), (("lower", "both"), ("written", "tokens")),
                                 (("written", "text+both"), ("written", "text+tokens")), (("lower", "text+both"), ("lower", "text+tokens")),
                                 (("lower", "text+both"), ("written", "text+tokens")),
                                 (("written", "text+split"), ("written", "text+tokens")), (("lower", "text+split"), ("lower", "text+tokens")),
                                 (("written", "split"), ("written", "tokens"))]:
            d = (rank[kind, ca, a] < 10).astype(float) - (rank[kind, cb, b] < 10)
            res["pairs"][f"{kind}: {a} ({ca}) - {b} ({cb})"] = {k: r4(x) for k, x in paired_ci(d, bi).items()}
    # Addendum 3b: one-word queries for the words the tokenizer splits when typed lowercase.
    has = {}
    for d, t in enumerate(dtext):
        for w in set(fp.content(t)):
            has.setdefault(fp.stem(w), set()).add(d)
    cand = sorted(w for w, ds in has.items() if len(ds) >= 5 and w.isalpha() and len(w) >= 3 and w in vocab)
    is_split = {w: len(tok.encode(" " + w, add_special_tokens=False).ids) > 1 for w in cand}

    def share(ws, dims_of):
        top = fp.ranked((matrix([dims_of(w) for w in ws]) @ DT).toarray(), depth=10)
        return np.array([np.mean([d in has[w] for d in row[row >= 0]]) if (row >= 0).any() else 0.0 for w, row in zip(ws, top)])

    sw, whole = [w for w in cand if is_split[w]], [w for w in cand if not is_split[w]]
    a, b, c = share(sw, tokens), share(sw, split_dims), share(whole, tokens)
    res["single_words"] = {
        "split_words": len(sw), "whole_words": len(whole), "examples": sw[:40],
        "split_words_pieces": r4(a.mean()), "split_words_rule": r4(b.mean()), "whole_words_tokens": r4(c.mean()),
        "rule_minus_pieces": {k: r4(x) for k, x in paired_ci(b - a, boot_idx(len(sw))).items()},
        "per_word": {w: [r4(x), r4(y)] for w, x, y in zip(sw, a, b)}}
    print({k: v for k, v in res["single_words"].items() if k != "per_word"})
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "lowercase_posts.json").write_text(json.dumps(res, indent=1) + "\n")
    print(json.dumps(res["pairs"], indent=1))


if __name__ == "__main__":
    main()
