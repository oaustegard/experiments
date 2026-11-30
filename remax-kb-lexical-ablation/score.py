"""Score the six lexical arms alone and fused with remax_kb's dense leg, on every set.

    python3 score.py --lexical-only     # needs only data/; writes results/lexical.json
    python3 score.py                    # needs embed.py's cache; writes results/scores.json

Lexical arms are bm25s with remax_kb's constants and token pattern, differing only in stopwords and
stemmer (PLAN.md). The dense leg is a remax_kb v2 index at writer defaults, searched with the
reader's own query encoder and Hamming scan. Fusion is remax_kb's `_fuse_ranks`, RRF and weighted
at alpha 0.7, over the top max(k*8, 64) = 80 of each leg as the reader does for k = 10.
Per-query metric values are kept in results/per_query_<name>.npz for the paired bootstrap.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

import bm25s
import numpy as np

ROOT = Path(__file__).resolve().parent
SETS = ["skills", "muninn", "muninn_hard", "scifact", "nfcorpus"]
METRIC = {"skills": ("recall", 10), "muninn": ("hit", 5), "muninn_hard": ("hit", 5),
          "scifact": ("ndcg", 10), "nfcorpus": ("ndcg", 10)}
K1, B = 1.5, 0.75  # remax_kb pack_v2 DEFAULT_BM25_K1 / _B
POOL = 80  # remax_kb read_v2: over_fetch = max(k * 8, 64) at k = 10
DEPTH = 100


def light_stem(word: str) -> str:
    """Porter (1980) steps 1a-1c: plurals, -ed/-ing, final y (the WSP paper repo's stem_light)."""
    w = word
    for suf, rep in (("sses", "ss"), ("ies", "i"), ("ss", "ss"), ("s", "")):
        if w.endswith(suf):
            w = w[: len(w) - len(suf)] + rep
            break
    for suf in ("ing", "ed"):
        if w.endswith(suf) and re.search(r"[aeiou]", w[: -len(suf)]):
            w = w[: -len(suf)]
            if w.endswith(("at", "bl", "iz")):
                w += "e"
            elif len(w) > 1 and w[-1] == w[-2] and w[-1] not in "lsz":
                w = w[:-1]
            break
    if w.endswith("y") and re.search(r"[aeiou]", w[:-1]):
        w = w[:-1] + "i"
    return w


class Light:
    def stemWords(self, words):  # noqa: N802 (the PyStemmer interface bm25s calls)
        return [light_stem(w) for w in words]


def arms() -> dict:
    import Stemmer

    snow = Stemmer.Stemmer("english")
    return {"L0": (None, None), "L1": ("english", None), "L2": (None, snow), "L3": ("english", snow),
            "L4": (None, Light()), "L5": ("english", Light())}


def tokenize(texts, stop, stem):
    return bm25s.tokenize(texts, stopwords=stop, stemmer=stem, return_ids=False, show_progress=False)


def lexical_rankings(docs: list[str], queries: list[str], stop, stem) -> list[tuple[np.ndarray, np.ndarray]]:
    r = bm25s.BM25(k1=K1, b=B)
    r.index(bm25s.tokenize(docs, stopwords=stop, stemmer=stem, show_progress=False), show_progress=False)
    vocab = r.vocab_dict
    out = []
    for toks in tokenize(queries, stop, stem):
        toks = [t for t in toks if t in vocab]
        if not toks:
            out.append((np.zeros(0, int), np.zeros(0)))
            continue
        s = np.asarray(r.get_scores(toks), dtype=np.float64)
        order = np.argsort(-s, kind="stable")[:DEPTH]
        order = order[s[order] > 0]
        out.append((order, s[order]))
    return out


def metric_row(ranked_docs: list[int], groups: list[str], gold: dict, kind: str, k: int) -> dict:
    """Credit is per group (page for muninn, chunk or document otherwise), first occurrence only."""
    seen, glist = set(), []
    for d in ranked_docs:
        g = groups[d]
        if g not in seen:
            seen.add(g)
            glist.append(g)
    rel = [gold.get(g, 0) for g in glist]
    first = next((i for i, x in enumerate(rel) if x > 0), None)
    ideal = sorted(gold.values(), reverse=True)[:10]
    idcg = sum(g / math.log2(i + 2) for i, g in enumerate(ideal))
    dcg = sum(g / math.log2(i + 2) for i, g in enumerate(rel[:10]))
    n_rel = len(gold)
    return {"main": (float(first is not None and first < k) if kind in ("hit", "recall") and n_rel == 1 else
                     (dcg / idcg if kind == "ndcg" else sum(1 for x in rel[:k] if x > 0) / n_rel)),
            "at1": float(first == 0), "mrr10": 1.0 / (first + 1) if first is not None and first < 10 else 0.0,
            "r100": sum(1 for x in rel[:100] if x > 0) / n_rel, "ndcg10": dcg / idcg}


def load(name: str):
    d = ROOT / "data" / name
    docs = [json.loads(l) for l in (d / "docs.jsonl").read_text().splitlines()]
    qs = [json.loads(l) for l in (d / "queries.jsonl").read_text().splitlines()]
    return docs, qs


def dense_rankings(name: str, docs: list[dict], n_queries: int):
    """remax_kb v2 index at writer defaults; the reader's query encoder and Hamming scan."""
    sys.path.insert(0, str(ROOT.parent / "wsp-fact-table"))
    from remax import StackedSignBitQuantizer
    from remax_kb._hamming import hamming_scan
    from remax_kb.embedders import JinaONNXEmbedder
    from remax_kb.pack import Chunk
    from remax_kb.pack_v2 import KBWriter
    from remax_kb.read_v2 import KB

    cache = ROOT / "cache" / ("muninn" if name == "muninn_hard" else name)
    dv = np.load(cache / "doc.f16.npy").astype(np.float32)
    qv = np.load(ROOT / "cache" / name / "query.f16.npy").astype(np.float32)
    texts = [d["text"] for d in docs]
    row_of = {t: i for i, t in reversed(list(enumerate(texts)))}

    class Cached(JinaONNXEmbedder):
        def encode(self, ts, *, prompt):
            assert prompt == "document"
            v = dv[[row_of[t] for t in ts]]
            return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-12)

    out = ROOT / "kb" / ("muninn" if name == "muninn_hard" else name)
    kbi = out / "idx.kbi"
    if not kbi.exists():
        out.mkdir(parents=True, exist_ok=True)
        w = KBWriter.create(name="idx", output_dir=out, embedder=Cached())
        w.add_chunks(Chunk(id=f"d{i:06d}", text=t, meta={}) for i, t in enumerate(texts))
        w.commit()
    kb = KB.open(kbi)
    q = StackedSignBitQuantizer(d=kb._dim, k=kb._k, seed=kb._seed)
    if kb._deq_rotations is not None:
        q.rotations_ = kb._deq_rotations.astype(q.dtype)
    codes = np.ascontiguousarray(kb._vectors)
    rank = []
    for v in qv[:n_queries]:
        v = v / max(np.linalg.norm(v), 1e-12)
        code = q.encode((v - kb._mean)[: kb._dim][None, :])[0]
        dist = hamming_scan(codes, code)
        order = np.argsort(dist, kind="stable")[:DEPTH]
        rank.append((order, dist[order]))
    return rank, kb


