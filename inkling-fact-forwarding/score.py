#!/usr/bin/env python3
"""Scores results/*.jsonl from harness.py: accuracy, equal-budget comparisons, paired bootstrap CIs, the paper's ladder,
extraction recall and wall-clock. Standard library only.

    python3 score.py results/heldout.jsonl                 # writes results/summary.json, prints the tables
    python3 score.py results/dev_pilot.jsonl --out results/dev_summary.json

Budgets. Two accountings, because prompts dominate the cost here:
  raw       every lane's prompt tokens count in full, plus all generated tokens (the plan's default; a shared prefill is
            charged once per lane, as if there were no prefix sharing);
  computed  the prefill actually run (a shared prefill once) plus all generated tokens.
vote@n and pass@n use the first n of the 16 shared-prefill samples; n is chosen per accounting so that the mean tokens
of vote@n are closest to the mean tokens of the arm it is compared with (never below 1, never above 16).
"""
from __future__ import annotations

import argparse
import json
import os
import random
import statistics
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
FWD_ARMS = ["fwd", "fwd-hub", "ctx-fwd", "fwd8"]
RESAMPLES = 10_000
BOOT_SEED = 20261127


def load(path: str) -> dict[str, dict[int, dict]]:
    by_arm: dict[str, dict[int, dict]] = defaultdict(dict)
    with open(path, encoding="utf-8") as f:
        for line in f:
            r = json.loads(line)
            if "task" in r:
                by_arm[r["arm"]][r["task"]] = r
    return by_arm


def vote_at(choices: list, n: int) -> str | None:
    head = choices[:n]
    votes = Counter(c for c in head if c)
    if not votes:
        return None
    top = max(votes.values())
    return next(c for c in head if c and votes[c] == top)          # ties go to the first lane


def vote_correct(row: dict, n: int) -> bool:
    return vote_at(row["result"]["choices"], n) == row["answer"]


def pass_correct(row: dict, n: int) -> bool:
    return any(c == row["answer"] for c in row["result"]["choices"][:n])


def vote_acc_exp(row: dict, n: int, reps: int = 400) -> float:
    """Expected accuracy of a majority vote over n of the 16 samples: random n-subsets, ties to the lowest lane.
    Removes the dependence of vote@n on which lanes happen to come first."""
    choices, gold = row["result"]["choices"], row["answer"]
    if n >= len(choices):
        return float(vote_at(choices, len(choices)) == gold)
    rng = random.Random(f"{row['task']}-{n}")
    hits = 0
    for _ in range(reps):
        idx = sorted(rng.sample(range(len(choices)), n))
        hits += vote_at([choices[i] for i in idx], n) == gold
    return hits / reps


def pass_acc_exp(row: dict, n: int) -> float:
    """Exact expected pass@n over random n-subsets of the 16 samples."""
    from math import comb
    choices, gold = row["result"]["choices"], row["answer"]
    k, m = sum(c == gold for c in choices), len(choices)
    return 1.0 - comb(m - k, n) / comb(m, n)


def vote_tokens(row: dict, n: int, kind: str) -> float:
    gen = sum(row["result"]["gen_tokens_each"][:n])
    c0 = row["calls"][0]
    prompt = (c0["prompt_tokens_computed"] if kind == "computed"
              else row["result"]["samples_per_lane_prompt_tokens"] * n)
    return prompt + gen


def arm_tokens(row: dict, kind: str) -> float:
    t = row["tokens"]
    return (t["prompt_computed"] if kind == "computed" else t["prompt_raw"]) + t["gen"]


def match_n(vote_rows: list[dict], target_mean: float, kind: str) -> int:
    best, best_gap = 1, float("inf")
    for n in range(1, 17):
        gap = abs(statistics.mean(vote_tokens(r, n, kind) for r in vote_rows) - target_mean)
        if gap < best_gap:
            best, best_gap = n, gap
    return best


def boot_diff(a: list[int], b: list[int], seed: int = BOOT_SEED) -> dict:
    """Paired bootstrap of mean(a - b) over tasks."""
    n = len(a)
    d = [x - y for x, y in zip(a, b)]
    rng = random.Random(seed)
    means = sorted(sum(d[rng.randrange(n)] for _ in range(n)) / n for _ in range(RESAMPLES))
    lo, hi = means[int(0.025 * RESAMPLES)], means[int(0.975 * RESAMPLES) - 1]
    return {"diff": round(sum(d) / n, 4), "ci_lo": round(lo, 4), "ci_hi": round(hi, 4), "n": n,
            "beats": lo > 0, "loses": hi < 0}


