"""The query's own tokens against the two BM25 rankings that austegard.com/bsky/post-search/ runs without a model.

    python3 run/first_pass.py beir     # -> results/first_pass_beir.json   (needs cache/full from su_job.py)
    python3 run/first_pass.py msd      # -> results/first_pass_msd.json    (needs run/msd_encode.py's vectors)
    python3 run/first_pass.py posts    # -> results/first_pass_posts.json  (needs cache/posts/post-search.bin)

TextBM25 and TermsBM25 are ports of `class BM25` and `termScores` in bsky/post-search/search.js
(oaustegard.github.io, read 2026-12-11): the same stop list, plural stemmer, k1, b, and reciprocal rank fusion.
"""
import gzip
import json
import re
import struct
import sys
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np
import scipy.sparse as sp

HERE = Path(__file__).resolve().parent
X = HERE.parents[1]
CACHE = HERE.parent / "cache"
RESULTS = HERE.parent / "results"
sys.path[:0] = [str(HERE), str(X / "shimmer" / "eval")]
from common import boot_idx, macro_paired_ci, paired_ci, r4, tie_key
from evaluate import SETS, Tables, load_qrels, query_matrices, unpack

K1, B, RRF_K, DEPTH, KEEP, TERM_TOP = 1.2, 0.75, 60, 300, 128, 16
STOP = {
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from", "has", "have", "he", "her", "his",
    "i", "if", "in", "into", "is", "it", "its", "me", "my", "no", "not", "of", "on", "or", "our", "she", "so",
    "that", "the", "their", "them", "then", "there", "these", "they", "this", "to", "was", "we", "were", "what",
    "when", "which", "who", "will", "with", "you", "your",
}
WORD = re.compile(r"[^\W_]+")


def stem(w):
    """Harman's S-stemmer, as on the page: plurals only."""
    if len(w) > 4 and w.endswith("ies") and not re.search(r"[ae]ies$", w):
        return w[:-3] + "y"
    if len(w) > 3 and w.endswith("es") and not re.search(r"[aeo]es$", w):
        return w[:-1]
    if len(w) > 3 and w.endswith("s") and not re.search(r"[us]s$", w):
        return w[:-1]
    return w


def words(s):
    return WORD.findall(unicodedata.normalize("NFKC", s).lower())


def content(s):
    """The query or document words the page scores: no stop words, no single letters."""
    return [w for w in words(s) if w not in STOP and (len(w) > 1 or re.search(r"\d", w))]


def idf_of(n, df):
    return np.log(1 + (n - df + 0.5) / (df + 0.5))


class TextBM25:
    def __init__(self, texts):
        self.vocab, r, c, v, lens = {}, [], [], [], []
        for d, t in enumerate(texts):
            ts = [stem(w) for w in content(t)]
            lens.append(len(ts))
            for t_, n in Counter(ts).items():
                r.append(d); c.append(self.vocab.setdefault(t_, len(self.vocab))); v.append(n)
        n = len(texts)
        tf = sp.csr_matrix((np.array(v, dtype=np.float64), (r, c)), shape=(n, len(self.vocab)))
        lens = np.array(lens, dtype=np.float64)
        norm = K1 * (1 - B + B * lens / max(lens.mean(), 1e-9))
        coo = tf.tocoo()
        idf = idf_of(n, tf.getnnz(0))
        w = idf[coo.col] * coo.data * (K1 + 1) / (coo.data + norm[coo.row])
        self.WT = sp.csr_matrix((w, (coo.col, coo.row)), shape=(len(self.vocab), n))
        self.BT = sp.csr_matrix((np.ones(len(w)), (coo.col, coo.row)), shape=(len(self.vocab), n))

    def score(self, queries, and_rule=False, excl=None):
        """and_rule: rank only the documents that match every query word when any do (the page's rule)."""
        r, c, ng = [], [], []
        for i, q in enumerate(queries):
            g = [stem(w) for w in content(q)]
            ng.append(len(g))
            for t in g:
                if t in self.vocab:
                    r.append(i); c.append(self.vocab[t])
        Q = sp.csr_matrix((np.ones(len(r)), (r, c)), shape=(len(queries), len(self.vocab)))
        S, self.all_match = (Q @ self.WT).toarray(), []
        if excl is not None:
            for i, d in enumerate(excl):
                if d >= 0:
                    S[i, d] = 0
        if and_rule:
            H = (Q @ self.BT).toarray()
            for i in range(len(queries)):
                full = (H[i] == ng[i]) & (S[i] > 0)
                self.all_match.append(bool(full.any()))
                if full.any():
                    S[i, ~full] = 0
        return S


