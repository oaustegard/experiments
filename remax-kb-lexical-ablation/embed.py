"""Embed each set's documents and queries once with remax_kb's JinaONNXEmbedder, checkpointed.

    python3 embed.py            # every set; resumes where it stopped

Writes cache/<set>/{doc,query}.f16.npy in docs.jsonl / queries.jsonl order, filled in place, with
{doc,query}.done holding the rows finished. Prints a literal `done` line at the end.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
SETS = ["skills", "muninn", "scifact", "nfcorpus"]  # muninn_hard shares muninn's documents
BATCH = 16


def run(path: Path, texts: list[str], prompt: str, emb) -> None:
    done_f = path.with_suffix(".done")
    done = int(done_f.read_text()) if done_f.exists() else 0
    order = sorted(range(len(texts)), key=lambda i: len(texts[i]))
    mm = np.lib.format.open_memmap(path, mode="r+" if path.exists() and done else "w+", dtype=np.float16,
                                   shape=(len(texts), emb.full_dim))
    t0, start = time.time(), done
    while done < len(texts):
        idx = order[done:done + BATCH]
        mm[idx] = emb.encode([texts[i] for i in idx], prompt=prompt).astype(np.float16)
        done += len(idx)
        if done % (BATCH * 25) == 0 or done == len(texts):
            mm.flush()
            done_f.write_text(str(done))
            rate = (done - start) / max(time.time() - t0, 1e-9)
            print(f"{path.parent.name} {path.stem} {done}/{len(texts)} {rate:.1f}/s", flush=True)
    mm.flush()
    done_f.write_text(str(done))


def main() -> None:
    from remax_kb.embedders import JinaONNXEmbedder

    emb = JinaONNXEmbedder(max_length=512)
    for name in SETS + ["muninn_hard"]:
        d, c = ROOT / "data" / name, ROOT / "cache" / name
        c.mkdir(parents=True, exist_ok=True)
        if name in SETS:
            run(c / "doc.f16.npy", [json.loads(l)["text"] for l in (d / "docs.jsonl").read_text().splitlines()], "document", emb)
        run(c / "query.f16.npy", [json.loads(l)["query"] for l in (d / "queries.jsonl").read_text().splitlines()], "query", emb)
    print("done", flush=True)


if __name__ == "__main__":
    main()
