"""Build the five query sets as data/<set>/docs.jsonl and data/<set>/queries.jsonl.

    python3 prep.py --site <muninn.austegard.com checkout>

docs.jsonl: {"id", "text", "group"} per document, in index order. `group` is what a hit is credited
to: the chunk id for `skills`, the page for the muninn sets, the BEIR document id for BEIR.
queries.jsonl: {"id", "query", "gold": {group: relevance}}.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent
EXP = ROOT.parent
DATA = ROOT / "data"


def write(name: str, docs: list[dict], queries: list[dict], note: dict) -> None:
    d = DATA / name
    d.mkdir(parents=True, exist_ok=True)
    (d / "docs.jsonl").write_text("".join(json.dumps(x) + "\n" for x in docs))
    (d / "queries.jsonl").write_text("".join(json.dumps(x) + "\n" for x in queries))
    print(name, json.dumps({"docs": len(docs), "queries": len(queries), **note}))


def skills() -> None:
    src = EXP / "toc-path-remax_kb" / "data"
    docs = [json.loads(l) for l in (src / "chunks_A.jsonl").read_text().splitlines()]
    ids = {d["id"] for d in docs}
    qs = [json.loads(l) for l in (src / "queries.jsonl").read_text().splitlines()]
    assert all(q["gold_id"] in ids for q in qs)
    write("skills", [{"id": d["id"], "text": d["text"], "group": d["id"]} for d in docs],
          [{"id": f"s{i}", "query": q["query"], "gold": {q["gold_id"]: 1}} for i, q in enumerate(qs)], {})


def muninn(site: Path) -> None:
    sys.path.insert(0, str(site / "scripts"))
    from build_muninn_kb import walk_corpus

    chunks = list(walk_corpus(site))
    docs = [{"id": c.id, "text": c.text, "group": c.id.rsplit("#", 1)[0]} for c in chunks]
    pages = {d["group"] for d in docs}
    for name, f in (("muninn", "queries.json"), ("muninn_hard", "queries_hard.json")):
        qs = json.loads((EXP / "muninn-search-ettin" / "data" / f).read_text())
        keep = [q for q in qs if q["chunk_id"].rsplit("#", 1)[0] in pages]
        write(name, docs, [{"id": f"{name}{i}", "query": q["query"], "gold": {q["chunk_id"].rsplit("#", 1)[0]: 1}}
                           for i, q in enumerate(keep)],
              {"pages": len(pages), "queries_dropped_page_gone": len(qs) - len(keep)})


def beir(name: str) -> None:
    src = DATA / "beir" / name
    corpus = pd.read_parquet(src / "corpus.parquet")
    queries = pd.read_parquet(src / "queries.parquet")
    qrels = pd.read_csv(src / "test.tsv", sep="\t", dtype=str)
    gold = defaultdict(dict)
    for r in qrels.itertuples(index=False):
        if int(r[2]) > 0:
            gold[r[0]][r[1]] = int(r[2])
    qtext = dict(zip(queries["_id"].astype(str), queries["text"]))
    docs = [{"id": str(i), "text": f"{t} {x}".strip(), "group": str(i)}
            for i, t, x in zip(corpus["_id"], corpus["title"].fillna(""), corpus["text"].fillna(""))]
    qs = [{"id": q, "query": qtext[q], "gold": g} for q, g in sorted(gold.items()) if q in qtext]
    write(name, docs, qs, {"qrels_queries": len(gold)})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", type=Path, required=True)
    a = ap.parse_args()
    skills()
    muninn(a.site)
    beir("scifact")
    beir("nfcorpus")