def top_rows(D, k):
    """Each row of D cut to its k largest entries."""
    coo = D.tocoo()
    o = np.lexsort((-coo.data, coo.row))
    row, col, val = coo.row[o], coo.col[o], coo.data[o]
    start = np.r_[0, np.flatnonzero(np.diff(row)) + 1]
    rank = np.arange(len(row)) - np.repeat(start, np.diff(np.r_[start, len(row)]))
    m = rank < k
    return sp.csr_matrix((val[m], (row[m], col[m])), shape=D.shape, dtype=np.float32)


def id_words(hf_dir):
    tj = json.loads((Path(hf_dir) / "tokenizer.json").read_text())
    tok = {i: s for s, i in tj["model"]["vocab"].items()}
    tok.update({a["id"]: a["content"] for a in tj.get("added_tokens", [])})
    return tok


def vocab_of(D, tok):
    """{word: [term ids]} over the ids the documents use: scripts/post-search/build.py vocab_section."""
    out = {}
    for i in np.flatnonzero(D.getnnz(0)):
        w = tok.get(int(i), "").replace("Ġ", " ").strip().lower()
        if w:
            out.setdefault(w, []).append(int(i))
    return out


class TermsBM25:
    """BM25 over the documents' SparseUp terms: a query word is looked up whole among the term strings."""

    def __init__(self, D, vocab, top=TERM_TOP):
        D = D.tocsr().astype(np.float64)
        n = D.shape[0]
        dl = np.asarray(D.sum(1)).ravel()
        norm = K1 * (1 - B + B * dl / max(dl.mean(), 1e-9))
        idf = idf_of(n, D.getnnz(0))
        coo = D.tocoo()
        if top:                                                 # a document matches only on its `top` heaviest terms;
            cut = np.zeros(n)                                   # ties with the last of them stay in, as on the page
            t = top_rows(D, top).tocsr()
            full = np.flatnonzero(t.getnnz(1) == top)
            cut[full] = np.minimum.reduceat(t.data, t.indptr[:-1])[full]
            m = coo.data >= cut[coo.row]
            coo = sp.coo_matrix((coo.data[m], (coo.row[m], coo.col[m])), shape=D.shape)
        f = coo.data.astype(np.float64)
        w = idf[coo.col] * f * (K1 + 1) / (f + norm[coo.row])
        self.W = sp.csc_matrix((w, (coo.row, coo.col)), shape=D.shape)
        self.vocab, self.n, self.cols = vocab, n, {}

    def col(self, ids):
        if ids not in self.cols:
            sub = self.W[:, list(ids)]
            m = sub.max(axis=1).tocoo() if len(ids) > 1 else sub.tocoo()
            self.cols[ids] = (m.row, m.data)
        return self.cols[ids]

    def score(self, queries):
        S = np.zeros((len(queries), self.n))
        for i, q in enumerate(queries):
            for w in content(q):
                ids = tuple(sorted({j for x in {w, stem(w)} for j in self.vocab.get(x, [])}))
                if ids:
                    rows, vals = self.col(ids)
                    S[i, rows] += vals
        return S


def ranked(S, excl=None, tk=None, depth=DEPTH):
    """Top `depth` documents with a positive score per query, best first; -1 pads a short list.
    Ties go to the lower document index, as on the page, or to the higher `tk` when given (evaluate.py's rule)."""
    out = np.full((S.shape[0], depth), -1, dtype=np.int64)
    for i in range(S.shape[0]):
        s = S[i]
        if excl is not None and excl[i] >= 0:
            s = s.copy(); s[excl[i]] = 0
        o = (np.argsort(-s, kind="stable") if tk is None else np.lexsort((-tk, -s)))[:depth]
        o = o[s[o] > 0]
        out[i, :len(o)] = o
    return out


def rrf(a, b, depth=DEPTH):
    """Reciprocal rank fusion as the page does it: 1/(60 + rank) over each ranking's top 300."""
    out = np.full((a.shape[0], 2 * depth), -1, dtype=np.int64)
    for i in range(a.shape[0]):
        f = {}
        for lst in (a[i], b[i]):
            for r, d in enumerate(lst[lst >= 0]):
                f[int(d)] = f.get(int(d), 0.0) + 1 / (RRF_K + r + 1)
        o = sorted(f, key=lambda d: -f[d])
        out[i, :len(o)] = o
    return out


