"""Score a run.py output against ContractNLI gold.  python3 score.py results/test_haiku.jsonl [--json results/x.json]

Atoms: 3-class accuracy and macro-F1 against the expert labels, before quote verification (raw) and after (an
unverified answer counts as wrong). Baseline: each hypothesis's majority label in the train split.
Verdicts (rules R1-R7, which read atoms only): the playbook run on extracted facts against the playbook run on gold
facts. A missed breach is gold FAIL, extracted PASS: the error that lets a bad contract through unflagged.
"""
from __future__ import annotations

import argparse
import collections
import json
import re
from pathlib import Path

from playbook import RULES
from schema import ATOMS, NLI_TO_TRI, TRI, UNKNOWN

HERE = Path(__file__).resolve().parent
ATOM_RULES = [r.id for r in RULES if r.atom_only]


def majority_labels() -> dict:
    docs = json.load(open(HERE / "data" / "contract-nli" / "train.json"))["documents"]
    out = {}
    for k, (nid, _) in ATOMS.items():
        c = collections.Counter(NLI_TO_TRI[d["annotation_sets"][0]["annotations"][nid]["choice"]] for d in docs)
        out[k] = c.most_common(1)[0][0]
    return out


def macro_f1(pairs: list[tuple[str, str]]) -> float:
    f1s = []
    for c in TRI:
        tp = sum(1 for g, p in pairs if g == c and p == c)
        fp = sum(1 for g, p in pairs if g != c and p == c)
        fn = sum(1 for g, p in pairs if g == c and p != c)
        f1s.append(0.0 if tp == 0 else 2 * tp / (2 * tp + fp + fn))
    return sum(f1s) / len(f1s)


def pct(a, b):
    return round(100 * a / b, 1) if b else None


def score(rows: list[dict]) -> dict:
    rows = [r for r in rows if not r["error"]]
    maj = majority_labels()
    post, raw, base = [], [], []
    per_atom = collections.defaultdict(lambda: [0, 0])
    unknown = 0
    for r in rows:
        for k in ATOMS:
            g = r["gold_facts"][k]
            p = r["facts"][k]
            rv = (r["raw"] or {}).get(k, {}).get("value") if isinstance((r["raw"] or {}).get(k), dict) else None
            post.append((g, p)); raw.append((g, rv)); base.append((g, maj[k]))
            per_atom[k][0] += g == p; per_atom[k][1] += 1
            unknown += p == UNKNOWN
    acc = lambda pairs: pct(sum(g == p for g, p in pairs), len(pairs))

    v = collections.Counter()
    per_rule = collections.defaultdict(collections.Counter)
    for r in rows:
        gold = {x["rule"]: x["verdict"] for x in r["gold_verdicts"]["verdicts"]}
        pred = {x["rule"]: x["verdict"] for x in r["verdicts"]["verdicts"]}
        for rid in ATOM_RULES:
            if gold[rid] == "REVIEW":       # gold itself undecided (a gold quote failed to verify): skip
                continue
            key = f"gold_{gold[rid]}_pred_{pred[rid]}"
            v[key] += 1; per_rule[rid][key] += 1
    n_fail = sum(c for k, c in v.items() if k.startswith("gold_FAIL"))
    n_pass = sum(c for k, c in v.items() if k.startswith("gold_PASS"))
    n_dec = n_fail + n_pass

    typed = collections.defaultdict(collections.Counter)
    for r in rows:
        for k in ("term_months", "survival_months", "return_days", "survival_perpetual", "governing_law"):
            f = r["facts"][k]
            typed[k]["unknown" if f == UNKNOWN else "null" if f in (None, False) else "value"] += 1
            if k in ("survival_months", "return_days", "term_months") and f not in (UNKNOWN, None):
                q = r["raw"][k]["quote"].lower()
                if re.search(r"\d|one|two|three|four|five|six|seven|eight|nine|ten|thirty|sixty|ninety", q):
                    typed[k]["value_with_number_in_quote"] += 1
    contradictions = [r["id"] for r in rows if r["verdicts"]["contradiction"]]
    cost = sum((r["meta"] or {}).get("cost_usd") or 0 for r in rows)
    secs = [r["meta"]["seconds"] for r in rows if r.get("meta") and "seconds" in r["meta"]]
    return {
        "docs": len(rows),
        "atoms": {"accuracy_post": acc(post), "accuracy_raw": acc(raw), "accuracy_majority": acc(base),
                  "macro_f1_post": round(100 * macro_f1(post), 1), "macro_f1_majority": round(100 * macro_f1(base), 1),
                  "unknown_pct": pct(unknown, len(post)),
                  "per_atom": {k: pct(a, b) for k, (a, b) in sorted(per_atom.items(), key=lambda x: x[1][0] / x[1][1])}},
        "verdicts": {"decided": n_dec, "gold_fail": n_fail,
                     "agree_pct": pct(v["gold_FAIL_pred_FAIL"] + v["gold_PASS_pred_PASS"], n_dec),
                     "breach_caught_pct": pct(v["gold_FAIL_pred_FAIL"] + v["gold_FAIL_pred_REVIEW"], n_fail),
                     "breach_missed_pct": pct(v["gold_FAIL_pred_PASS"], n_fail),
                     "false_fail_pct": pct(v["gold_PASS_pred_FAIL"], n_pass),
                     "review_pct": pct(v["gold_PASS_pred_REVIEW"] + v["gold_FAIL_pred_REVIEW"], n_dec),
                     "counts": dict(v), "per_rule": {k: dict(c) for k, c in per_rule.items()}},
        "typed": {k: dict(c) for k, c in typed.items()},
        "contradiction_docs": contradictions,
        "cost_usd": round(cost, 3), "mean_seconds": round(sum(secs) / len(secs), 1) if secs else None,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("run")
    ap.add_argument("--json")
    ap.add_argument("--reeval", action="store_true")
    a = ap.parse_args()
    rows = [json.loads(l) for l in open(a.run)]
    if a.reeval:   # recompute verdicts from the stored facts with the current playbook (no new model calls)
        from playbook import evaluate
        for r in rows:
            r["verdicts"], r["gold_verdicts"] = evaluate(r["facts"]), evaluate(r["gold_facts"])
    s = score(rows)
    print(json.dumps(s, indent=1))
    if a.json:
        Path(a.json).write_text(json.dumps(s, indent=1) + "\n")


if __name__ == "__main__":
    main()
