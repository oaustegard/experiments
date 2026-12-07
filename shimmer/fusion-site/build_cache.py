"""Score the 450 austegard.com site queries with the deployed Shimmer model and BM25 variants.
Writes cache.npz: per-query doc-level score matrices (max over chunks, title chunk included), targets, types."""
import gzip, json, sys
from pathlib import Path
import numpy as np, bm25s, Stemmer
from model2vec.sparse import SparseStaticModel

HERE = Path(__file__).resolve().parent
FIX = HERE.parent / "eval" / "fixtures"
MODEL = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/user/oaustegard/oaustegard.github.io/scripts/site-search/model")

rows = [json.loads(l) for l in gzip.open(FIX / "site-corpus-2026-12-07.jsonl.gz", "rt")]
titles = {}
for r in rows:
    titles.setdefault(r["doc_id"], r["title"])
order = list(titles); ix = {d: i for i, d in enumerate(order)}
texts, owner = [], []
for r in rows:
    texts.append(r["title"] + ". " + (r["heading"] + ". " if r.get("heading") else "") + r["text"]); owner.append(ix[r["doc_id"]])
for d in order:
    texts.append(titles[d]); owner.append(ix[d])
owner = np.array(owner); oi = np.argsort(owner, kind="stable"); starts = np.r_[0, np.flatnonzero(np.diff(owner[oi])) + 1]
pool = lambda S: np.maximum.reduceat(S[:, oi], starts, axis=1).astype(np.float32)

sq = json.load(open(FIX / "site_queries.json")); sq = sq["queries"] if isinstance(sq, dict) else sq
qs = [q["query"] for q in sq]
out = {"types": np.array([q["type"] for q in sq]), "qid": np.array([q["qid"] for q in sq]),
       "target": np.array([ix.get(q["doc_id"], -1) for q in sq]), "kind_src": np.array([q["source"] for q in sq])}

m = SparseStaticModel.from_pretrained(str(MODEL))
D = m.encode_document(texts).tocsr(); Q = m.encode_query(qs)
out["shimmer"] = pool((Q @ D.T).toarray()); print("shimmer done", flush=True)

stem = Stemmer.Stemmer("english")
for name, k1, b, st in [("bm25", 1.5, 0.75, True), ("bm25_k09b04", 0.9, 0.4, True), ("bm25_nostem", 1.5, 0.75, False)]:
    s = stem if st else None
    r = bm25s.BM25(k1=k1, b=b); r.index(bm25s.tokenize(texts, stopwords="en", stemmer=s, show_progress=False), show_progress=False)
    qt = bm25s.tokenize(qs, stopwords="en", stemmer=s, show_progress=False, return_ids=False) if False else None
    S = np.zeros((len(qs), len(texts)), np.float32)
    for i, q in enumerate(qs):
        toks = bm25s.tokenize([q], stopwords="en", stemmer=s, show_progress=False, return_ids=False)[0]
        if toks:
            S[i] = r.get_scores(toks)
    out[name] = pool(S); print(name, "done", flush=True)
np.savez_compressed(HERE / "cache.npz", **out)
print("docs", len(order), "chunks", len(texts), "queries", len(qs), "missing targets", int((out["target"] < 0).sum()))