def all_arms(text, terms16, terms_all, Q, D, queries, excl=None, tk=None):
    """-> {arm: ranked lists}. Q holds the encoder and token query matrices from evaluate.query_matrices."""
    D128T, D16T = top_rows(D, KEEP).T.tocsr(), top_rows(D, TERM_TOP).T.tocsr()
    R = {
        "text": ranked(text.score(queries, excl=excl), excl, tk),
        "text_and": ranked(text.score(queries, and_rule=True, excl=excl), excl, tk),
        "terms": ranked(terms16.score(queries), excl, tk),
        "terms_nocut": ranked(terms_all.score(queries), excl, tk),
        "tokens": ranked((Q["tok_binary"] @ D.T.tocsr()).toarray(), excl, tk),
        "tokens128": ranked((Q["tok_binary"] @ D128T).toarray(), excl, tk),
        "tokens16": ranked((Q["tok_binary"] @ D16T).toarray(), excl, tk),
        "encoder": ranked((Q["encoder"] @ D.T.tocsr()).toarray(), excl, tk),
        "encoder128": ranked((Q["encoder"] @ D128T).toarray(), excl, tk),
    }
    for t in ("text", "text_and"):
        for o in ("terms", "tokens", "tokens128", "tokens16", "encoder", "encoder128"):
            R[f"{t}+{o}"] = rrf(R[t], R[o])
    return R


DISC = 1 / np.log2(np.arange(2, 12))


def beir_metrics(top, qrel):
    nd, rc = np.zeros(len(qrel)), np.zeros(len(qrel))
    for i, rel in enumerate(qrel):
        ideal = (np.sort(np.maximum(np.array(list(rel.values()) or [0], dtype=float), 0))[::-1][:10] * DISC[:min(10, len(rel) or 1)]).sum()
        g = np.array([max(rel.get(int(d), 0), 0) for d in top[i, :10]], dtype=float)
        nd[i] = (g * DISC).sum() / ideal if ideal > 0 else 0
        rc[i] = sum(1 for d in top[i, :100] if rel.get(int(d), 0) > 0) / max(1, sum(1 for v in rel.values() if v > 0))
    return nd, rc


PAIRS = [("tokens", "terms"), ("tokens", "terms_nocut"), ("tokens", "text"), ("tokens128", "tokens"),
         ("text+tokens", "text+terms"), ("text+tokens", "tokens"), ("text+tokens", "text"), ("text+tokens", "encoder"),
         ("text+encoder", "encoder"), ("text+encoder", "text+tokens"), ("text_and+tokens128", "text_and+terms"),
         ("text_and+terms", "text_and"), ("tokens16", "tokens128"), ("text_and+tokens16", "text_and+tokens128")]


def beir(d):
    from su_job import load_beir
    tb, tok = Tables(d), id_words(X / "sparseup-v2" / "pack" / "hf")
    per, idx, res = {}, {}, {"sets": {}, "macro": {}}
    for name in SETS:
        D = sp.load_npz(Path(d) / f"{name}_docs.npz").tocsr()
        meta = np.load(Path(d) / f"{name}_meta.npz")
        dids, dtext, qids, qtext, _ = load_beir(name)
        assert dids == [str(x) for x in meta["dids"]] and qids == [str(x) for x in meta["qids"]]
        qrel = load_qrels(name, dids, qids)
        Q, _ = query_matrices(tb, unpack(meta), D, sp.load_npz(Path(d) / f"{name}_queries.npz"), arms=["encoder", "tok_binary"])
        pos = {x: i for i, x in enumerate(dids)}
        # ArguAna's queries are corpus documents: BEIR drops the query's own document from its ranking
        excl = np.array([pos.get(q, -1) for q in qids]) if name == "arguana" else None
        D128 = top_rows(D, KEEP)
        vocab = vocab_of(D128, tok)
        R = all_arms(TextBM25(dtext), TermsBM25(D128, vocab), TermsBM25(D128, vocab, top=None), Q, D, qtext, excl, tie_key(dids))
        per[name] = {a: beir_metrics(top, qrel) for a, top in R.items()}
        idx[name] = boot_idx(len(qids))
        qw = [content(q) for q in qtext]
        res["sets"][name] = {
            "n_queries": len(qids), "n_docs": len(dids), "query_words": r4(np.mean([len(w) for w in qw])),
            "query_words_in_term_vocab": r4(np.mean([w in vocab or stem(w) in vocab for ws in qw for w in ws])),
            "arms": {a: {"ndcg10": r4(nd.mean()), "r100": r4(rc.mean())} for a, (nd, rc) in per[name].items()}}
        print(name, {a: v["ndcg10"] for a, v in res["sets"][name]["arms"].items()}, flush=True)
    for a in per[SETS[0]]:
        res["macro"][a] = {"ndcg10": r4(np.mean([per[n][a][0].mean() for n in per])), "r100": r4(np.mean([per[n][a][1].mean() for n in per]))}
    res["pairs"] = {}
    for a, b in PAIRS:
        res["pairs"][f"{a} - {b}"] = {
            "ndcg10": {k: r4(v) for k, v in macro_paired_ci({n: per[n][a][0] - per[n][b][0] for n in per}, idx).items()},
            "r100": {k: r4(v) for k, v in macro_paired_ci({n: per[n][a][1] - per[n][b][1] for n in per}, idx).items()}}
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "first_pass_beir.json").write_text(json.dumps(res, indent=1) + "\n")
    print("macro", {a: (v["ndcg10"], v["r100"]) for a, v in res["macro"].items()})


