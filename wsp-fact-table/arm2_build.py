"""Arm 2, step 1: pick the facts each condition puts in the prompt, and render the Kaggle job.

    python3 arm2_build.py --embedder leaf-mt [--limit 200]

Reads arm 1's retrieval pools for the headline run (kb/<embedder>/pools_<run>_test.npz) and its
normalization constants (results/arm1_<embedder>.json), and writes

    results/arm2_contexts.npz   per condition, (n_questions, 8) line indices into the run's
                                non-blank lines, -1 padded
    arm2_job_rendered.py        reader_job.py with those indices embedded (gitignored)

Conditions (PLAN.md): facts_opt = each option's top 2 lines under kb_fused, interleaved
A1 B1 C1 D1 A2 B2 C2 D2 and deduplicated; facts_bm25 = the same from the lexical leg alone;
facts_q = top 8 under kb_fused with the question alone as the query; random = 8 lines drawn
uniformly (seed 0).
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json

import numpy as np

from arm1 import KBDIR, Legs, build_index, cached_embedder, collect
from common import HEADLINE_RUN, RESULTS, ROOT, load_arc

K = 8


def ranked(pools: dict, i: int, stats: dict, alpha: float | None) -> list[int]:
    """Line indices for query i, best first. alpha=None ranks by the lexical leg alone."""
    if alpha is None:
        idx = pools["b_idx"][i]
        return [int(j) for j in idx[idx >= 0]]
    (md, sd), (mb, sb) = stats["d"], stats["b"]
    best = {}
    for leg in "db":
        idx = pools[f"{leg}_idx"][i]
        for pos in range(int((idx >= 0).sum())):
            f = alpha * (pools[f"{leg}_d"][i, pos] - md) / sd + (1 - alpha) * (pools[f"{leg}_b"][i, pos] - mb) / sb
            j = int(idx[pos])
            best[j] = max(best.get(j, -np.inf), float(f))
    return sorted(best, key=lambda j: (-best[j], j))


def distinct(seq: list[int], lines: list[str] | None, k: int) -> list[int]:
    """First k indices with distinct line text (the released texts repeat some lines verbatim)."""
    seen, out = set(), []
    for j in seq:
        key = lines[j] if lines is not None else j
        if key not in seen:
            seen.add(key)
            out.append(j)
    return out[:k]


def per_option(pools: dict, n: int, stats: dict, alpha: float | None, lines: list[str] | None = None) -> np.ndarray:
    """Each option's two best distinct lines, interleaved A1 B1 C1 D1 A2 B2 C2 D2, then deduplicated."""
    out = np.full((n, K), -1, dtype=np.int32)
    for q in range(n):
        tops = [distinct(ranked(pools, 4 * q + o, stats, alpha), lines, 2) for o in range(4)]
        seq = distinct([t[r] for r in range(2) for t in tops if len(t) > r], lines, K)
        out[q, :len(seq)] = seq
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embedder", required=True)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--run", default=HEADLINE_RUN)
    a = ap.parse_args()
    qs, opts, y, _ = load_arc("test")
    n = len(qs)
    pools = dict(np.load(KBDIR / a.embedder / f"pools_{a.run}_test.npz"))
    stats = json.loads((RESULTS / f"arm1_{a.embedder}.json").read_text())["runs"][a.run]["norm_stats"]
    emb = cached_embedder(a.embedder)
    kb, lines = build_index(a.run, emb, a.embedder)
    legs = Legs(kb, lines, emb)
    q_texts = [q.strip() for q in qs]
    q_pools = collect(legs, q_texts, emb.encode(q_texts, prompt="query"), "question-only")
    ctx = {
        "facts_opt": per_option(pools, n, stats, 0.5, lines),
        "facts_bm25": per_option(pools, n, stats, None, lines),
        "facts_q": np.full((n, K), -1, dtype=np.int32),
        "random": np.stack([np.random.default_rng([0, i]).choice(len(lines), K, replace=False) for i in range(n)]).astype(np.int32),
    }
    for q in range(n):
        seq = distinct(ranked(q_pools, q, stats, 0.5), lines, K)
        ctx["facts_q"][q, :len(seq)] = seq
    np.savez_compressed(RESULTS / "arm2_contexts.npz", **ctx)
    answer_in = {c: float(np.mean([any(opts[q][y[q]].strip().lower() in lines[j].lower() for j in ctx[c][q] if j >= 0)
                                   for q in range(n)])) for c in ctx}
    info = {"embedder": a.embedder, "run": a.run, "n_lines": len(lines), "k": K,
            "mean_facts": {c: float((v >= 0).sum(1).mean()) for c, v in ctx.items()},
            "share_with_answer_text_in_some_fact": answer_in,
            "cache_misses": emb.misses}
    (RESULTS / "arm2_contexts.json").write_text(json.dumps(info, indent=1))
    print(json.dumps(info, indent=1))
    buf = io.BytesIO()
    np.savez_compressed(buf, **ctx)
    job = (ROOT / "reader_job.py").read_text()
    job = job.replace('LIMIT = 0  # __LIMIT__', f"LIMIT = {a.limit}")
    job = job.replace('CONTEXTS_B64 = ""  # __CONTEXTS_B64__', f'CONTEXTS_B64 = "{base64.b64encode(buf.getvalue()).decode()}"')
    job = job.replace('QUESTIONS_SHA1 = ""  # __QUESTIONS_SHA1__',
                      f'QUESTIONS_SHA1 = "{hashlib.sha1(chr(10).join(qs).encode("utf-8")).hexdigest()}"')
    job = job.replace('PAYLOAD_URL = ""  # __PAYLOAD_URL__', 'PAYLOAD_URL = ""')
    assert "__LIMIT__" not in job and "__CONTEXTS_B64__" not in job and "__QUESTIONS_SHA1__" not in job
    (ROOT / "arm2_job_rendered.py").write_text(job)
    print(f"arm2_job_rendered.py: {len(job) / 1e3:.0f} KB, limit {a.limit}")


if __name__ == "__main__":
    main()
