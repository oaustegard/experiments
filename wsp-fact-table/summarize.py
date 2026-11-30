"""Collect every arm's results into results/summary.json and print the tables RESULTS.md quotes.

    python3 summarize.py

summary.json holds flat, rounded values (accuracies as percentages to one decimal, paired
differences in points to one decimal) so RESULTS.md can cite each number with an evidence ref.
Missing arms are skipped, so this runs at any stage.
"""
from __future__ import annotations

import json

from common import HEADLINE_RUN, PAIRED_RUNS, RESULTS, RUNS, save_json

SHORT = {"free-arc_blind_K0_r0": "designed_g1_r0", "free-arc_blind_K0_r1": "designed_g1_r1",
         "free5-arc_blind_K0_r0": "designed_g5_r0", "free5-arc_blind_K0_r1": "designed_g5_r1",
         "mem_assoc2-arc_blind_K0_r0": "assoc_g1_r0", "mem_assoc2-arc_blind_K0_r1": "assoc_g1_r1",
         "mem_assoc2_g5-arc_blind_K0_r0": "assoc_g5_r0", "mem_assoc2_g5-arc_blind_K0_r1": "assoc_g5_r1"}


def pct(x: float) -> float:
    return round(100 * x, 1)


def diff(d: dict) -> dict:
    return {"diff": round(100 * d["diff"], 1), "lo": round(100 * d["lo"], 1), "hi": round(100 * d["hi"], 1)}


def load(name: str):
    p = RESULTS / name
    return json.loads(p.read_text()) if p.exists() else None