def acc(x: list[int]) -> float:
    return round(sum(x) / len(x), 4) if x else float("nan")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("results")
    ap.add_argument("--out", default=os.path.join(HERE, "results", "summary.json"))
    a = ap.parse_args()
    arms = load(a.results)
    S: dict = {"source": os.path.basename(a.results), "arms_present": {k: len(v) for k, v in arms.items()}}

    need = [k for k in ("solo", "vote") + tuple(FWD_ARMS) if k in arms]
    common = sorted(set.intersection(*(set(arms[k]) for k in need))) if need else []
    S["tasks_scored"] = len(common)
    if not common:
        print("no task has every arm yet")
        return 1
    ok = {k: [int(arms[k][t]["result"]["correct"]) for t in common] for k in need}
    vrows = [arms["vote"][t] for t in common] if "vote" in arms else []

    # ---- accuracy per arm, with the lane-count variants of vote and pass@n
    S["accuracy"] = {k: acc(v) for k, v in ok.items()}
    if vrows:
        S["accuracy"]["vote@16"] = acc([int(vote_correct(r, 16)) for r in vrows])
        S["accuracy"]["pass@16"] = acc([int(pass_correct(r, 16)) for r in vrows])
        S["vote_curve"] = {n: acc([vote_acc_exp(r, n) for r in vrows]) for n in (1, 2, 4, 8, 12, 16)}
        S["pass_curve"] = {n: acc([pass_acc_exp(r, n) for r in vrows]) for n in (1, 2, 4, 8, 12, 16)}
        S["vote_curve_first_n"] = {n: acc([int(vote_correct(r, n)) for r in vrows]) for n in (1, 2, 4, 8, 12, 16)}
        S["pass_curve_first_n"] = {n: acc([int(pass_correct(r, n)) for r in vrows]) for n in (1, 2, 4, 8, 12, 16)}
        S["per_lane_accuracy"] = [acc([int(r["result"]["choices"][i] == r["answer"]) for r in vrows]) for i in range(16)]

    # ---- tokens and wall-clock per arm
    S["mean_tokens"] = {}
    for k in need:
        rows = [arms[k][t] for t in common]
        S["mean_tokens"][k] = {"raw": round(statistics.mean(arm_tokens(r, "raw") for r in rows)),
                               "computed": round(statistics.mean(arm_tokens(r, "computed") for r in rows)),
                               "prompt_raw": round(statistics.mean(r["tokens"]["prompt_raw"] for r in rows)),
                               "gen": round(statistics.mean(r["tokens"]["gen"] for r in rows))}
    S["wall"] = {}
    for k in need:
        rows = [arms[k][t] for t in common]
        clean = [r for r in rows if not r["tokens"]["contended"]]
        S["wall"][k] = {"mean_s": round(statistics.mean(r["tokens"]["wall_s"] for r in rows), 2),
                        "median_s": round(statistics.median(r["tokens"]["wall_s"] for r in rows), 2),
                        "uncontended_tasks": len(clean),
                        "mean_s_uncontended": round(statistics.mean(r["tokens"]["wall_s"] for r in clean), 2) if clean else None,
                        "tasks_per_hour_sequential": round(3600 / statistics.mean(r["tokens"]["wall_s"] for r in (clean or rows)), 1)}

    # ---- differences against solo, and the equal-budget ladder
    S["vs_solo"], S["budget"], S["ladder"] = {}, {}, {}
    for k in FWD_ARMS:
        if k not in ok:
            continue
        S["vs_solo"][k] = boot_diff(ok[k], ok["solo"])
        S["budget"][k] = {}
        for kind in ("raw", "computed"):
            target = statistics.mean(arm_tokens(arms[k][t], kind) for t in common)
            n = match_n(vrows, target, kind)
            vote_ok = [vote_acc_exp(r, n) for r in vrows]
            pass_ok = [pass_acc_exp(r, n) for r in vrows]
            vote_ok1 = [int(vote_correct(r, n)) for r in vrows]
            pass_ok1 = [int(pass_correct(r, n)) for r in vrows]
            S["budget"][k][kind] = {
                "target_mean_tokens": round(target), "n_B": n,
                "vote_mean_tokens": round(statistics.mean(vote_tokens(r, n, kind) for r in vrows)),
                "vote_acc": acc(vote_ok), "pass_acc": acc(pass_ok),
                "vs_vote": boot_diff(ok[k], vote_ok), "vs_pass": boot_diff(ok[k], pass_ok),
                "first_n": {"vote_acc": acc(vote_ok1), "pass_acc": acc(pass_ok1),
                            "vs_vote": boot_diff(ok[k], vote_ok1), "vs_pass": boot_diff(ok[k], pass_ok1)},
            }
        S["ladder"][k] = {kind: {"level1_beats_solo": S["vs_solo"][k]["beats"],
                                 "level2_beats_vote": S["budget"][k][kind]["vs_vote"]["beats"],
                                 "level3_beats_passn": S["budget"][k][kind]["vs_pass"]["beats"]} for kind in ("raw", "computed")}
    if "fwd" in ok and "ctx-fwd" in ok:
        S["ctx_vs_fwd"] = boot_diff(ok["ctx-fwd"], ok["fwd"])
    if "fwd" in ok and "fwd-hub" in ok:
        S["hub_vs_fwd"] = boot_diff(ok["fwd-hub"], ok["fwd"])
    if "fwd" in ok and "fwd8" in ok:
        S["fwd8_vs_fwd"] = boot_diff(ok["fwd8"], ok["fwd"])
    if "solo" in ok and vrows:
        S["solo_vs_vote_sample1"] = boot_diff(ok["solo"], [vote_acc_exp(r, 1) for r in vrows])
        S["solo_vs_vote_lane0"] = boot_diff(ok["solo"], [int(vote_correct(r, 1)) for r in vrows])

    # ---- extraction recall (set A): did the forwarded facts contain each requirement?
    S["extraction"] = {}
    for k in ("fwd", "ctx-fwd", "fwd8"):
        if k not in arms:
            continue
        rows = [arms[k][t] for t in common]
        rec = [r["result"]["extraction_recall"] for r in rows]
        dec = [r["result"].get("extraction_recall_decisive", r["result"]["extraction_recall"]) for r in rows]
        full = [all(x) for x in dec]                       # every decisive fact (or, at levels 0-2, every requirement) recalled
        S["extraction"][k] = {
            "mean_recall": round(statistics.mean(sum(x) / len(x) for x in rec), 4),
            "mean_recall_decisive": round(statistics.mean(sum(x) / len(x) for x in dec), 4),
            "all_four_recalled": round(sum(full) / len(full), 4),
            "acc_when_all_recalled": acc([int(r["result"]["correct"]) for r, f in zip(rows, full) if f]),
            "acc_when_missing_one_or_more": acc([int(r["result"]["correct"]) for r, f in zip(rows, full) if not f]),
            "n_all_recalled": sum(full), "n_tasks": len(rows)}

    # ---- housekeeping
    S["unparsed_answers"] = {k: sum(arms[k][t]["result"]["unparsed"] for t in common) for k in need}
    S["length_finishes"] = {k: sum(f == "length" for t in common for f in arms[k][t]["result"]["finishes"]) for k in need}
    S["contended_tasks"] = {k: sum(arms[k][t]["tokens"]["contended"] for t in common) for k in need}
    if "solo-greedy" in arms:
        gr = list(arms["solo-greedy"].values())
        S["greedy_pilot"] = {"n": len(gr), "correct": sum(r["result"]["correct"] for r in gr),
                             "length_finishes": sum(f == "length" for r in gr for f in r["result"]["finishes"]),
                             "unparsed": sum(r["result"]["unparsed"] for r in gr)}

    # ---- the same numbers in display units (percent, percentage points) so a writeup can cite them verbatim
    def P(d: dict) -> dict:
        return {"diff": round(100 * d["diff"], 1), "lo": round(100 * d["ci_lo"], 1), "hi": round(100 * d["ci_hi"], 1)}

    pts: dict = {"n_tasks": S["tasks_scored"], "accuracy": {k: round(100 * v, 1) for k, v in S["accuracy"].items()},
                 "vs_solo": {k: P(d) for k, d in S["vs_solo"].items()}, "budget": {}}
    for k, b in S["budget"].items():
        pts["budget"][k] = {kind: {"n_B": x["n_B"], "vote_acc": round(100 * x["vote_acc"], 1), "pass_acc": round(100 * x["pass_acc"], 1),
                                    "vs_vote": P(x["vs_vote"]), "vs_pass": P(x["vs_pass"]), "first_n_vs_vote": P(x["first_n"]["vs_vote"])}
                            for kind, x in b.items()}
    for key in ("ctx_vs_fwd", "hub_vs_fwd", "fwd8_vs_fwd", "solo_vs_vote_sample1", "solo_vs_vote_lane0"):
        if key in S:
            pts[key] = P(S[key])
    if "solo" in S["wall"] and "fwd" in S["wall"]:
        pts["wall_ratio_fwd_over_solo"] = round(S["wall"]["fwd"]["mean_s"] / S["wall"]["solo"]["mean_s"], 2)
    pts["extraction"] = {k: {"mean": round(100 * e["mean_recall"], 1), "decisive": round(100 * e["mean_recall_decisive"], 1),
                             "all_decisive": round(100 * e["all_four_recalled"], 1), "n_all": e["n_all_recalled"],
                             "acc_all": round(100 * e["acc_when_all_recalled"], 1),
                             "acc_not_all": round(100 * e["acc_when_missing_one_or_more"], 1)} for k, e in S["extraction"].items()}
    if "vote_curve" in S:
        pts["vote_curve"] = {str(n): round(100 * v, 1) for n, v in S["vote_curve"].items()}
        pts["pass_curve"] = {str(n): round(100 * v, 1) for n, v in S["pass_curve"].items()}
        pts["per_lane_mean"] = round(100 * statistics.mean(S["per_lane_accuracy"]), 1)
    S["pts"] = pts
    with open(a.out, "w") as f:
        json.dump(S, f, indent=1)
    print_report(S)
    print(f"\nwrote {a.out}")
    return 0


