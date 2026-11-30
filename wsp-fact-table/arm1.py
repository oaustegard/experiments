"""Arm 1: index each released fact text with remax_kb and score ARC options by their best line.

    python3 arm1.py --embedder leaf-mt            # all eight runs, validation + test
    python3 arm1.py --embedder leaf-mt --runs free5-arc_blind_K0_r1 --limit 200   # smoke

Needs embed.py's cache for the embedder. For each run text it builds a remax_kb v2 index (writer
defaults: 1-bit SimHash codes at dim=256, k=8; bm25s lexical leg), then for every query (question
plus one option) scores every line under three legs:

    d   remax_kb dense leg: fraction of agreeing code bits (what KB._dense_search returns)
    b   remax_kb lexical leg: BM25 (what KB._bm25_search returns)
    c   float cosine with the same embedder, no codec (the dense ceiling)

and keeps, per query, each leg's top POOL lines with all three scores. The fusions in PLAN.md are
computed from those pools by score(), so no retriever is re-run to change a fusion weight.

Before any scoring, parity(): on 50 queries the batched legs must equal KB._dense_search and
KB._bm25_search, and the reciprocal-rank pick must equal KB.search(k=1).

Output: results/arm1_<embedder>.json (accuracies, paired bootstraps) and
results/arm1_<embedder>_credit.npz (per-question credit and prediction for every retriever),
plus kb/<embedder>/pools_<run>_<split>.npz (regenerable, gitignored) for arm 2.
"""
from __future__ import annotations

import argparse
import shutil
import sys
import time
from pathlib import Path

import numpy as np

from common import (HEADLINE_RUN, PAIRED_RUNS, RESULTS, ROOT, RUNS, credit, fact_lines, gate_logits,
                    load_arc, paired_bootstrap, query_text, repo_bm25_logits, save_json, sha)

POOL = 64  # remax_kb's default fusion pool: max(k * 8, 64) per leg
RRF_C = 60
ALPHAS = [round(0.1 * i, 1) for i in range(1, 10)]
CACHE = ROOT / "cache"
KBDIR = ROOT / "kb"


# ----------------------------------------------------------------------------------------------
# Embedder backed by embed.py's cache. Subclasses the real class rather than wrapping it, because
# remax_kb checks fingerprint() against the manifest when it opens an index (METHODS.md).
# ----------------------------------------------------------------------------------------------
def cached_embedder(name: str):
    from remax_kb import embedders as E

    base = {"leaf-mt": E.LeafMTONNXEmbedder, "jina-onnx": E.JinaONNXEmbedder}[name]

    class Cached(base):
        def __init__(self):
            super().__init__()
            self.sets, self.misses = {"doc": [], "query": []}, 0
            for kind in ("doc", "query"):
                # embed.py writes one file set per --set: "doc.*" for ARC, "<name>_doc.*" otherwise.
                for f in sorted((CACHE / name).glob(f"*{kind}.sha.txt")):
                    stem = f.name[: -len(".sha.txt")]
                    shas = f.read_text().split("\n")
                    done = int((CACHE / name / f"{stem}.done").read_text())
                    if done != len(shas):
                        raise SystemExit(f"{name} {stem} cache is unfinished ({done}/{len(shas)}); run embed.py")
                    self.sets[kind].append(({s: i for i, s in enumerate(shas)},
                                            np.load(CACHE / name / f"{stem}.f16.npy", mmap_mode="r")))

        def lookup(self, kind, text):
            h = sha(text)
            for rows, mm in self.sets[kind]:
                i = rows.get(h)
                if i is not None:
                    return mm[i]
            return None

        def encode(self, texts, *, prompt):
            kind = "doc" if prompt == "document" else "query"
            got = [self.lookup(kind, t) for t in texts]
            if any(g is None for g in got):
                self.misses += sum(g is None for g in got)
                return super().encode(list(texts), prompt=prompt)
            v = np.asarray(np.stack(got), dtype=np.float32)
            return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-12)

    return Cached()


