"""Find internal contradictions and drafting flaws in public terms of service and licenses.

  python3 terms/pipeline.py extract   # claims per document chunk (Haiku, low effort by default)
  python3 terms/pipeline.py canon     # one call per document family: group claims about the same thing under one key
  python3 terms/pipeline.py check     # Z3 over each key + deterministic reference/definition checks -> results

Three stages, as in the nda pipeline: a small model turns prose into typed claims with verbatim quotes (a quote not in
the text drops the claim); a second call assigns shared keys so claims from different sections or different documents
of one family meet; Z3 reports each key whose claims cannot all hold at once, with the minimal conflicting set.
Only claims with the same scope are compared: a general rule and a narrower exception ("must not share" / "may share
with employees") is ordinary drafting, and comparing across scopes was what made PolicyLint's flags 79/86 false.
"""
from __future__ import annotations

import collections
import concurrent.futures as cf
import json
import re
import sys
from pathlib import Path

import z3

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from extract import _first_json_object, claude_call  # noqa: E402
from schema import _norm, quote_in  # noqa: E402

OUT = HERE / "out"
SYSTEM = "You turn legal text into structured claims. You do not judge or summarise. Output only JSON."
MODEL = "haiku"

EXTRACT_PROMPT = """Extract every checkable claim from this part of "{title}". Two kinds:

1. quantity: a number the text commits to (a time limit, notice period, age, count, fee, percentage, threshold).
   {{"kind": "quantity", "subject": "who or what it is about", "measure": "what is measured",
    "op": "<=", ">=", "=", "<" or ">", "value": number, "unit": "days" | "months" | "years" | "users" | "USD" |
    "percent" | "count" | other, "scope": "the condition under which it applies, or empty", "quote": "..."}}
   Write ranges as two claims. "at least 30 days' notice" is op ">=" value 30 unit "days".
2. rule: an obligation, prohibition or permission.
   {{"kind": "rule", "actor": "who", "modality": "must" | "must_not" | "may", "action": "verb", "object": "what",
    "scope": "the condition under which it applies, or empty", "exception": "unless/except clause, or empty",
    "quote": "..."}}

The quote is copied verbatim from the text (at most 250 characters) and is the sentence that states the claim.
Return {{"claims": [...]}}. Skip headings, examples and marketing text.

TEXT:
<<<
{chunk}
>>>"""

CANON_PROMPT = """These claims come from the documents of one family ({docs}). Give claims that are about the same thing
the same key, so that they can be compared:
- quantity claims: same subject and same measure (e.g. "licensee.monthly_active_users", "notice.terms_change").
- rule claims: same actor doing the same action to the same object (e.g. "user.share.account_credentials").
  Keep objects specific: "share data with employees" and "share data with third parties" get different keys.
Also give each claim a scope key: claims whose scope is the same condition get the same scope key; "" for none.
Use lowercase dotted keys. Every claim id must appear. Return {{"keys": {{"<id>": ["<key>", "<scope key>"], ...}}}}.

CLAIMS (id | kind | fields | scope):
{lines}"""

ADJ_UNITS = {"days": 1, "day": 1, "business days": 1, "weeks": 7, "week": 7, "months": 30, "month": 30,
             "years": 365, "year": 365}


def chunks(text: str, size: int = 12000) -> list[str]:
    paras, out, cur = text.split("\n\n"), [], ""
    for p in paras:
        if len(cur) + len(p) > size and cur:
            out.append(cur); cur = ""
        cur += p + "\n\n"
    return out + ([cur] if cur.strip() else [])


def sources() -> dict:
    return json.loads((HERE / "sources.json").read_text())