def pct(x: float) -> str:
    return f"{100 * x:.1f}"


def ci(d: dict) -> str:
    return f"{100 * d['diff']:+.1f} pts [{100 * d['ci_lo']:+.1f}, {100 * d['ci_hi']:+.1f}]" + (" BEATS" if d["beats"] else " LOSES" if d["loses"] else "")


def print_report(S: dict) -> None:
    print(f"tasks scored: {S['tasks_scored']}   arms: {S['arms_present']}")
    print("\naccuracy (%):  " + "  ".join(f"{k} {pct(v)}" for k, v in S["accuracy"].items()))
    if "vote_curve" in S:
        print("vote@n  (%):   " + "  ".join(f"{n}:{pct(v)}" for n, v in S["vote_curve"].items()))
        print("pass@n  (%):   " + "  ".join(f"{n}:{pct(v)}" for n, v in S["pass_curve"].items()))
        print("  (random n-subsets of the 16 samples; first-n lanes: vote " + "  ".join(f"{n}:{pct(v)}" for n, v in S["vote_curve_first_n"].items()) + ")")
    print("\nmean tokens per task (raw / computed, generated):")
    for k, v in S["mean_tokens"].items():
        print(f"  {k:8s} {v['raw']:7d} / {v['computed']:7d}   gen {v['gen']:5d}")
    print("\nwall-clock per task, one task at a time:")
    for k, v in S["wall"].items():
        print(f"  {k:8s} mean {v['mean_s']:6.1f} s  median {v['median_s']:6.1f} s   uncontended {v['uncontended_tasks']}/{S['tasks_scored']}"
              f"   {v['tasks_per_hour_sequential']} tasks/h")
    print("\nvs solo:")
    for k, d in S["vs_solo"].items():
        print(f"  {k:8s} {ci(d)}")
    print("\nequal budget:")
    for k, b in S["budget"].items():
        for kind in ("raw", "computed"):
            x = b[kind]
            print(f"  {k:8s} {kind:8s} n_B={x['n_B']:2d} vote {pct(x['vote_acc'])}% pass {pct(x['pass_acc'])}%   "
                  f"vs vote {ci(x['vs_vote'])}   vs pass@n {ci(x['vs_pass'])}")
    for key, label in (("ctx_vs_fwd", "ctx-fwd vs fwd"), ("hub_vs_fwd", "fwd-hub vs fwd"), ("fwd8_vs_fwd", "fwd8 vs fwd"),
                       ("solo_vs_vote_sample1", "solo vs the average vote lane (lane-layout noise)"), ("solo_vs_vote_lane0", "solo vs vote lane 0")):
        if key in S:
            print(f"  {label}: {ci(S[key])}")
    if S.get("extraction"):
        print("\nextraction recall:")
        for k, e in S["extraction"].items():
            print(f"  {k:8s} mean {pct(e['mean_recall'])}% (decisive {pct(e['mean_recall_decisive'])}%)   all decisive {pct(e['all_four_recalled'])}% ({e['n_all_recalled']}/{e['n_tasks']})   "
                  f"acc when all four {pct(e['acc_when_all_recalled'])}%  otherwise {pct(e['acc_when_missing_one_or_more'])}%")
    print("\nunparsed answers:", S["unparsed_answers"], "  length finishes:", S["length_finishes"], "  contended tasks:", S["contended_tasks"])
    if "greedy_pilot" in S:
        print("greedy pilot:", S["greedy_pilot"])


if __name__ == "__main__":
    sys.exit(main())
