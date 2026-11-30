"""Arm 3: a fact table compiled from a supplied corpus against the corpus itself (FictionalQA).

    python3 arm3.py texts                       # tables, corpus representations, texts to embed
    python3 embed.py --embedder leaf-mt --set arm3
    python3 arm3.py score --embedder leaf-mt    # indexes, best-line solver, reader payload
    python3 arm3.py check-bm25                  # the stemmed-BM25 reimplementation against gate 2

Three representations of the same 300 documents (20 invented events) are indexed with remax_kb:

    raw_sent   the documents split into sentences
    raw_chunk  the documents under remax_kb's default ~500-character chunker
    table      the fact lines Claude Opus 5.5 compiled from them, one event per call (arm3_prep.py)

Each is scored on the 1,500 four-option questions with arm 1's best-line solver, and a stemmed
BM25 solver that follows the paper repo's bm25/bm25.py (same tokens, stemmer, stopwords, BM25
constants and the rule that a line must share a word with the question and with the option).
`score` also writes arm3/reader_payload.json.gz, the facts each representation puts in a small
reader's prompt (each option's top 2 lines under kb_fused), for reader_job.py.

FictionalQA has no validation split, so kb_fused's z-normalization uses the mean and standard
deviation of each leg's top-1 score over the scored queries themselves. That uses no labels.
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import re
import sys
from collections import Counter

import numpy as np

from common import RESULTS, ROOT, credit, paired_bootstrap, query_text, save_json

A3 = ROOT / "arm3"
REPS = ("raw_sent", "raw_chunk", "table")

# ---- the paper repo's BM25 solver (bm25/bm25.py, MIT), restated without torch -------------------
K1, B = 1.2, 0.75
TOKEN = re.compile(r"[a-z0-9]+")
STOP = set("a an and are as at be but by for if in into is it no not of on or such that the their then there these "
           "they this to was will with".split())


def stem_light(word: str) -> str:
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


def toks(text: str) -> list[str]:
    return [stem_light(t) for t in TOKEN.findall(text.lower()) if t not in STOP]


def stem_bm25(lines: list[str], qs: list[str], opts: list[list[str]], return_best: bool = False):
    """(n, 4) option scores: BM25 of each option's best line among those sharing a non-stopword
    with the question and one with the option."""
    from scipy import sparse

    docs = [Counter(toks(f)) for f in lines]
    vocab = {t: i for i, t in enumerate(sorted({t for d in docs for t in d}))}
    n, avg = len(docs), sum(sum(d.values()) for d in docs) / len(docs)
    df = Counter(t for d in docs for t in d)
    rows, cols, vals = [], [], []
    for i, d in enumerate(docs):
        length = sum(d.values())
        for t, tf in d.items():
            idf = math.log(1 + (n - df[t] + 0.5) / (df[t] + 0.5))
            rows.append(i)
            cols.append(vocab[t])
            vals.append(idf * tf * (K1 + 1) / (tf + K1 * (1 - B + B * length / avg)))
    W = sparse.csr_matrix((np.asarray(vals, dtype=np.float32), (rows, cols)), shape=(n, len(vocab)))
    Bin = sparse.csr_matrix((np.ones(len(vals), dtype=np.float32), (rows, cols)), shape=(n, len(vocab)))

    def bag(text: str) -> np.ndarray:
        v = np.zeros(len(vocab), dtype=np.float32)
        v[[vocab[t] for t in set(toks(text)) if t in vocab]] = 1.0
        return v

    logits = np.zeros((len(qs), 4), dtype=np.float32)
    best = np.full((len(qs), 4), -1, dtype=np.int32)
    for i, (q, os_) in enumerate(zip(qs, opts)):
        qv = bag(q)
        q_ok = Bin @ qv > 0
        for j, o in enumerate(os_):
            ov = bag(o)
            score = (W @ np.minimum(qv + ov, 1.0)) * (q_ok & (Bin @ ov > 0))
            logits[i, j] = score.max()
            best[i, j] = int(score.argmax()) if score.max() > 0 else -1
    return (logits, best) if return_best else logits


# ---- corpus representations ---------------------------------------------------------------------
def sentences(text: str) -> list[str]:
    out = []
    for line in text.splitlines():
        line = re.sub(r"^[#>*\-\s]+", "", line).replace("**", "").strip()
        if not line:
            continue
        for s in re.split(r"(?<=[.!?])[\"')\]]*\s+(?=[\"'(\[]*[A-Z0-9])", line):
            s = s.strip()
            if len(s.split()) >= 3:
                out.append(s)
    return out


def load_sample() -> dict:
    return json.loads((A3 / "sample.json").read_text())


def representations(sample: dict) -> dict[str, list[dict]]:
    """name -> [{"text", "event"}]; the table comes from the writer's structured output."""
    from remax_kb.pack import default_chunker

    reps = {r: [] for r in REPS}
    for d in sample["docs"]:
        reps["raw_sent"] += [{"text": s, "event": d["event"]} for s in sentences(d["text"])]
        reps["raw_chunk"] += [{"text": c.text, "event": d["event"]} for c in default_chunker(d["text"], source_path=d["id"])]
    (A3 / "tables").mkdir(exist_ok=True)
    for ev in sample["events"]:
        out = json.loads((A3 / "writer" / "results" / f"{ev}.json").read_text())
        facts = [" ".join(f.split()) for f in out["structured_output"]["facts"] if f.strip()]
        (A3 / "tables" / f"{ev}.txt").write_text("\n".join(facts) + "\n")
        reps["table"] += [{"text": f, "event": ev} for f in facts]
    return reps