def msd(d):
    import pickle
    sys.path.insert(0, str(X / "shimmer" / "domain-msd"))
    import lib
    tb, tok = Tables(d), id_words(X / "sparseup-v2" / "pack" / "hf")
    texts, queries = lib.load_fixture()
    with open(X / "shimmer" / "domain-msd" / "cache_rewrites.pkl", "rb") as f:
        rw = pickle.load(f)
    variants = {"alias": (rw["docsA"], rw["qA"]), "raw": (texts, [q["text"] for q in queries])}
    sel = [i for i, q in enumerate(queries) if q["split"] == "test"]
    qs, N, res = [queries[i] for i in sel], len(texts), {}
    for var, (dtext, qtext) in variants.items():
        D = sp.load_npz(CACHE / f"msd_{var}_docs.npz").tocsr()
        Q, _ = query_matrices(tb, unpack(np.load(CACHE / f"msd_{var}_meta.npz")), D, sp.load_npz(CACHE / f"msd_{var}_queries.npz"),
                              arms=["encoder", "tok_binary"])
        D128 = top_rows(D, KEEP)
        vocab = vocab_of(D128, tok)
        R = all_arms(TextBM25(dtext), TermsBM25(D128, vocab), TermsBM25(D128, vocab, top=None), Q, D, qtext)
        per = {}
        for a, top in R.items():
            S = np.zeros((len(sel), N))                      # a score matrix from the ranked list, for lib.per_query
            for j, i in enumerate(sel):
                lst = top[i][top[i] >= 0]
                S[j, lst] = 1.0 / (1 + np.arange(len(lst)))
            per[a] = lib.per_query(S, qs, N)
        res[var] = {"arms": {a: lib.summarize(p, qs, per["tokens"]) for a, p in per.items()},
                    "pairs": {f"{a} - {b}": lib.summarize(per[a], qs, per[b])["all"]["d_r10"] for a, b in PAIRS}}
        print(var, {a: v["all"]["r10"] for a, v in res[var]["arms"].items()}, flush=True)
    (RESULTS / "first_pass_msd.json").write_text(json.dumps(res, indent=1) + "\n")


# ---------------------------------------------------------------- the posts themselves
TLDS = "(?:com|org|net|io|ly|social|app|co|no|be|gl|me|us|uk|ai|dev|edu|gov|tv|fm|news|blog|info|de|se|dk|fr)"
LINK = re.compile(r"(?:https?://)?((?:[\w-]+\.)+" + TLDS + r")(?!\w)(/\S*)?", re.IGNORECASE)
PLATFORM = {"twitter.com", "x.com", "t.co", "mastodon.social", "files.mastodon.social", "bsky.app", "bsky.social",
            "fedi.simonwillison.net", "pbs.twimg.com", "instagram.com"}
PREFIX = re.compile(r"^(🐦|🐘) Archive(?: \(reply to (\S+)\))?:\s*")


def normalize_links(text):
    def sub(m):
        dom, path = m.group(1).lower(), m.group(2) or ""
        dom = dom.removeprefix("www.")
        tag, who = re.match(r"/tags/(\w+)", path), re.match(r"/@(\w+)", path)
        return "#" + tag.group(1) if tag else "@" + who.group(1) if who else "" if dom in PLATFORM else dom
    return re.sub(r"[ \t]{2,}", " ", LINK.sub(sub, text))


