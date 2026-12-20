"""Aggregate results/results.json (run 3) and results/sanity.json into results/summary.json,
the file RESULTS.md cites."""
import json
import statistics as st
from pathlib import Path

HERE = Path(__file__).resolve().parent
r = json.loads((HERE / "results/results.json").read_text())
san = json.loads((HERE / "results/sanity.json").read_text())
ARMS = ["true", "true_chunked", "compose", "attnonly", "none"]

qs = [dict(q, ctx=c) for c, C in r["contexts"].items() for q in C["questions"]]
kq = [q for q in qs if q["kl_mean"]]
frac = lambda xs, a: round(sum(q["correct"][a] for q in xs) / len(xs), 4)

out = {
    "n_questions": len(qs),
    "accuracy": {a: frac(qs, a) for a in ARMS},
    "correct": {a: sum(q["correct"][a] for q in qs) for a in ARMS},
    "by_type": {t: {"n": len([q for q in qs if q["type"] == t]),
                    **{a: sum(q["correct"][a] for q in qs if q["type"] == t) for a in ARMS}}
                for t in ("params", "which", "const")},
    "accuracy_by_context": {c: {a: round(C["accuracy"][a], 4) for a in ARMS} for c, C in r["contexts"].items()},
    "kl_answer_median": {a: round(st.median(q["kl_mean"][a] for q in kq), 4) for a in ARMS[1:]},
    "kl_first_token_median": {a: round(st.median(q["kl_first"][a] for q in kq), 4) for a in ARMS[1:]},
    "top1_answer_mean": {a: round(st.mean(q["top1"][a] for q in kq), 4) for a in ARMS[1:]},
    "summary_kl": {c: {a: round(C["summary"]["kl_mean"][a], 4) for a in ARMS[1:]} for c, C in r["contexts"].items()},
    "summary_top1": {c: {a: round(C["summary"]["top1"][a], 4) for a in ARMS[1:]} for c, C in r["contexts"].items()},
    "state_relerr": {c: {a: round(v["mean"], 4) for a, v in C["state_relerr"].items()} for c, C in r["contexts"].items()},
    "decay_frac_heads_gt_0.01": {c: round(C["decay"]["frac_heads_gt_0.01"], 4) for c, C in r["contexts"].items()},
    "context_tokens": {c: sum(C["file_tokens"]) for c, C in r["contexts"].items()},
    "n_files": {c: len(C["files"]) for c, C in r["contexts"].items()},
    "cartridge_mb_min": round(min(b for C in r["contexts"].values() for b in C["cartridge_bytes"]) / 2**20, 1),
    "cartridge_mb_max": round(max(b for C in r["contexts"].values() for b in C["cartridge_bytes"]) / 2**20, 1),
    "kv_kb_per_token": round(sum(sum(C["kv_bytes"]) for C in r["contexts"].values())
                             / sum(sum(C["file_tokens"]) for C in r["contexts"].values()) / 1024, 2),
    "mamba_mb_per_file": round((r["contexts"]["two-large"]["cartridge_bytes"][0]
                                - r["contexts"]["two-large"]["kv_bytes"][0]) / 2**20, 1),
    "kv_header_file1_bitwise_equal": all(C["kv_header_file1_bitwise_equal"] for C in r["contexts"].values()),
    "sanity": {
        "nll_correct_grouping": round(san["nll_sessions_1024_interleave"], 3),
        "nll_nvidia_grouping": round(san["nll_sessions_1024_tile"], 3),
        "driver_vs_patched_nvidia_mean_kl": round(san["driver_interleave_vs_patched_hf_mean_kl"], 4),
        "oneshot_vs_resumed_kl_last": round(san["oneshot_vs_resumed_kl_last"], 4),
    },
    "run_seconds": round(r["timing"]["total_s"]),
    "answers_differ_true_vs_chunked": sum(q["answers"]["true"] != q["answers"]["true_chunked"] for q in qs),
    "grade_flips_true_vs_chunked": sum(q["correct"]["true"] != q["correct"]["true_chunked"] for q in qs),
}
out["kl_ratio_to_noise"] = {a: round(out["kl_answer_median"][a] / out["kl_answer_median"]["true_chunked"], 1)
                            for a in ("compose", "attnonly", "none")}
(HERE / "results/summary.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