def provenance(sample: dict, table: list[dict]) -> dict:
    """Share of table lines whose numbers and capitalized names all occur in that event's documents."""
    by_event = {ev: " ".join(d["text"] for d in sample["docs"] if d["event"] == ev) for ev in sample["events"]}
    ok, bad = 0, []
    for row in table:
        src, low = by_event[row["event"]], by_event[row["event"]].lower()
        words = row["text"].split()
        names = [w.strip(".,;:!?\"'()[]") for w in words[1:] if w[:1].isupper()]
        nums = re.findall(r"\d[\d,]*(?:\.\d+)?", row["text"])
        miss = [x for x in names if len(x) >= 3 and x not in src and x.lower() not in low]
        miss += [x for x in nums if x.rstrip(".,") not in src and x.replace(",", "").rstrip(".") not in src.replace(",", "")]
        if miss:
            bad.append({"line": row["text"], "missing": miss, "event": row["event"]})
        else:
            ok += 1
    return {"lines": len(table), "fully_supported": ok, "share": ok / len(table), "unsupported_examples": bad[:25],
            "unsupported": len(bad)}


def cmd_texts() -> None:
    sample = load_sample()
    reps = representations(sample)
    qs = sample["questions"]
    queries = [query_text(q["question"], o) for q in qs for o in q["options"]] + [q["question"].strip() for q in qs]
    docs = [row["text"] for r in REPS for row in reps[r]]
    (A3 / "texts.json").write_text(json.dumps({"doc": docs, "query": queries}))
    (A3 / "representations.json").write_text(json.dumps(reps))
    stats = {r: {"lines": len(v), "chars": sum(len(x["text"]) for x in v),
                 "median_chars": float(np.median([len(x["text"]) for x in v]))} for r, v in reps.items()}
    stats["documents"] = {"docs": len(sample["docs"]), "chars": sum(len(d["text"]) for d in sample["docs"])}
    stats["provenance"] = provenance(sample, reps["table"])
    save_json(RESULTS / "arm3_corpus.json", stats)
    print(json.dumps({k: v for k, v in stats.items() if k != "provenance"}, indent=1))
    p = stats["provenance"]
    print(f"provenance: {p['fully_supported']}/{p['lines']} lines fully supported ({p['share']:.3f})")
    for b in p["unsupported_examples"][:8]:
        print("  ?", b["missing"], "|", b["line"][:140])


def cmd_check_bm25() -> None:
    from common import HEADLINE_RUN, fact_lines, load_arc, repo_bm25_logits

    qs, opts, y, _ = load_arc("test")
    mine = stem_bm25(fact_lines(HEADLINE_RUN), qs, opts)
    theirs = repo_bm25_logits(HEADLINE_RUN, "test", True)
    out = {"mine": float(credit(mine, y).mean()), "repo": float(credit(theirs, y).mean()),
           "same_prediction": float((mine.argmax(1) == theirs.argmax(1)).mean()),
           "max_abs_logit_diff": float(np.abs(mine - theirs).max())}
    save_json(RESULTS / "arm3_bm25_check.json", out)
    print(json.dumps(out))