def load_snapshot(path):
    b = Path(path).read_bytes()
    assert b[:4] == b"PSN1"
    hl = struct.unpack("<I", b[4:8])[0]
    h = json.loads(b[8:8 + hl])
    sec = lambda name: gzip.decompress(b[8 + hl + h["sections"][name][0]: 8 + hl + sum(h["sections"][name])])
    posts, v, n = json.loads(sec("posts")), sec("vecs"), h["n"]
    off = np.frombuffer(v, np.uint32, n + 1)
    tot = int(off[n])
    ids = np.frombuffer(v, np.uint16, tot, 4 * (n + 1)).astype(np.int64)
    vals = np.frombuffer(v, np.uint8, tot, 4 * (n + 1) + 2 * tot).astype(np.float32)
    scale = np.frombuffer(v, np.float32, n, 4 * (n + 1) + 3 * tot)
    rows = np.repeat(np.arange(n), np.diff(off))
    return h, posts, (rows, ids, vals * scale[rows]), json.loads(sec("vocab"))


def posts(d):
    from su_job import SU, pack_ids
    P = CACHE / "posts"
    h, rows, (r, c, v), vocab = load_snapshot(P / "post-search.bin")
    tb, tok = Tables(d), id_words(X / "sparseup-v2" / "pack" / "hf")
    D = sp.csr_matrix((v, (r, c)), shape=(len(rows), tb.V), dtype=np.float32)
    assert vocab == vocab_of(D, tok), "vocab_of does not reproduce the snapshot's vocab section"
    dtext = [normalize_links(PREFIX.sub("", row[2]).strip()).strip() + (" " + row[6]["title"] if isinstance(row[6], dict) and row[6].get("title") else "")
             for row in rows]
    pos = {row[0]: i for i, row in enumerate(rows)}
    qrows = [json.loads(x) for x in (HERE.parent / "data" / "post_queries.jsonl").read_text().splitlines() if x.strip()]
    qrows = [q for q in qrows if q["id"] in pos]                # a post deleted since the queries were written drops out
    text, t16, tall = TextBM25(dtext), TermsBM25(D, vocab), TermsBM25(D, vocab, top=None)
    su = SU(X / "sparseup-v2" / "pack" / "hf", "cpu", threads=4)
    res = {"snapshot_built": h["built"], "n_posts": len(rows), "n_sampled_posts": len(qrows), "sets": {}}
    for kind in ("kw", "nl"):
        qtext = [q[kind] for q in qrows]
        target = np.array([pos[q["id"]] for q in qrows])
        qt = [su.tokenize(t, "query") for t in qtext]
        meta = pack_ids(qt)
        Q, _ = query_matrices(tb, unpack(meta), D, su.encode_tok(qt, 2048), arms=["encoder", "tok_binary"])
        R = all_arms(text, t16, tall, Q, D, qtext)
        rank = {a: np.array([next((k for k, x in enumerate(top[i]) if x == target[i]), 10 ** 6) for i in range(len(qtext))]) for a, top in R.items()}
        bi = boot_idx(len(qtext))
        qw = [content(q) for q in qtext]
        e = {"n_queries": len(qtext), "query_words": r4(np.mean([len(w) for w in qw])),
             "query_words_in_term_vocab": r4(np.mean([w in vocab or stem(w) in vocab for ws in qw for w in ws])),
             "queries_with_an_all_words_match": r4(np.mean(text.all_match)),
             "arms": {a: {"r1": r4((k < 1).mean()), "r10": r4((k < 10).mean()), "r100": r4((k < 100).mean()),
                          "mrr10": r4(np.where(k < 10, 1 / (k + 1), 0).mean())} for a, k in rank.items()}, "pairs": {}}
        for a, b in PAIRS + [("text_and+tokens128", "text_and"), ("text_and+tokens128", "tokens128"), ("tokens128", "terms"),
                             ("tokens128", "text_and"), ("text_and+encoder128", "text_and+tokens128"), ("text+tokens128", "text_and+tokens128")]:
            e["pairs"][f"{a} - {b}"] = {
                "r10": {k: r4(x) for k, x in paired_ci((rank[a] < 10).astype(float) - (rank[b] < 10), bi).items()},
                "mrr10": {k: r4(x) for k, x in paired_ci(np.where(rank[a] < 10, 1 / (rank[a] + 1), 0) - np.where(rank[b] < 10, 1 / (rank[b] + 1), 0), bi).items()}}
        res["sets"][kind] = e
        print(kind, {a: (x["r10"], x["mrr10"]) for a, x in e["arms"].items()}, flush=True)
    (RESULTS / "first_pass_posts.json").write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    {"beir": beir, "msd": msd, "posts": posts}[sys.argv[1]](sys.argv[2] if len(sys.argv) > 2 else CACHE / "full")
