#!/usr/bin/env python3
"""Build blind A/B packets for the judges, and score their verdicts against the key.

    blind.py build OUTDIR     writes OUTDIR/judge-{1..4}/pair-{n}-{A,B}.md and results/judge-key.json
    blind.py score            reads results/judge-{1..4}.json, prints the preference for the fresh writer
                              and writes results/scores.json

Pairs: each case's original against its fresh-writer draft, plus opus-fable's Oskar-directed rewrite against the
fresh-writer draft. Judges 1 and 3 see the fresh draft as A on odd pairs, judges 2 and 4 the reverse, so order
bias cancels. Both texts are normalised the same way: bylines removed, images and figure markers dropped.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CASES = HERE / "cases"
PAIRS = [("opus-fable", "original.md"), ("tesseract", "original.md"), ("specter3", "original.md"),
         ("opus-fable", "oskar-directed-rewrite.md")]
QUESTIONS = ["findings_not_log", "newcomer_follows", "read_to_end", "overall"]


def normalise(text: str) -> str:
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)\s*|\[figure:[^\]]*\]\s*", "", text)
    text = re.sub(r"^Written by .*\n?", "", text, flags=re.MULTILINE)
    return re.sub(r"\n{3,}", "\n\n", text).strip() + "\n"


def build(out: Path) -> None:
    key = {}
    for j in range(1, 5):
        d = out / f"judge-{j}"
        d.mkdir(parents=True, exist_ok=True)
        for n, (case, other) in enumerate(PAIRS, 1):
            fresh = normalise((CASES / case / "post-draft" / "draft.md").read_text())
            base = normalise((CASES / case / other).read_text())
            fresh_is_a = (n + j) % 2 == 0
            (d / f"pair-{n}-A.md").write_text(fresh if fresh_is_a else base)
            (d / f"pair-{n}-B.md").write_text(base if fresh_is_a else fresh)
            key[f"judge-{j}/pair-{n}"] = {"case": case, "other": other.removesuffix(".md"),
                                          "fresh": "A" if fresh_is_a else "B"}
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / "judge-key.json").write_text(json.dumps(key, indent=1) + "\n")


def score() -> None:
    key = json.loads((HERE / "results" / "judge-key.json").read_text())
    tally: dict[tuple[str, str], list[int]] = {}
    for j in range(1, 5):
        f = HERE / "results" / f"judge-{j}.json"
        if not f.exists():
            continue
        verdicts = json.loads(f.read_text())
        for n in range(1, len(PAIRS) + 1):
            k = key[f"judge-{j}/pair-{n}"]
            v = verdicts[f"pair-{n}"]
            label = f"{k['case']} fresh vs {k['other']}"
            for q in QUESTIONS:
                pick = v[q]["choice"]
                strength = int(v[q].get("strength", 1))
                signed = strength if pick == k["fresh"] else -strength
                tally.setdefault((label, q), []).append(signed)
    summary = {}
    for (label, q), xs in tally.items():
        summary.setdefault(label, {})[q] = {"fresh_wins": sum(x > 0 for x in xs), "judges": len(xs),
                                            "signed_strength": sum(xs)}
    (HERE / "results" / "scores.json").write_text(json.dumps(summary, indent=1) + "\n")
    print("| pair | " + " | ".join(QUESTIONS) + " |")
    print("|---|" + "---:|" * len(QUESTIONS))
    for label in dict.fromkeys(lbl for lbl, _ in tally):
        cells = []
        for q in QUESTIONS:
            xs = tally.get((label, q), [])
            wins = sum(x > 0 for x in xs)
            cells.append(f"{wins}/{len(xs)} ({sum(xs):+d})")
        print(f"| {label} | " + " | ".join(cells) + " |")


if __name__ == "__main__":
    if sys.argv[1:2] == ["build"]:
        build(Path(sys.argv[2]))
    elif sys.argv[1:2] == ["score"]:
        score()
    else:
        print(__doc__)
