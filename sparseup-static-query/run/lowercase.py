"""Lowercase queries, split words and nonsense words against the token ranking on the posts (PLAN.md addenda 3 to 3d).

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

    def and_parts(q):
        """Both rules: split_dims, and a split word the vocab does not know becomes a group of pieces that count only together."""
        dims, add, groups = tokens(q), set(), []
        for w in sorted(set(fp.words(q))):
            pieces = [int(fold[i]) for i in tok.encode(" " + w, add_special_tokens=False).ids]
            if len(pieces) < 2:
                continue
            ids = [i for k in {w, fp.stem(w)} for i in vocab.get(k, [])]
            dims -= set(pieces)
            if ids:
                add |= set(ids)
            else:
                groups.append(sorted(set(pieces)))
        return dims | add, groups

    def and_scores(qs, admit=False):
        """admit=False: an unknown split word scores only on posts with all its pieces (3c). admit=True: its pieces
        always score, but a post needs another matching term, or all the pieces of one such word, to be ranked (3d)."""
        parts = [and_parts(q) for q in qs]
        S = (matrix([d for d, _ in parts]) @ DT).toarray()
        for i, (_, groups) in enumerate(parts):
            ok = S[i] > 0
            for g in groups:
                sub = DT[g]
                full = np.asarray((sub > 0).sum(0)).ravel() == len(g)
                if admit:
                    ok |= full
                    S[i] += np.asarray(sub.sum(0)).ravel()
                else:
                    S[i] += np.asarray(sub.sum(0)).ravel() * full
            if admit:
                S[i] *= ok
        return S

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
            R, R2 = fp.ranked(and_scores(qs)), fp.ranked(and_scores(qs, admit=True))      # addenda 3c, 3d
            for name, top in (("split_and", R), ("text+split_and", fp.rrf(T, R)), ("split_admit", R2), ("text+split_admit", fp.rrf(T, R2))):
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
                                 (("written", "split"), ("written", "tokens")),
                                 (("written", "text+split_and"), ("written", "text+split")), (("written", "split_and"), ("written", "split")),
                                 (("written", "text+split_admit"), ("written", "text+split")), (("written", "split_admit"), ("written", "split")),
                                 (("written", "text+split_admit"), ("written", "text+tokens"))]:
            d = (rank[kind, ca, a] < 10).astype(float) - (rank[kind, cb, b] < 10)
            res["pairs"][f"{kind}: {a} ({ca}) - {b} ({cb})"] = {k: r4(x) for k, x in paired_ci(d, bi).items()}
    # Addendum 3b: one-word queries for the words the tokenizer splits when typed lowercase.
    has = {}
    for d, t in enumerate(dtext):
        for w in set(fp.content(t)):
            has.setdefault(fp.stem(w), set()).add(d)
    used = sorted(w for w, ds in has.items() if len(ds) >= 5 and w.isalpha() and len(w) >= 3)
    cand = [w for w in used if w in vocab]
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
    # Addendum 3c: split words the vocab does not know, and random strings no post contains.
    def share_s(ws, S):
        top = fp.ranked(S, depth=10)
        return np.array([np.mean([d in has[w] for d in row[row >= 0]]) if (row >= 0).any() else 0.0 for w, row in zip(ws, top)])

    unk = [w for w in used if w not in vocab and fp.stem(w) not in vocab and len(tok.encode(" " + w, add_special_tokens=False).ids) > 1]
    a, b = share_s(unk, (matrix([tokens(w) for w in unk]) @ DT).toarray()), share_s(unk, and_scores(unk))
    rng = np.random.default_rng(0)
    rand = []
    while len(rand) < 200:
        w = "".join(rng.choice(list("abcdefghijklmnopqrstuvwxyz"), int(rng.integers(6, 10))))
        if w not in has and fp.stem(w) not in has and w not in vocab:
            rand.append(w)
    n_sum, n_and = ((matrix([tokens(w) for w in rand]) @ DT).toarray() > 0).sum(1), (and_scores(rand) > 0).sum(1)
    res["unknown_split_words"] = {
        "words": len(unk), "examples": unk[:40], "pieces_sum": r4(a.mean()), "pieces_together": r4(b.mean()),
        "together_minus_sum": {k: r4(x) for k, x in paired_ci(b - a, boot_idx(len(unk))).items()},
        "per_word": {w: [r4(x), r4(y)] for w, x, y in zip(unk, a, b)}}
    res["random_strings"] = {
        "strings": len(rand), "examples": rand[:10],
        "return_posts_sum": r4((n_sum > 0).mean()), "return_posts_together": r4((n_and > 0).mean()),
        "return_posts_admit": r4(((and_scores(rand, admit=True) > 0).sum(1) > 0).mean()),
        "mean_posts_sum": r4(n_sum.mean()), "mean_posts_together": r4(n_and.mean())}
    print({k: v for k, v in res["unknown_split_words"].items() if k != "per_word"})
    print(res["random_strings"])
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "lowercase_posts.json").write_text(json.dumps(res, indent=1) + "\n")
    print(json.dumps(res["pairs"], indent=1))


if __name__ == "__main__":
    main()
