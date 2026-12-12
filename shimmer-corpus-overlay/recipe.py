"""Tune Shimmer for a corpus: an alias overlay written by Claude Haiku, then a saved model and index.

    python3 recipe.py build CORPUS.jsonl OUT/ [--queries Q.jsonl] [--min-df 3] [--cap 3000] [--terms F] [--raw DIR]
    python3 recipe.py search OUT/ "query text" [-k 10]
    python3 recipe.py msd DIR                      # the MSD catalog as DIR/msd_corpus.jsonl and DIR/msd_dev.jsonl

CORPUS.jsonl: one document a line, {"id": ..., "text": ...} with an optional "title".
Q.jsonl (optional): labelled queries, {"query": ..., "relevant": [document ids]}; the MSD run used 115, and fewer were not tested.

build:
  1. Terms: corpus words of 3+ characters the stock tokenizer breaks into 2+ pieces, and hyphenated symbols with a
     digit, two capitals or a Greek letter, seen in at least --min-df documents (mine.py: mine_terms).
  2. Aliases: Claude Haiku gets up to --cap terms, 150 a call with one sentence each, and lists other names it
     knows for each (agent/PROMPT.md). $0.09 to $0.11 per 3,000 terms. Replies are cached in OUT/raw/, keyed by the
     batch's content, so a changed flag never reuses a stale reply.
  3. Overlay: the alias groups, one new vocabulary row per group; each matched name in a document or query gets
     the group's token appended after it.
  4. Weight: with no labelled queries, the alias overlay at g = 1, which helped or tied on all three test sets'
     development queries. With --queries, the overlay (aliases, or aliases + term rows) and g in 0.5..8 that
     score best on them by recall@10, against stock Shimmer; stock wins if nothing beats it.
  5. Saves OUT/model (model2vec SparseStaticModel), OUT/overlay.json (groups, token names, g, choice) and
     OUT/index.npz (the encoded corpus).
search: rewrites the query with the overlay, encodes it and prints the top k document ids with scores.
"""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from agent_aliases import BATCH, PROMPT, ask, cache_name, groups, parse, snippets
from lib import Matcher, build_model, load_shimmer, token_names
from mine import mine_terms
from run_overlay import merge
from scipy.sparse import load_npz, save_npz

G = (0.5, 1.0, 2.0, 4.0, 8.0)


def read_jsonl(p):
    return [json.loads(x) for x in Path(p).read_text().splitlines() if x.strip()]


def rewrite_all(overlay, vocab, texts):
    m = Matcher(overlay["concepts"], vocab); names = token_names(len(overlay["concepts"]))
    return [m.rewrite(t, names) for t in texts]


def recall10(model, docs, queries, rel_idx):
    D = model.encode_document(docs); Q = model.encode_query(queries)
    S = (Q @ D.T).toarray()
    top = np.argsort(-S, axis=1, kind="stable")[:, :10]
    return float(np.mean([len(set(t) & r) / min(len(r), 10) for t, r in zip(top, rel_idx)]))


def aliases(docs, concepts, vocab, raw, cap):
    concepts = concepts[:cap]
    snip = snippets(docs, concepts, vocab)
    batches = [list(range(a, min(a + BATCH, len(concepts)))) for a in range(0, len(concepts), BATCH)]
    raw.mkdir(parents=True, exist_ok=True)

    def one(b):
        body = "\n".join(f"{concepts[i][0]}\t{snip.get(i, '')}" for i in batches[b])
        f = raw / cache_name(body)
        if f.exists():
            return parse(f.read_text()), 0.0
        text, _, cost = ask(PROMPT + "\n\n" + body)
        f.write_text(text)
        return parse(text), cost
    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(one, range(len(batches))))
    print(f"aliases: {len(batches)} batches, ${sum(c for _, c in res):.3f} spent this run", flush=True)
    return {"concepts": groups([r for rs, _ in res for r in rs]), "edges": []}