def cmd_score(embedder: str) -> None:
    from arm1 import Legs, build_index, cached_embedder, collect, fused, leg_top1, norm_stats
    from arm2_build import per_option

    sample = load_sample()
    reps = json.loads((A3 / "representations.json").read_text())
    qs = sample["questions"]
    y = np.array([q["answer"] for q in qs])
    questions, options = [q["question"] for q in qs], [q["options"] for q in qs]
    texts = [query_text(q, o) for q, os_ in zip(questions, options) for o in os_]
    emb = cached_embedder(embedder)
    vecs = emb.encode(texts, prompt="query")
    report = {"embedder": embedder, "n_questions": len(qs), "events": len(sample["events"]), "reps": {}}
    cr, ctx, all_lines, offset = {}, {}, [], 0
    for rep in REPS:
        lines = [row["text"] for row in reps[rep]]
        events = [row["event"] for row in reps[rep]]
        kb, _ = build_index(f"arm3_{rep}", emb, embedder, lines)
        legs = Legs(kb, lines, emb)
        pools = collect(legs, texts, vecs, rep)
        stats = norm_stats(pools)
        r = lambda v: v.reshape(-1, 4)  # noqa: E731
        s_logits, s_best = stem_bm25(lines, questions, options, return_best=True)
        logits = {"stem_bm25": s_logits, "kb_bm25": r(leg_top1(pools, "b")), "kb_dense": r(leg_top1(pools, "d")),
                  "dense_fp32": r(leg_top1(pools, "c")), "kb_fused": r(fused(pools, stats, 0.5, "d")),
                  "fp32_fused": r(fused(pools, stats, 0.5, "c"))}
        for k, v in logits.items():
            cr[f"{rep}__{k}"] = credit(v, y)
        picks = per_option(pools, len(qs), stats, 0.5)
        # Does the winning option's best line come from the question's own event?
        top1 = picks[:, :4]
        right_event = float(np.mean([[events[j] == q["event"] for j in row if j >= 0] and
                                     np.mean([events[j] == q["event"] for j in row if j >= 0]) for row, q in zip(top1, qs)]))
        report["reps"][rep] = {"lines": len(lines), "chars": sum(map(len, lines)), "norm_stats": stats,
                               "accuracy": {k: float(cr[f"{rep}__{k}"].mean()) for k in logits},
                               "top_lines_from_right_event": right_event}
        ctx[rep] = (np.where(picks >= 0, picks + offset, -1)).tolist()
        all_lines += lines
        offset += len(lines)
        print(rep, json.dumps(report["reps"][rep]["accuracy"]), flush=True)
    paired = {}
    for k in ("kb_fused", "stem_bm25", "kb_bm25", "kb_dense", "dense_fp32", "fp32_fused"):
        paired[f"table_minus_raw_sent__{k}"] = paired_bootstrap(cr[f"table__{k}"], cr[f"raw_sent__{k}"])
        paired[f"table_minus_raw_chunk__{k}"] = paired_bootstrap(cr[f"table__{k}"], cr[f"raw_chunk__{k}"])
    report["paired"] = paired
    report["A1_table_minus_raw_sent_kb_fused"] = paired["table_minus_raw_sent__kb_fused"]
    report["dataset_blind_grade_mean"] = float(np.mean([q["blind"] for q in qs]))
    report["dataset_informed_grade_mean"] = float(np.mean([q["informed"] for q in qs]))
    report["cache_misses"] = emb.misses
    save_json(RESULTS / f"arm3_{embedder}.json", report)
    np.savez_compressed(RESULTS / f"arm3_{embedder}_credit.npz", **{k: v.astype(np.float32) for k, v in cr.items()})
    payload = {"questions": questions, "options": options, "lines": all_lines, "ctx": ctx}
    (A3 / f"reader_payload_{embedder}.json.gz").write_bytes(gzip.compress(json.dumps(payload).encode("utf-8"), mtime=0))
    print(json.dumps(report["A1_table_minus_raw_sent_kb_fused"]))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["texts", "score", "check-bm25"])
    ap.add_argument("--embedder", default="leaf-mt")
    a = ap.parse_args()
    {"texts": cmd_texts, "check-bm25": cmd_check_bm25, "score": lambda: cmd_score(a.embedder)}[a.cmd]()


if __name__ == "__main__":
    sys.exit(main())