def extract_doc(key: str) -> dict:
    text = (HERE / "docs" / f"{key}.md").read_text()
    norm = _norm(text)
    claims, meta, dropped = [], [], 0
    for ci, ch in enumerate(chunks(text)):
        try:
            out, m = claude_call(EXTRACT_PROMPT.format(title=key, chunk=ch), MODEL, SYSTEM)
            got = _first_json_object(out).get("claims", [])
        except Exception as e:  # noqa: BLE001 - one bad chunk should not lose the document
            meta.append({"chunk": ci, "error": str(e)[:300]}); continue
        meta.append({"chunk": ci, **m})
        for c in got:
            if not isinstance(c, dict) or c.get("kind") not in ("quantity", "rule"):
                dropped += 1; continue
            if not quote_in(c.get("quote", ""), norm):
                dropped += 1; continue
            if c["kind"] == "quantity" and not isinstance(c.get("value"), (int, float)):
                dropped += 1; continue
            c["doc"] = key
            claims.append(c)
    for i, c in enumerate(claims):
        c["id"] = f"{key}#{i}"
    return {"doc": key, "claims": claims, "dropped": dropped, "calls": meta}


def cmd_extract():
    OUT.mkdir(exist_ok=True)
    src = sources()
    todo = [k for k in src if not (OUT / f"claims_{k}.json").exists()]
    with cf.ThreadPoolExecutor(4) as ex:
        for r in ex.map(extract_doc, todo):
            (OUT / f"claims_{r['doc']}.json").write_text(json.dumps(r, indent=1))
            print(f"{r['doc']:20} claims={len(r['claims'])} dropped={r['dropped']} "
                  f"cost=${sum(c.get('cost_usd') or 0 for c in r['calls']):.3f}", flush=True)


def claim_line(c: dict) -> str:
    if c["kind"] == "quantity":
        f = f"{c.get('subject')} / {c.get('measure')} {c.get('op')} {c.get('value')} {c.get('unit')}"
    else:
        f = f"{c.get('actor')} {c.get('modality')} {c.get('action')} {c.get('object')}" + \
            (f" (except {c['exception']})" if c.get("exception") else "")
    return f"{c['id']} | {c['kind']} | {f} | {c.get('scope') or ''}"


def cmd_canon():
    fam = collections.defaultdict(list)
    for k, v in sources().items():
        fam[v["family"]].append(k)
    for f, docs in fam.items():
        path = OUT / f"canon_{f}.json"
        if path.exists():
            continue
        claims = [c for d in docs for c in json.loads((OUT / f"claims_{d}.json").read_text())["claims"]]
        keys, metas = {}, []
        for i in range(0, len(claims), 150):      # keep each call's output short enough for a small model
            batch = claims[i:i + 150]
            # A family is canonicalised in one call when it fits, so keys agree across documents.
            prompt = CANON_PROMPT.format(docs=", ".join(docs), lines="\n".join(claim_line(c) for c in batch))
            out, m = claude_call(prompt, MODEL, SYSTEM)
            metas.append(m)
            keys.update(_first_json_object(out).get("keys", {}))
        path.write_text(json.dumps({"family": f, "docs": docs, "keys": keys, "calls": metas}, indent=1))
        print(f"{f:14} claims={len(claims)} keyed={sum(1 for c in claims if c['id'] in keys)}", flush=True)


# ---------------------------------------------------------------- Z3 check

def to_base(value: float, unit: str) -> tuple[float, str]:
    u = (unit or "").lower().strip()
    if u in ADJ_UNITS:
        return value * ADJ_UNITS[u], "days"
    return value, u


def z3_conflicts(group: list[dict]) -> list[list[dict]]:
    """Minimal sets of claims in one (key, scope) group that cannot all hold. Peels one core at a time."""
    found, live = [], list(group)
    while len(live) > 1:
        s = z3.Solver()
        s.set("core.minimize", True)
        x = z3.Real("x")                 # the one quantity this key measures, in base units
        P, O = z3.Bool("permitted"), z3.Bool("obligated")
        s.add(z3.Implies(O, P))          # what is obligated is permitted
        units = {to_base(c["value"], c.get("unit"))[1] for c in live if c["kind"] == "quantity"}
        if len(units) > 1:
            return found                 # mixed dimensions under one key: a keying error, not a contradiction
        for c in live:
            if c["kind"] == "quantity":
                v = z3.RealVal(str(to_base(c["value"], c.get("unit"))[0]))
                op = {"<=": x <= v, ">=": x >= v, "=": x == v, "<": x < v, ">": x > v}.get(c.get("op"), x == v)
                s.assert_and_track(op, c["id"])
            else:
                m = c.get("modality")
                f = O if m == "must" else z3.Not(P) if m == "must_not" else P
                s.assert_and_track(f, c["id"])
        if s.check() == z3.sat:
            break
        core = {str(b) for b in s.unsat_core()}
        found.append([c for c in live if c["id"] in core])
        # drop the core's last member and look for further, disjoint conflicts
        live = [c for c in live if c["id"] != sorted(core)[-1]]
    return found