def build(a):
    rows = read_jsonl(a.corpus)
    ids = [str(r.get("id", i)) for i, r in enumerate(rows)]
    docs = [((r.get("title") or "") + " " + r["text"]).strip() for r in rows]
    stock = load_shimmer(); vocab = stock.tokenizer.get_vocab()
    if a.terms:
        terms = {"concepts": json.loads(Path(a.terms).read_text())["concepts"], "edges": []}
    else:
        terms = {"concepts": [[s] for s, _ in mine_terms(docs, stock.tokenizer, a.min_df)], "edges": []}
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    alias = aliases(docs, terms["concepts"], vocab, Path(a.raw) if a.raw else out / "raw", a.cap)
    print(f"{len(docs)} documents, {len(terms['concepts'])} terms, {len(alias['concepts'])} alias groups", flush=True)
    choice = {"overlay": "aliases", "g": 1.0, "picked_on": "default (no labelled queries)"}
    overlays = {"aliases": alias, "aliases+terms": merge(alias, terms)}
    if a.queries:
        qs = read_jsonl(a.queries); pos = {d: i for i, d in enumerate(ids)}
        rel = [{pos[d] for d in q["relevant"] if d in pos} for q in qs]
        keep = [i for i, r in enumerate(rel) if r]
        qtext = [qs[i]["query"] for i in keep]; rel = [rel[i] for i in keep]
        scores = {("stock", 0.0): recall10(stock, docs, qtext, rel)}
        for name, ov in overlays.items():
            d, q = rewrite_all(ov, vocab, docs), rewrite_all(ov, vocab, qtext)
            for g in G:
                scores[(name, g)] = recall10(build_model(stock, ov, g)[0], d, q, rel)
        (name, g), best = max(scores.items(), key=lambda kv: kv[1])
        choice = {"overlay": name, "g": g, "picked_on": f"{len(qtext)} labelled queries, recall@10 {best:.4f} (stock {scores[('stock', 0.0)]:.4f})",
                  "grid": {f"{n}@{x}": round(v, 4) for (n, x), v in scores.items()}}
    print("choice:", {k: v for k, v in choice.items() if k != "grid"}, flush=True)
    if choice["overlay"] == "stock":
        ov, model, docs_rw = {"concepts": [], "edges": []}, stock, docs
    else:
        ov = overlays[choice["overlay"]]
        model, _ = build_model(stock, ov, choice["g"])
        docs_rw = rewrite_all(ov, vocab, docs)
    model.save_pretrained(str(out / "model"))
    (out / "overlay.json").write_text(json.dumps({**ov, "names": token_names(len(ov["concepts"])), "choice": choice}))
    save_npz(out / "index.npz", model.encode_document(docs_rw).tocsr())
    (out / "ids.json").write_text(json.dumps(ids))
    print("saved", out, flush=True)


def search(a):
    from model2vec.sparse import SparseStaticModel
    out = Path(a.out)
    model = SparseStaticModel.from_pretrained(str(out / "model"))
    ov = json.loads((out / "overlay.json").read_text()); ids = json.loads((out / "ids.json").read_text())
    q = a.query
    if ov["concepts"]:
        q = Matcher(ov["concepts"], load_shimmer().tokenizer.get_vocab()).rewrite(q, ov["names"])
    s = (model.encode_query([q]) @ load_npz(out / "index.npz").T).toarray()[0]
    for i in np.argsort(-s)[:a.k]:
        print(f"{s[i]:.4f}\t{ids[i]}")


def msd(a):
    """Write the MSD catalog in the build format, with its 115 development queries, to reproduce RESULTS.md."""
    from lib import load_msd
    ds = load_msd(); d = Path(a.dir); d.mkdir(parents=True, exist_ok=True)
    ids = [f"d{i}" for i in range(len(ds["docs"]))]
    (d / "msd_corpus.jsonl").write_text("".join(json.dumps({"id": i, "text": t}) + "\n" for i, t in zip(ids, ds["docs"])))
    (d / "msd_dev.jsonl").write_text("".join(json.dumps({"query": q, "relevant": [ids[j] for j in r]}) + "\n" for q, r in zip(ds["dev"]["queries"], ds["dev"]["rel"])))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build")
    b.add_argument("corpus"); b.add_argument("out")
    b.add_argument("--queries"); b.add_argument("--min-df", type=int, default=3); b.add_argument("--cap", type=int, default=3000)
    b.add_argument("--terms", help="a terms overlay to use instead of mining (overlays/<set>/terms.json)")
    b.add_argument("--raw", help="directory of cached Haiku replies (default OUT/raw)")
    s = sub.add_parser("search")
    s.add_argument("out"); s.add_argument("query"); s.add_argument("-k", type=int, default=10)
    sub.add_parser("msd").add_argument("dir")
    a = ap.parse_args()
    {"build": build, "search": search, "msd": msd}[a.cmd](a)