def build_index(run: str, emb, name: str, lines: list[str] | None = None):
    """A remax_kb v2 index with writer defaults, one chunk per line. `lines` defaults to the
    non-blank lines of the released text for `run`; arm 3 passes its own."""
    from remax_kb.pack import Chunk
    from remax_kb.pack_v2 import KBWriter
    from remax_kb.read_v2 import KB

    out = KBDIR / name / run
    if lines is None:
        lines = [ln for ln in fact_lines(run) if ln.strip()]
    kbi = out / f"{run}.kbi"
    if not kbi.exists():
        if out.exists():
            shutil.rmtree(out)
        out.mkdir(parents=True)
        w = KBWriter.create(name=run, output_dir=out, embedder=emb)
        w.add_chunks(Chunk(id=f"L{i:05d}", text=ln, meta={}) for i, ln in enumerate(lines))
        w.commit()
    kb = KB.open(kbi)
    assert len(kb) == len(lines), (len(kb), len(lines))
    return kb, lines


# ----------------------------------------------------------------------------------------------
# The three legs, scored in full for one query.
# ----------------------------------------------------------------------------------------------
class Legs:
    def __init__(self, kb, lines, emb):
        from remax import StackedSignBitQuantizer
        from remax_kb._hamming import hamming_scan
        from remax_kb.read_v2 import tokenize_query

        self.kb, self.emb, self.n = kb, emb, len(lines)
        self.scan, self.tok = hamming_scan, tokenize_query
        self.codes = np.ascontiguousarray(kb._vectors)
        self.bits = kb._total_bits
        # The reader's query encoder (KB.encode_query_code), built once instead of per query.
        q = StackedSignBitQuantizer(d=kb._dim, k=kb._k, seed=kb._seed)
        if kb._deq_rotations is not None:
            q.rotations_ = kb._deq_rotations.astype(q.dtype)
        self.quant = q
        self.docs = emb.encode(lines, prompt="document")  # (N, D) float32, unit norm
        self.live = np.array([kb._row_of_live[i] for i in range(self.n)], dtype=np.int64)
        assert (self.live == np.arange(self.n)).all()

    def code(self, vec: np.ndarray) -> np.ndarray:
        centered = np.asarray(vec, dtype=np.float32) - self.kb._mean
        return self.quant.encode(centered[: self.kb._dim][None, :])[0]

    def score(self, text: str, vec: np.ndarray):
        d = 1.0 - self.scan(self.codes, self.code(vec)).astype(np.float64) / self.bits
        toks = self.tok(text)
        b = np.asarray(self.kb._bm25.get_scores(toks), dtype=np.float64) if toks else np.zeros(self.n)
        c = (self.docs @ vec).astype(np.float64)
        return d, b, c


def top(scores: np.ndarray, k: int, positive_only: bool = False) -> np.ndarray:
    """Row indices of the k best, ties to the lower row, as the reader's stable argsort orders them."""
    order = np.argsort(-scores, kind="stable")[:k]
    if positive_only:
        order = order[scores[order] > 0]
    return order


def collect(legs: Legs, texts: list[str], vecs: np.ndarray, log: str) -> dict:
    """Per query: each leg's top POOL rows and all three scores at those rows (padded with -1)."""
    n = len(texts)
    out = {f"{leg}_{f}": np.full((n, POOL), -1 if f == "idx" else np.nan, dtype=np.int32 if f == "idx" else np.float32)
           for leg in "dbc" for f in ("idx", "d", "b", "c")}
    t0 = time.time()
    for i, (text, vec) in enumerate(zip(texts, vecs)):
        d, b, c = legs.score(text, vec)
        for leg, s, pos in (("d", d, False), ("b", b, True), ("c", c, False)):
            idx = top(s, POOL, pos)
            out[f"{leg}_idx"][i, :len(idx)] = idx
            for f, v in (("d", d), ("b", b), ("c", c)):
                out[f"{leg}_{f}"][i, :len(idx)] = v[idx]
        if (i + 1) % 2000 == 0:
            print(f"  {log} {i + 1}/{n} {(i + 1) / (time.time() - t0):.0f} q/s", flush=True)
    return out


