"""Baseline and reference: one model reads each whole document (with its family's other documents) and lists
inconsistencies. Quotes are checked against the text; an issue whose quotes are not all found is dropped.

  NDA_CLAUDE_EFFORT=low python3 terms/direct.py haiku      -> out/direct_haiku.json   (the plain-review baseline)
  python3 terms/direct.py sonnet                            -> out/direct_sonnet.json  (a stronger reference)
"""
from __future__ import annotations

import collections
import concurrent.futures as cf
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent))
from pipeline import OUT, SYSTEM, sources  # noqa: E402
from extract import _first_json_object, claude_call  # noqa: E402
from schema import _norm, quote_in  # noqa: E402

PROMPT = """Below are the documents of one set of terms: {names}. Find logical flaws in them:
- contradictions: two provisions that cannot both be followed in some situation,
- numeric inconsistencies: periods, amounts, ages or thresholds that disagree,
- broken references: a section, defined term or document that is referred to but missing or mis-numbered,
- circular or undefined conditions: an obligation that depends on something never defined or that defines itself.
A general rule with a stated exception is not a flaw. Different rules for different situations are not a flaw.
Report only issues you can support with verbatim quotes. If there are none, return an empty list.

Return {{"issues": [{{"type": "contradiction" | "numeric" | "reference" | "undefined",
  "summary": "one sentence", "quotes": [{{"doc": "<document name>", "quote": "verbatim, at most 250 characters"}}],
  "severity": "material" | "minor"}}]}}

{docs}"""


def run_family(fam: str, docs: list[str], model: str) -> dict:
    texts = {d: (HERE / "docs" / f"{d}.md").read_text() for d in docs}
    body = "\n\n".join(f"=== DOCUMENT {d} ===\n{t}" for d, t in texts.items())
    try:
        out, meta = claude_call(PROMPT.format(names=", ".join(docs), docs=body), model, SYSTEM, timeout=1200)
        issues = _first_json_object(out).get("issues", [])
    except Exception as e:  # noqa: BLE001
        return {"family": fam, "error": str(e)[:300], "issues": []}
    norm = {d: _norm(t) for d, t in texts.items()}
    kept, dropped = [], 0
    for it in issues:
        qs = it.get("quotes") or []
        if qs and all(q.get("doc") in norm and quote_in(q.get("quote", ""), norm[q["doc"]]) for q in qs):
            kept.append({**it, "family": fam})
        else:
            dropped += 1
    return {"family": fam, "issues": kept, "dropped_unverified": dropped, "cost_usd": meta.get("cost_usd"),
            "seconds": meta.get("seconds")}


def main():
    model = sys.argv[1]
    fam = collections.defaultdict(list)
    for k, v in sources().items():
        fam[v["family"]].append(k)
    with cf.ThreadPoolExecutor(4) as ex:
        res = list(ex.map(lambda f: run_family(f, fam[f], model), fam))
    (OUT / f"direct_{model}.json").write_text(json.dumps(res, indent=1))
    for r in res:
        print(f"{r['family']:12} issues={len(r['issues'])} dropped={r.get('dropped_unverified')} "
              f"cost=${r.get('cost_usd') or 0:.3f} {r.get('error', '')}")


if __name__ == "__main__":
    main()