def main() -> None:
    out: dict = {}
    gate = load("gate/bm25_gate.json")
    if gate:
        out["gate"] = {
            "bm25_files": len(gate),
            "bm25_files_exact": sum(r["bm25_stemmed_accuracy"] == r["stored_bm25_stemmed_accuracy"]
                                    and r["bm25_accuracy"] == r["stored_bm25_accuracy"] for r in gate),
            "table_models": {SHORT[r]: pct(load(f"gate/{RUNS[r]['model'].replace('/', '__')}.json")["test_accuracy"]) for r in PAIRED_RUNS},
            "table_models_exact": sum(load(f"gate/{RUNS[r]['model'].replace('/', '__')}.json")["test_matches_stored"] for r in PAIRED_RUNS),
        }
    for emb in ("jina-onnx", "leaf-mt"):
        a1 = load(f"arm1_{emb}.json")
        if not a1:
            continue
        key = f"arm1_{emb.replace('-', '_')}"
        out[key] = {"runs": {}}
        print(f"\n== arm 1, {emb}: ARC test accuracy (%)")
        cols = ["table", "repo_bm25", "kb_bm25", "kb_dense", "dense_fp32", "kb_fused", "kb_fused_tuned", "kb_rrf_pick", "fp32_fused", "fp32_fused_tuned"]
        print("run".ljust(16) + "lines".rjust(7) + "".join(c.rjust(17) for c in cols))
        for run, r in a1["runs"].items():
            acc = {k: pct(v) for k, v in r["test_accuracy"].items()}
            row = {"lines": r["lines"], "accuracy": acc, "alpha_tuned": r["alpha_tuned"],
                   "paired": {k: diff(v) for k, v in r.get("paired", {}).items()},
                   "dense_tie_rate_pct": pct(r["test_dense_tie_rate"])}
            if "test_accuracy_by_subset" in r:
                row["by_subset"] = {s: {k: pct(v) for k, v in a.items()} for s, a in r["test_accuracy_by_subset"].items()}
            out[key]["runs"][SHORT[run]] = row
            print(SHORT[run].ljust(16) + str(r["lines"]).rjust(7) + "".join((f"{acc[c]:.1f}" if c in acc else "-").rjust(17) for c in cols))
        print("paired, points [95% interval]:")
        for run in PAIRED_RUNS:
            if run in a1["runs"] and "paired" in a1["runs"][run]:
                p = a1["runs"][run]["paired"]
                print(f"  {SHORT[run]:16s}" + "  ".join(
                    f"{k.split('_', 1)[0] if k[0] == 'P' else k}: {100 * v['diff']:+.1f} [{100 * v['lo']:+.1f}, {100 * v['hi']:+.1f}]"
                    for k, v in p.items() if k.startswith("P") or k in ("table_minus_dense_fp32", "table_minus_fp32_fused")))
        runs = out[key]["runs"]
        paired = [SHORT[r] for r in PAIRED_RUNS if SHORT[r] in runs]
        out[key]["P1_null_runs"] = sum(runs[r]["paired"]["P1_table_minus_kb_fused"]["lo"] <= 0 <= runs[r]["paired"]["P1_table_minus_kb_fused"]["hi"] for r in paired)
        out[key]["P1_table_wins_runs"] = sum(runs[r]["paired"]["P1_table_minus_kb_fused"]["lo"] > 0 for r in paired)
        out[key]["P1_hybrid_wins_runs"] = sum(runs[r]["paired"]["P1_table_minus_kb_fused"]["hi"] < 0 for r in paired)
        out[key]["paired_runs"] = len(paired)
        out[key]["kb_fused_beats_repo_bm25_runs"] = sum(runs[r]["paired"]["P2_kb_fused_minus_repo_bm25"]["lo"] > 0 for r in runs)
        out[key]["runs_scored"] = len(runs)
        if SHORT[HEADLINE_RUN] in runs:
            out[key]["headline"] = runs[SHORT[HEADLINE_RUN]]
        for name in ("dense_fp32", "kb_fused", "kb_bm25", "repo_bm25"):
            vals = [r["accuracy"][name] for r in runs.values()]
            out[key][f"{name}_min"], out[key][f"{name}_max"] = min(vals), max(vals)
        ex = load(f"explore_{emb}.json")
        if ex and HEADLINE_RUN in ex["runs"]:
            h = ex["runs"][HEADLINE_RUN]
            out[key]["posthoc_headline"] = {
                "table_plus_dense": pct(h["table_plus_dense"]), "dense_plus_repo_bm25": pct(h["dense_plus_repo_bm25"]),
                "table_plus_dense_minus_dense": diff(h["table_plus_dense_minus_dense"]),
                "table_plus_dense_minus_table": diff(h["table_plus_dense_minus_table"]),
                "overlap_kb_fused": {k: (pct(v) if k == "either" else v) for k, v in h["overlap"]["kb_fused"].items()},
                "overlap_dense_fp32": {k: (pct(v) if k == "either" else v) for k, v in h["overlap"]["dense_fp32"].items()}}
    a2 = load("arm2.json")
    if a2:
        out["arm2"] = {}
        print("\n== arm 2: small readers on ARC test (%), facts from the headline table")
        for model, r in a2["models"].items():
            m = model.replace("-", "_").replace(".", "_")
            out["arm2"][m] = {"n": r["n"], "accuracy": {k: pct(v) for k, v in r["accuracy"].items()},
                              "paper_closed": pct(r["paper_closed"]) if r.get("paper_closed") else None,
                              "paired": {k: diff(v) for k, v in r["paired"].items()},
                              "mean_prompt_tokens": {k: round(v) for k, v in r.get("mean_prompt_tokens", {}).items()}}
            print(f"  {model:20s}" + "  ".join(f"{k}={pct(v):.1f}" for k, v in r["accuracy"].items()))
            for k in ("facts_opt_minus_closed", "facts_opt_minus_table", "facts_opt_minus_random", "random_minus_closed"):
                if k in r["paired"]:
                    v = r["paired"][k]
                    print(f"      {k}: {100 * v['diff']:+.1f} [{100 * v['lo']:+.1f}, {100 * v['hi']:+.1f}]")
    hk = load("haiku.json")
    if hk:
        out["haiku"] = {"n": hk["n"], "accuracy": {k: pct(v) for k, v in hk["accuracy"].items()},
                        "table_model_on_sample": pct(hk["table_model_on_sample"]),
                        "facts_opt_minus_closed": diff(hk["facts_opt_minus_closed"]), "cost_usd": hk["cost_usd"]}
        print("\n== Haiku:", json.dumps(out["haiku"]))
    corpus = load("arm3_corpus.json")
    if corpus:
        out["arm3_corpus"] = {k: corpus[k] for k in ("raw_sent", "raw_chunk", "table", "documents")}
        out["arm3_corpus"]["table_chars_ratio"] = round(corpus["documents"]["chars"] / corpus["table"]["chars"], 1)
        out["arm3_corpus"]["provenance_share_pct"] = pct(corpus["provenance"]["share"])
        out["arm3_corpus"]["provenance_supported"] = corpus["provenance"]["fully_supported"]
    for emb in ("jina-onnx", "leaf-mt"):
        a3 = load(f"arm3_{emb}.json")
        if not a3:
            continue
        key = f"arm3_{emb.replace('-', '_')}"
        out[key] = {"reps": {rep: {"lines": r["lines"], "chars": r["chars"], "accuracy": {k: pct(v) for k, v in r["accuracy"].items()},
                                   "top_lines_from_right_event_pct": pct(r["top_lines_from_right_event"])}
                             for rep, r in a3["reps"].items()},
                    "paired": {k: diff(v) for k, v in a3["paired"].items()},
                    "blind_pct": pct(a3["dataset_blind_grade_mean"]), "informed_pct": pct(a3["dataset_informed_grade_mean"])}
        print(f"\n== arm 3, {emb}: FictionalQA accuracy (%) by representation")
        for rep, r in a3["reps"].items():
            print(f"  {rep:10s} lines={r['lines']:5d} " + "  ".join(f"{k}={pct(v):.1f}" for k, v in r["accuracy"].items()))
        for k, v in a3["paired"].items():
            if "raw_sent" in k:
                print(f"      {k}: {100 * v['diff']:+.1f} [{100 * v['lo']:+.1f}, {100 * v['hi']:+.1f}]")
    a3r = load("arm3_reader.json")
    if a3r:
        out["arm3_reader"] = {}
        print("\n== arm 3 reader: FictionalQA accuracy (%)")
        for model, r in a3r["models"].items():
            m = model.replace("-", "_").replace(".", "_")
            out["arm3_reader"][m] = {"n": r["n"], "accuracy": {k: pct(v) for k, v in r["accuracy"].items()},
                                     "paired": {k: diff(v) for k, v in r["paired"].items()},
                                     "mean_prompt_tokens": {k: round(v) for k, v in r.get("mean_prompt_tokens", {}).items()}}
            print(f"  {model:20s}" + "  ".join(f"{k}={pct(v):.1f}" for k, v in r["accuracy"].items()))
            for k, v in r["paired"].items():
                print(f"      {k}: {100 * v['diff']:+.1f} [{100 * v['lo']:+.1f}, {100 * v['hi']:+.1f}]")
    costs = {}
    ledger = RESULTS.parent / "arm3" / "writer_ledger.jsonl"
    if ledger.exists():
        rows = [json.loads(x) for x in ledger.read_text().splitlines() if x.strip()]
        costs["writer_usd"] = round(sum(r["cost"] for r in rows), 2)
        costs["writer_calls"] = len(rows)
        costs["writer_output_tokens"] = sum(r["out_tok"] for r in rows)
    kg = load("kaggle_seconds.json")
    if kg:
        costs["kaggle_gpu_minutes"] = {k: round(v / 60) for k, v in kg.items()}
    if hk:
        costs["haiku_usd"] = hk["cost_usd"]
    out["costs"] = costs
    save_json(RESULTS / "summary.json", out)


if __name__ == "__main__":
    main()