# ----------------------------------------------------------------------------------------------
# Option scores from the pools.
# ----------------------------------------------------------------------------------------------
def leg_top1(pools: dict, leg: str) -> np.ndarray:
    """A leg's best score per query; 0 for a lexical leg that matched nothing."""
    v = pools[f"{leg}_{leg}"][:, 0].astype(np.float64)
    return np.where(np.isnan(v), 0.0, v)


def norm_stats(val_pools: dict) -> dict:
    return {leg: (float(leg_top1(val_pools, leg).mean()), float(leg_top1(val_pools, leg).std()) or 1.0) for leg in "dbc"}


def fused(pools: dict, stats: dict, alpha: float, dense: str = "d") -> np.ndarray:
    """Best fused line score per query: max over the dense leg's pool and the lexical leg's of
    alpha*z(dense) + (1-alpha)*z(bm25)."""
    n = pools["b_idx"].shape[0]
    (md, sd), (mb, sb) = stats[dense], stats["b"]
    out = np.zeros(n)
    for i in range(n):
        nd, nb = int((pools[f"{dense}_idx"][i] >= 0).sum()), int((pools["b_idx"][i] >= 0).sum())
        f_d = alpha * (pools[f"{dense}_{dense}"][i, :nd] - md) / sd + (1 - alpha) * (pools[f"{dense}_b"][i, :nd] - mb) / sb
        f_b = alpha * (pools[f"b_{dense}"][i, :nb] - md) / sd + (1 - alpha) * (pools["b_b"][i, :nb] - mb) / sb
        out[i] = max(f_d.max(), f_b.max() if nb else -np.inf)
    return out


def rrf_pick(di: np.ndarray, bi: np.ndarray) -> tuple[int, int]:
    """remax_kb's _fuse_ranks, reciprocal-rank mode: returns (row, position in the lexical pool or -1)."""
    score, order = {}, []
    for r, row in enumerate(di):
        score[int(row)] = 1.0 / (RRF_C + r + 1)
        order.append(int(row))
    lex_pos = {}
    for r, row in enumerate(bi):
        row = int(row)
        lex_pos[row] = r
        if row in score:
            score[row] += 1.0 / (RRF_C + r + 1)
        else:
            score[row] = 1.0 / (RRF_C + r + 1)
            order.append(row)
    best = max(order, key=lambda row: score[row])  # first maximum in insertion order, as a stable sort keeps
    return best, lex_pos.get(best, -1)


def rrf_line_score(pools: dict, stats: dict, alpha: float, dense: str = "d") -> np.ndarray:
    """Score of the line remax_kb's RRF puts first, under the weighted sum at alpha."""
    n = pools["b_idx"].shape[0]
    (md, sd), (mb, sb) = stats[dense], stats["b"]
    out = np.zeros(n)
    for i in range(n):
        di, bi = pools[f"{dense}_idx"][i], pools["b_idx"][i]
        di, bi = di[di >= 0], bi[bi >= 0]
        best, lp = rrf_pick(di, bi)
        dp = np.flatnonzero(di == best)
        if len(dp):
            dv, bv = pools[f"{dense}_{dense}"][i, dp[0]], pools[f"{dense}_b"][i, dp[0]]
        else:
            dv, bv = pools[f"b_{dense}"][i, lp], pools["b_b"][i, lp]
        out[i] = alpha * (dv - md) / sd + (1 - alpha) * (bv - mb) / sb
    return out


