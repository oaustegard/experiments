"""Post hoc analyses for arm 1. Nothing here was pre-registered; RESULTS.md reports it as such.

    python3 explore.py --embedder leaf-mt       # results/explore_<embedder>.json

1. Overlap: on the paired runs, how many questions the table and each retriever both answer,
   and how many only one of them answers. Two systems at the same accuracy can be right on
   different questions.
2. A stronger lexical leg: remax_kb's BM25 has no stemming, keeps stopwords and does not require a
   line to share a word with both question and option, and it scores about 7 points below the
   paper repo's BM25 here. `dense_plus_repo_bm25` sums, per option, the z-scored float cosine of
   the best dense line and the z-scored score of the repo's stemmed BM25 (z constants from the
   validation split), which asks what a hybrid with a task-appropriate lexical leg reaches.
3. Table plus retriever: the table model's own option scores, standardized within each question,
   plus the dense leg's. If the table's rules capture something retrieval misses, the sum should
   beat both.
"""
from __future__ import annotations

import argparse

import numpy as np

from arm1 import KBDIR, leg_top1
from common import PAIRED_RUNS, RESULTS, RUNS, credit, gate_logits, load_arc, paired_bootstrap, repo_bm25_logits, save_json


def z_global(test: np.ndarray, val: np.ndarray) -> np.ndarray:
    return (test - val.mean()) / (val.std() or 1.0)


def z_within(x: np.ndarray) -> np.ndarray:
    s = x.std(1, keepdims=True)
    return (x - x.mean(1, keepdims=True)) / np.where(s == 0, 1.0, s)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embedder", required=True)
    a = ap.parse_args()
    _, _, y, _ = load_arc("test")
    cred = np.load(RESULTS / f"arm1_{a.embedder}_credit.npz")
    out = {"embedder": a.embedder, "runs": {}}
    for run in RUNS:
        if not (KBDIR / a.embedder / f"pools_{run}_validation.npz").exists() or f"{run}__kb_fused" not in cred:
            print(run, "not scored yet, skipped")
            continue
        pt = dict(np.load(KBDIR / a.embedder / f"pools_{run}_test.npz"))
        pv = dict(np.load(KBDIR / a.embedder / f"pools_{run}_validation.npz"))
        dense_t, dense_v = leg_top1(pt, "c").reshape(-1, 4), leg_top1(pv, "c").reshape(-1, 4)
        bm_t, bm_v = repo_bm25_logits(run, "test"), repo_bm25_logits(run, "validation")
        hybrid = z_global(dense_t, dense_v) + z_global(bm_t, bm_v)
        row = {"dense_plus_repo_bm25": float(credit(hybrid, y).mean()),
               "dense_fp32": float(credit(dense_t, y).mean()), "repo_bm25": float(credit(bm_t, y).mean())}
        if run in PAIRED_RUNS:
            table_logits = gate_logits(run, "test")
            table = credit(table_logits, y)
            row["table"] = float(table.mean())
            row["table_minus_dense_plus_repo_bm25"] = paired_bootstrap(table, credit(hybrid, y))
            both = z_within(table_logits.astype(np.float64)) + z_within(dense_t)
            row["table_plus_dense"] = float(credit(both, y).mean())
            row["table_plus_dense_minus_table"] = paired_bootstrap(credit(both, y), table)
            row["table_plus_dense_minus_dense"] = paired_bootstrap(credit(both, y), credit(dense_t, y))
            row["overlap"] = {}
            for name in ("kb_fused", "dense_fp32", "repo_bm25"):
                other = cred[f"{run}__{name}"]
                t, o = table == 1, other == 1
                row["overlap"][name] = {"both": int((t & o).sum()), "table_only": int((t & ~o).sum()),
                                        "retriever_only": int((~t & o).sum()), "neither": int((~t & ~o).sum()),
                                        "either": float((t | o).mean())}
        out["runs"][run] = row
        print(run, {k: (round(v, 4) if isinstance(v, float) else v) for k, v in row.items() if k != "overlap"})
    save_json(RESULTS / f"explore_{a.embedder}.json", out)


if __name__ == "__main__":
    main()
