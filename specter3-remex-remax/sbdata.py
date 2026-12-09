"""Readers for the released SPECTER-Bench ranking and retrieval folders.

A re-implementation of allenai/specter3 src/specter3/eval/data.py (load_ranking,
load_retrieval) and eval/models.py::prefixes for the SPECTER3 models, kept to the
sets this experiment scores: no entity markers, no whole papers, no list scoring.
SPECTER3 prompts only asymmetric sets ("prompts: asymmetric"); documents never.

Every text the model sees is keyed by sha1 of the exact string, so the encoder job
and the benchmark agree without sharing row order.
"""
from __future__ import annotations

import glob
import hashlib
import json
import os

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq


def key(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()


def query_prefix(s: dict) -> str:
    return f"Instruct: {s['prompt']}\nQuery: " if s.get("prompt") and not s.get("symmetric") else ""


def _documents(folder: str, doc_ids) -> dict[str, str]:
    with pa.memory_map(os.path.join(folder, "document_store.arrow"), "r") as src:
        table = pa.ipc.open_file(src).read_all()
    table = table.filter(pc.is_in(table.column("doc_id"), value_set=pa.array(sorted(set(doc_ids)))))
    return {r["doc_id"]: r["text"] for r in table.select(["doc_id", "text"]).to_pylist() if r.get("text")}


def _read(folder: str, table: str, partition: str) -> list[dict]:
    files = sorted(glob.glob(os.path.join(folder, table, "**", f"split={partition}", "*.parquet"), recursive=True))
    if not files:
        raise FileNotFoundError(f"no {table} files for split={partition} under {folder}")
    return [r for f in files for r in pq.read_table(f).to_pylist()]


def load_ranking(root: str, s: dict, split: str = "test") -> list[dict]:
    """Rows {qid, query, pos: [text], neg: [text]}; a row needs a positive and a negative."""
    folder = os.path.join(root, "data", s["part"], split)
    rows = [r for p in s.get("partitions", [split]) for r in _read(folder, "query_records", p)]
    for r in rows:
        c = r["candidates"]
        r["candidates"] = json.loads(c) if isinstance(c, str) else c
    needed = {c["doc_id"] for r in rows for c in r["candidates"]} | {r["doc_id"] for r in rows if r.get("doc_id")}
    docs = _documents(folder, needed)
    out = []
    for r in rows:
        query = r.get("query_text") or docs.get(r.get("doc_id"))
        pos = [docs[c["doc_id"]] for c in r["candidates"] if c["label"] > 0 and c["doc_id"] in docs]
        neg = [docs[c["doc_id"]] for c in r["candidates"] if c["label"] <= 0 and c["doc_id"] in docs]
        if query and pos and neg:
            out.append({"qid": r["query_id"], "query": query, "pos": pos, "neg": neg})
    return out


def load_retrieval(root: str, s: dict) -> list[dict]:
    """One dict per partition: queries [{qid, query}], docs {key: text}, relevant / skip {qid: set(keys)}.
    Identical documents collapse onto one key (the doc_id of the first copy)."""
    r = s["retrieval"]
    folder = os.path.join(root, "data", s["part"], r["split"])
    out = []
    for p in r.get("partitions", ["test"]):
        corpus = _read(folder, "corpus", p)
        store = _documents(folder, [c["doc_id"] for c in corpus])
        keymap, docs = {}, {}
        for c in corpus:
            k, t = c["doc_id"], store[c["doc_id"]]
            keymap[c["doc_id"]] = k
            docs.setdefault(k, t)
        relevant, skip = {}, {}
        for q in _read(folder, "qrels", p):
            if q["doc_id"] not in keymap:
                continue
            if q["skip"]:
                skip.setdefault(q["query_id"], set()).add(keymap[q["doc_id"]])
            elif q["label"] == 1:
                relevant.setdefault(q["query_id"], set()).add(keymap[q["doc_id"]])
        for qid in skip:
            skip[qid] -= relevant.get(qid, set())
        queries = [{"qid": q["query_id"], "query": q["query_text"]} for q in _read(folder, "queries", p)]
        out.append({"queries": queries, "docs": docs, "relevant": relevant, "skip": skip})
    return out


def all_texts(root: str, sets: list[dict]) -> dict[str, str]:
    """{sha1: text} of every string the benchmark encodes, prefixes applied."""
    texts = {}
    for s in sets:
        qp = query_prefix(s)
        for r in load_ranking(root, s):
            for t in [qp + r["query"], *r["pos"], *r["neg"]]:
                texts[key(t)] = t
        for part in load_retrieval(root, s):
            for t in part["docs"].values():
                texts[key(t)] = t
            for q in part["queries"]:
                t = qp + q["query"]
                texts[key(t)] = t
    return texts