def option_logits(pools: dict, stats: dict, alpha_d: float, alpha_c: float) -> dict:
    """Every retriever's (n_questions, 4) option scores. Queries are ordered question-major."""
    r = lambda v: v.reshape(-1, 4)  # noqa: E731
    return {
        "kb_bm25": r(leg_top1(pools, "b")),
        "kb_dense": r(leg_top1(pools, "d")),
        "dense_fp32": r(leg_top1(pools, "c")),
        "kb_fused": r(fused(pools, stats, 0.5, "d")),
        "kb_fused_tuned": r(fused(pools, stats, alpha_d, "d")),
        "kb_rrf_pick": r(rrf_line_score(pools, stats, 0.5, "d")),
        "fp32_fused": r(fused(pools, stats, 0.5, "c")),
        "fp32_fused_tuned": r(fused(pools, stats, alpha_c, "c")),
    }


# ----------------------------------------------------------------------------------------------
def parity(kb, legs: Legs, emb, texts: list[str], vecs: np.ndarray, n: int = 50) -> dict:
    """The batched legs against the reader's own search paths, on n queries spread over the set."""
    worst_d = worst_b = 0.0
    rrf_same = 0
    for i in np.linspace(0, len(texts) - 1, n).astype(int):
        d, b, _ = legs.score(texts[i], vecs[i])
        hd = kb._dense_search(texts[i], emb)
        worst_d = max(worst_d, max(abs(h.dense_sim - d[h.row]) for h in hd))
        assert [h.row for h in hd[:POOL]] == list(top(d, POOL)), "dense order differs from the reader"
        hb = kb._bm25_search(texts[i])
        worst_b = max(worst_b, max((abs(h.bm25_score - b[h.row]) for h in hb), default=0.0))
        assert [h.row for h in hb[:POOL]] == list(top(b, POOL, True)), "lexical order differs from the reader"
        best, _ = rrf_pick(top(d, POOL), top(b, POOL, True))
        hits = kb.search(texts[i], embedder=emb, k=1)
        rrf_same += int(bool(hits) and hits[0].row == best)
    assert worst_d < 1e-9 and worst_b < 1e-4, (worst_d, worst_b)
    assert rrf_same == n, f"RRF pick matched KB.search on {rrf_same}/{n}"
    return {"queries": n, "max_abs_dense_diff": worst_d, "max_abs_bm25_diff": worst_b, "rrf_top1_matches": rrf_same}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--embedder", required=True)
    ap.add_argument("--runs", nargs="*", default=list(RUNS))
    ap.add_argument("--limit", type=int, default=0, help="first N questions per split (smoke test)")
    a = ap.parse_args()
    emb = cached_embedder(a.embedder)
    splits = {}
    for split in ("validation", "test"):
        qs, opts, y, sub = load_arc(split)
        if a.limit:
            qs, opts, y, sub = qs[:a.limit], opts[:a.limit], y[:a.limit], sub[:a.limit]
        texts = [query_text(q, o) for q, os_ in zip(qs, opts) for o in os_]
        splits[split] = {"texts": texts, "vecs": emb.encode(texts, prompt="query"), "y": y, "subset": sub}
    report = {"embedder": a.embedder, "pool": POOL, "runs": {}}
    credits = {}
    suffix = f"_limit{a.limit}" if a.limit else ""
    for run in a.runs:
        t0 = time.time()
        kb, lines = build_index(run, emb, a.embedder)
        legs = Legs(kb, lines, emb)
        par = parity(kb, legs, emb, splits["test"]["texts"], splits["test"]["vecs"])
        pools = {s: collect(legs, v["texts"], v["vecs"], f"{run} {s}") for s, v in splits.items()}
        if not a.limit:
            for s in pools:
                np.savez_compressed(KBDIR / a.embedder / f"pools_{run}_{s}.npz", **pools[s])
        stats = norm_stats(pools["validation"])
        yv, yt = splits["validation"]["y"], splits["test"]["y"]
        val_acc = {dense: {al: float(credit(fused(pools["validation"], stats, al, dense).reshape(-1, 4), yv).mean())
                           for al in ALPHAS} for dense in "dc"}
        alpha = {dense: max(ALPHAS, key=lambda al: (val_acc[dense][al], -abs(al - 0.5))) for dense in "dc"}
        row = {"lines": len(lines), "parity": par, "norm_stats": stats, "alpha_tuned": alpha,
               "validation_accuracy_by_alpha": val_acc, "manifest_binarizer": {k: v for k, v in kb.manifest["binarizer"].items()
                                                                              if k != "mean_vector_b64"}}
        for split, y in (("validation", yv), ("test", yt)):
            logits = option_logits(pools[split], stats, alpha["d"], alpha["c"])
            cr = {k: credit(v, y) for k, v in logits.items()}
            if not a.limit:
                cr["repo_bm25"] = credit(repo_bm25_logits(run, split, True), y)
                cr["repo_bm25_unstemmed"] = credit(repo_bm25_logits(run, split, False), y)
                g = gate_logits(run, split)
                if g is not None:
                    cr["table"] = credit(g, y)
            row[f"{split}_accuracy"] = {k: float(v.mean()) for k, v in cr.items()}
            row[f"{split}_dense_tie_rate"] = float((np.sort(logits["kb_dense"], 1)[:, -1] == np.sort(logits["kb_dense"], 1)[:, -2]).mean())
            if split == "test":
                for k, v in cr.items():
                    credits[f"{run}__{k}"] = v.astype(np.float32)
                for k, v in logits.items():
                    credits[f"{run}__{k}__pred"] = v.argmax(1).astype(np.int8)
                if "table" in cr:
                    row["paired"] = {
                        "P1_table_minus_kb_fused": paired_bootstrap(cr["table"], cr["kb_fused"]),
                        "P2_kb_fused_minus_repo_bm25": paired_bootstrap(cr["kb_fused"], cr["repo_bm25"]),
                        "P3_table_minus_repo_bm25": paired_bootstrap(cr["table"], cr["repo_bm25"]),
                        "table_minus_kb_fused_tuned": paired_bootstrap(cr["table"], cr["kb_fused_tuned"]),
                        "table_minus_fp32_fused": paired_bootstrap(cr["table"], cr["fp32_fused"]),
                        "table_minus_fp32_fused_tuned": paired_bootstrap(cr["table"], cr["fp32_fused_tuned"]),
                        "table_minus_kb_dense": paired_bootstrap(cr["table"], cr["kb_dense"]),
                        "table_minus_dense_fp32": paired_bootstrap(cr["table"], cr["dense_fp32"]),
                        "table_minus_kb_rrf_pick": paired_bootstrap(cr["table"], cr["kb_rrf_pick"]),
                        "dense_fp32_minus_kb_dense": paired_bootstrap(cr["dense_fp32"], cr["kb_dense"]),
                        "kb_bm25_minus_repo_bm25": paired_bootstrap(cr["kb_bm25"], cr["repo_bm25"]),
                    }
                elif "repo_bm25" in cr:
                    row["paired"] = {"P2_kb_fused_minus_repo_bm25": paired_bootstrap(cr["kb_fused"], cr["repo_bm25"])}
                if not a.limit:
                    sub = splits["test"]["subset"]
                    row["test_accuracy_by_subset"] = {s: {k: float(v[sub == s].mean()) for k, v in cr.items()}
                                                      for s in ("ARC-Easy", "ARC-Challenge")}
        row["seconds"] = round(time.time() - t0, 1)
        report["runs"][run] = row
        acc = row["test_accuracy"]
        print(f"{run}: " + " ".join(f"{k}={v:.4f}" for k, v in acc.items()) + f" alpha={alpha} ({row['seconds']}s)", flush=True)
        save_json(RESULTS / f"arm1_{a.embedder}{suffix}.json", report)
        np.savez_compressed(RESULTS / f"arm1_{a.embedder}{suffix}_credit.npz", **credits)
    report["cache_misses"] = emb.misses
    report["headline_run"] = HEADLINE_RUN
    report["paired_runs"] = PAIRED_RUNS
    save_json(RESULTS / f"arm1_{a.embedder}{suffix}.json", report)


if __name__ == "__main__":
    sys.exit(main())
