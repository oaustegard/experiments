"""ContractNLI has no labels for the typed fields, so this checks the extractor against its own quotes: does the number
it reported (months or days) follow from a duration stated in the quote it cited? It catches unit and arithmetic slips
("five (5) years" recorded as 5 months). It cannot tell whether the right clause was quoted.

  python3 typed_check.py results/test_haiku.jsonl [--json results/typed_check.json]
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

WORDS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve".split())}
WORDS.update({"fifteen": 15, "eighteen": 18, "twenty": 20, "twenty-four": 24, "thirty": 30, "thirty-six": 36,
              "forty-five": 45, "sixty": 60, "ninety": 90, "half": 0.5})
UNIT_DAYS = {"day": 1, "business day": 1, "week": 7, "month": 30, "year": 365}
UNIT_MONTHS = {"month": 1, "year": 12}
NUM = r"(\d+(?:\.\d+)?|" + "|".join(sorted(map(re.escape, WORDS), key=len, reverse=True)) + r")"
PAT = re.compile(NUM + r"\s*\]?\s*(?:\(\s*[\w-]+\s*\)\s*)?\]?\s*(?:calendar\s+|business\s+|full\s+)?(day|week|month|year)s?", re.I)


def durations(quote: str):
    for m in PAT.finditer(quote.lower()):
        n = m.group(1)
        yield (float(n) if n[0].isdigit() else WORDS[n]), m.group(2)


def consistent(field: str, value: float, quote: str) -> bool | None:
    found = list(durations(quote))
    if not found:
        return None
    if field == "return_days":
        return any(abs(n * UNIT_DAYS[u] - value) <= max(1, 0.05 * value) or (u == "day" and n == value) for n, u in found)
    return any(u in UNIT_MONTHS and abs(n * UNIT_MONTHS[u] - value) < 0.5 for n, u in found)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("run")
    ap.add_argument("--json")
    a = ap.parse_args()
    out = {}
    bad = []
    for line in open(a.run):
        r = json.loads(line)
        for k in ("term_months", "survival_months", "return_days"):
            v = r["facts"].get(k)
            if v in (None, "unknown") or not isinstance(v, (int, float)):
                continue
            c = consistent(k, float(v), r["raw"][k]["quote"])
            s = out.setdefault(k, {"values": 0, "consistent": 0, "inconsistent": 0, "no_duration_in_quote": 0})
            s["values"] += 1
            s["consistent" if c else "no_duration_in_quote" if c is None else "inconsistent"] += 1
            if not c:
                bad.append({"doc": r["id"], "field": k, "value": v, "quote": r["raw"][k]["quote"][:220]})
    print(json.dumps(out, indent=1))
    for b in bad:
        print(f"doc{b['doc']} {b['field']}={b['value']}: {b['quote']}")
    if a.json:
        Path(a.json).write_text(json.dumps({"summary": out, "flagged": bad}, indent=1) + "\n")


if __name__ == "__main__":
    main()
