"""Review one NDA against the playbook.  python3 review.py contract.txt [--backend openai|claude] [--model M]

Prints each FAIL with the clauses that cause it, each REVIEW with the field it waits on, and exits 1 if anything
needs a person. Text files only; convert PDFs first (e.g. `pdftotext -layout contract.pdf`).
"""
from __future__ import annotations

import argparse
import json
import sys

from extract import extract
from playbook import evaluate, report
from schema import verify_quotes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("contract")
    ap.add_argument("--backend", default="openai", choices=["openai", "claude"])
    ap.add_argument("--model")
    ap.add_argument("--base-url")
    ap.add_argument("--json", action="store_true", help="print the facts and verdicts as JSON")
    a = ap.parse_args()
    text = open(a.contract, encoding="utf-8", errors="replace").read()
    raw, meta = extract(a.backend, {"text": text}, a.model, a.base_url)
    facts, stats = verify_quotes(raw, text)
    result = evaluate(facts)
    if a.json:
        print(json.dumps({"facts": facts, "stats": stats, "meta": meta, **result}, indent=1))
    else:
        quotes = {k: (raw.get(k) or {}).get("quote", "") for k in facts}
        print(report(facts, quotes, result))
        if stats["unverified"]:
            print("\nQuotes not found in the contract (treated as unknown): " + ", ".join(stats["unverified"]))
    sys.exit(0 if all(v["verdict"] == "PASS" for v in result["verdicts"]) else 1)


if __name__ == "__main__":
    main()
