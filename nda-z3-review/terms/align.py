"""Stage 2, replacing `pipeline.py canon`: deterministic alignment, Z3 on each candidate pair, a small-model judge last.

The model-assigned keys of `canon` failed: Haiku at low effort gave 646 distinct keys to 657 claims and returned no
keys for SSPL, so no two claims ever met. Here claims meet by TF-IDF similarity of their descriptors instead:
  quantity: "<subject> <measure>"           rule: "<actor> <action> <object>"
A candidate pair goes to Z3 as if both claims spoke of one variable (one quantity, or one permission/obligation).
Only pairs Z3 finds unsatisfiable go to the judge, which sees both quotes in context and decides whether the
claims really are about the same thing under the same conditions.

  python3 terms/align.py [--tau 0.45]  ->  out/pairs.json
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures as cf
import json
import sys
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))
from pipeline import MODEL, OUT, SYSTEM, sources, to_base, z3_conflicts  # noqa: E402
from extract import _first_json_object, claude_call  # noqa: E402
from schema import _norm  # noqa: E402

CONFLICTING = {frozenset({"must_not", "may"}), frozenset({"must_not", "must"})}

JUDGE = """Two statements were extracted from the terms of "{family}". A solver found that, read literally as being about
the same thing under the same conditions, they cannot both hold. Decide whether that is a real inconsistency.

A: {a_claim}
   in {a_doc}: "...{a_ctx}..."
B: {b_claim}
   in {b_doc}: "...{b_ctx}..."

Answer with one of:
- "contradiction": they are about the same thing under overlapping conditions and cannot both be followed.
- "tension": not strictly contradictory, but a reader could reasonably be unsure which one governs.
- "exception_or_scope": one is a stated exception to, or applies in different conditions from, the other.
- "different_thing": they are about different subjects, actions, objects or quantities.
- "extraction_error": one of the claims misstates what its quote says.
Return {{"verdict": "...", "reason": "one sentence"}}."""


def descriptor(c: dict) -> str:
    if c["kind"] == "quantity":
        return f"{c.get('subject', '')} {c.get('measure', '')}"
    return f"{c.get('actor', '')} {c.get('action', '')} {c.get('object', '')}"


def describe(c: dict) -> str:
    if c["kind"] == "quantity":
        s = f"{c.get('subject')}: {c.get('measure')} {c.get('op')} {c.get('value')} {c.get('unit')}"
    else:
        s = f"{c.get('actor')} {c.get('modality')} {c.get('action')} {c.get('object')}"
        if c.get("exception"):
            s += f" (except {c['exception']})"
    return s + (f" [when: {c['scope']}]" if c.get("scope") else "")


def context(doc_text: str, quote: str, width: int = 450) -> str:
    """The quote with surrounding text, located by its first 60 normalised characters."""
    flat = " ".join(doc_text.split())
    head = " ".join(quote.split())[:60]
    i = flat.lower().find(head.lower())
    if i < 0:
        return quote
    return flat[max(0, i - width): i + len(quote) + width]


def candidates(claims: list[dict], tau: float) -> list[tuple[dict, dict, float]]:
    if len(claims) < 2:
        return []
    vec = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, stop_words="english").fit([descriptor(c) for c in claims])
    sim = cosine_similarity(vec.transform([descriptor(c) for c in claims]))
    out = []
    for i in range(len(claims)):
        for j in range(i + 1, len(claims)):
            a, b = claims[i], claims[j]
            if sim[i, j] < tau or a["kind"] != b["kind"]:
                continue
            if a["kind"] == "rule" and frozenset({a.get("modality"), b.get("modality")}) not in CONFLICTING:
                continue
            if a["kind"] == "quantity" and to_base(a["value"], a.get("unit"))[1] != to_base(b["value"], b.get("unit"))[1]:
                continue
            out.append((a, b, float(sim[i, j])))
    return out


def judge(family: str, a: dict, b: dict, texts: dict) -> dict:
    prompt = JUDGE.format(family=family, a_claim=describe(a), b_claim=describe(b), a_doc=a["doc"], b_doc=b["doc"],
                          a_ctx=context(texts[a["doc"]], a["quote"]), b_ctx=context(texts[b["doc"]], b["quote"]))
    try:
        out, meta = claude_call(prompt, MODEL, SYSTEM)
        return {**_first_json_object(out), "cost_usd": meta.get("cost_usd")}
    except Exception as e:  # noqa: BLE001
        return {"verdict": None, "reason": f"judge failed: {e}"[:300]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tau", type=float, default=0.45)
    a = ap.parse_args()
    fam = collections.defaultdict(list)
    for k, v in sources().items():
        fam[v["family"]].append(k)
    texts = {k: (HERE / "docs" / f"{k}.md").read_text() for k in sources()}
    pairs, stats = [], {}
    for f, docs in fam.items():
        claims = [c for d in docs for c in json.loads((OUT / f"claims_{d}.json").read_text())["claims"]]
        cand = candidates(claims, a.tau)
        flagged = [(x, y, s) for x, y, s in cand if z3_conflicts([x, y])]   # Z3: unsat as one variable
        stats[f] = {"claims": len(claims), "candidates": len(cand), "z3_conflicts": len(flagged)}
        for x, y, s in flagged:
            pairs.append({"family": f, "sim": round(s, 3), "cross_doc": x["doc"] != y["doc"], "a": x, "b": y})
    with cf.ThreadPoolExecutor(5) as ex:
        verdicts = list(ex.map(lambda p: judge(p["family"], p["a"], p["b"], texts), pairs))
    for p, v in zip(pairs, verdicts):
        p["judge"] = v
    tally = collections.Counter(p["judge"].get("verdict") for p in pairs)
    (OUT / "pairs.json").write_text(json.dumps({"tau": a.tau, "stats": stats, "tally": dict(tally), "pairs": pairs}, indent=1))
    print(json.dumps(stats, indent=1)); print(dict(tally))
    print("judge cost $%.3f" % sum(p["judge"].get("cost_usd") or 0 for p in pairs))


if __name__ == "__main__":
    main()
