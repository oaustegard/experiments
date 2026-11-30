"""Embed every fact line and every retrieval query once, with a remax_kb embedder, checkpointed.

    python3 embed.py --embedder leaf-mt            # 23M-parameter int8 encoder, minutes
    python3 embed.py --embedder jina-onnx          # remax_kb's quality default, slower
    python3 embed.py --embedder leaf-mt --bench 400   # throughput only, writes nothing

Texts are deduplicated by exact string. Documents (fact lines of the eight released runs) are
encoded under the embedder's document prompt, queries (question + option, and the question alone,
for ARC test and validation) under its query prompt. With --set NAME the texts come from NAME/texts.json ({"doc": [...], "query": [...]}) and the files
get the prefix NAME_ (arm 3 uses this). Output: cache/<embedder>/{doc,query}.f16.npy
(a memmap filled in place), {doc,query}.sha.txt (row order) and {doc,query}.done (rows finished).
A rerun resumes from the last finished row, because CCotw can reap a long background job.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

from common import ROOT, RUNS, fact_lines, load_arc, query_text, sha

CACHE = ROOT / "cache"


def make_embedder(name: str):
    from remax_kb import embedders as E

    if name == "leaf-mt":
        return E.LeafMTONNXEmbedder(batch_size=32)
    if name == "jina-onnx":
        return E.JinaONNXEmbedder(max_length=256)
    raise SystemExit(f"unknown embedder {name}")


def corpus_texts() -> list[str]:
    seen, out = set(), []
    for run in RUNS:
        for line in fact_lines(run):
            if line.strip() and line not in seen:
                seen.add(line)
                out.append(line)
    return out


def query_texts() -> list[str]:
    seen, out = set(), []
    for split in ("test", "validation"):
        qs, opts, _, _ = load_arc(split)
        for q, os_ in zip(qs, opts):
            for t in [query_text(q, o) for o in os_] + [q.strip()]:
                if t not in seen:
                    seen.add(t)
                    out.append(t)
    return out


def run(kind: str, texts: list[str], emb, name: str, chunk: int, prefix: str = "") -> None:
    d = CACHE / name
    d.mkdir(parents=True, exist_ok=True)
    kind_label, kind = kind, prefix + kind
    order = sorted(range(len(texts)), key=lambda i: len(texts[i]))  # similar lengths share a batch
    texts = [texts[i] for i in order]
    (d / f"{kind}.sha.txt").write_text("\n".join(sha(t) for t in texts))
    done_f = d / f"{kind}.done"
    done = int(done_f.read_text()) if done_f.exists() else 0
    path = d / f"{kind}.f16.npy"
    mode = "r+" if path.exists() and done else "w+"
    mm = np.lib.format.open_memmap(path, mode=mode, dtype=np.float16, shape=(len(texts), emb.full_dim))
    t0, start = time.time(), done
    prompt = "document" if kind_label == "doc" else "query"
    while done < len(texts):
        batch = texts[done:done + chunk]
        mm[done:done + len(batch)] = emb.encode(batch, prompt=prompt).astype(np.float16)
        done += len(batch)
        if (done // chunk) % 20 == 0 or done == len(texts):
            mm.flush()
            done_f.write_text(str(done))
            rate = (done - start) / max(time.time() - t0, 1e-9)
            print(f"{name} {kind} {done}/{len(texts)} {rate:.1f}/s eta {(len(texts) - done) / max(rate, 1e-9) / 60:.1f} min",
                  flush=True)
    mm.flush()
    done_f.write_text(str(done))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embedder", required=True)
    ap.add_argument("--chunk", type=int, default=32)
    ap.add_argument("--bench", type=int, default=0)
    ap.add_argument("--set", default="arc", help="'arc' (default) or a name whose texts are in <set>/texts.json")
    a = ap.parse_args()
    emb = make_embedder(a.embedder)
    if a.set == "arc":
        docs, queries, prefix = corpus_texts(), query_texts(), ""
    else:
        t = json.loads((ROOT / a.set / "texts.json").read_text())
        docs, queries, prefix = list(dict.fromkeys(t["doc"])), list(dict.fromkeys(t["query"])), f"{a.set}_"
    print(f"{len(docs)} unique fact lines, {len(queries)} unique queries", flush=True)
    if a.bench:
        for kind, texts in (("doc", docs), ("query", queries)):
            rng = np.random.default_rng(0)
            sample = sorted((texts[i] for i in rng.choice(len(texts), a.bench, replace=False)), key=len)
            emb.encode(sample[:8], prompt="query")  # load
            t0 = time.time()
            for i in range(0, len(sample), a.chunk):
                emb.encode(sample[i:i + a.chunk], prompt="document" if kind == "doc" else "query")
            dt = time.time() - t0
            print(f"{a.embedder} {kind}: {a.bench / dt:.1f} texts/s -> {len(texts) / (a.bench / dt) / 60:.1f} min for all")
        return
    run("doc", docs, emb, a.embedder, a.chunk, prefix)
    run("query", queries, emb, a.embedder, a.chunk, prefix)
    print("done", flush=True)


if __name__ == "__main__":
    sys.exit(main())