SECTION_REF = re.compile(r"\b(?:Section|Sections|Clause|Paragraph)\s+(\d+(?:\.\d+)*(?:\([a-z0-9]+\))*)", re.I)
HEADING_NUM = re.compile(r"^\s*(?:#+\s*|\*\*)?(?:Section\s+)?(\d+(?:\.\d+)*)[.)]?\s+\S", re.I | re.M)
DEFINED = re.compile(r"[\"\u201c](?:\*\*)?([A-Z][A-Za-z\- ]{2,40}?)(?:\*\*)?[\"\u201d]\s*(?:\)|means|shall mean|refers|has the meaning|or\b|,)")


def structure_checks(key: str, text: str) -> list[dict]:
    """References to sections that do not exist, and defined terms never used again. No model involved."""
    issues = []
    headings = set(HEADING_NUM.findall(text))
    inline = set(re.findall(r"(?:^|\n)\s*(?:\*\*)?(\d+(?:\.\d+)+)(?:\*\*)?\s", text))
    present = headings | inline
    if present:
        for m in SECTION_REF.finditer(text):
            ref = m.group(1).split("(")[0]
            if ref not in present and not any(p.startswith(ref + ".") for p in present):
                issues.append({"type": "dangling_section_ref", "doc": key, "ref": m.group(0),
                               "context": text[max(0, m.start() - 120): m.end() + 80].replace("\n", " ")})
    for term in sorted(set(DEFINED.findall(text))):
        uses = len(re.findall(r"\b" + re.escape(term) + r"\b", text))
        if uses <= 1:
            issues.append({"type": "defined_term_unused", "doc": key, "ref": term})
    return issues


def cmd_check():
    src = sources()
    fam = collections.defaultdict(list)
    for k, v in src.items():
        fam[v["family"]].append(k)
    report = {"conflicts": [], "structure": [], "stats": {}}
    for f, docs in fam.items():
        claims = [c for d in docs for c in json.loads((OUT / f"claims_{d}.json").read_text())["claims"]]
        keys = json.loads((OUT / f"canon_{f}.json").read_text())["keys"]
        groups = collections.defaultdict(list)
        for c in claims:
            k = keys.get(c["id"])
            if isinstance(k, list) and k:
                groups[(k[0], k[1] if len(k) > 1 else "")].append(c)
        n = 0
        for (k, scope), g in groups.items():
            for core in z3_conflicts(g):
                n += 1
                report["conflicts"].append({"family": f, "key": k, "scope": scope, "cross_doc": len({c["doc"] for c in core}) > 1,
                                            "claims": [{x: c.get(x) for x in ("id", "doc", "kind", "modality", "op", "value", "unit",
                                                                                "actor", "action", "object", "scope", "exception", "quote")}
                                                       for c in core]})
        report["stats"][f] = {"claims": len(claims), "keyed": sum(1 for c in claims if c["id"] in keys),
                              "groups": len(groups), "groups_2plus": sum(1 for g in groups.values() if len(g) > 1),
                              "conflicts": n}
        for d in docs:
            report["structure"] += structure_checks(d, (HERE / "docs" / f"{d}.md").read_text())
    (OUT / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report["stats"], indent=1))
    print(f"{len(report['conflicts'])} conflicts, {len(report['structure'])} structure issues")


if __name__ == "__main__":
    {"extract": cmd_extract, "canon": cmd_canon, "check": cmd_check}[sys.argv[1]]()