def fused(dense, lex, alpha):
    from remax_kb.read_v2 import Hit, _fuse_ranks

    out = []
    for (do, dd), (lo, ls) in zip(dense, lex):
        dh = [Hit(row=int(r), chunk_id="", dense_dist=int(x), dense_sim=0.0) for r, x in zip(do, dd)]
        lh = [Hit(row=int(r), chunk_id="", bm25_score=float(x)) for r, x in zip(lo, ls)]
        out.append([h.row for h in _fuse_ranks(dh, lh, over_fetch=POOL, alpha=alpha)])
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lexical-only", action="store_true")
    a = ap.parse_args()
    report, per_query = {}, {}
    for name in SETS:
        docs, qs = load(name)
        texts, groups, queries = [d["text"] for d in docs], [d["group"] for d in docs], [q["query"] for q in qs]
        kind, k = METRIC[name]
        dense = None
        if not a.lexical_only:
            dense, _ = dense_rankings(name, docs, len(qs))
            rows = [metric_row(list(o), groups, q["gold"], kind, k) for (o, _), q in zip(dense, qs)]
            per_query[f"{name}__dense"] = np.array([r["main"] for r in rows])
            report.setdefault(name, {})["dense"] = {m: float(np.mean([r[m] for r in rows])) for m in rows[0]}
        for arm, (stop, stem) in arms().items():
            lex = lexical_rankings(texts, queries, stop, stem)
            variants = {"alone": [list(o) for o, _ in lex]}
            if dense is not None:
                variants["rrf"] = fused(dense, lex, None)
                variants["w07"] = fused(dense, lex, 0.7)
            for mode, ranks in variants.items():
                rows = [metric_row(r, groups, q["gold"], kind, k) for r, q in zip(ranks, qs)]
                per_query[f"{name}__{arm}__{mode}"] = np.array([r["main"] for r in rows])
                report.setdefault(name, {})[f"{arm}__{mode}"] = {m: float(np.mean([r[m] for r in rows])) for m in rows[0]}
            print(name, arm, {m: round(report[name][f"{arm}__{m}"]["main"], 4) for m in variants}, flush=True)
        report[name]["metric"] = f"{kind}@{k}"
        report[name]["n_queries"] = len(qs)
        report[name]["n_docs"] = len(docs)
    tag = "lexical" if a.lexical_only else "scores"
    (ROOT / "results" / f"{tag}.json").write_text(json.dumps(report, indent=1))
    np.savez_compressed(ROOT / "results" / f"per_query_{tag}.npz", **per_query)
    print("done", flush=True)


if __name__ == "__main__":
    main()
