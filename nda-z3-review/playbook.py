"""An example NDA playbook as Z3 constraints, and the three-valued check that applies it.

For each rule r and the extracted facts F (unknown fields left free):
  F and not r unsatisfiable  -> PASS   (r holds whatever the unknown fields are)
  F and r unsatisfiable      -> FAIL   (the unsat core names the clauses that force the breach)
  both satisfiable           -> REVIEW (the verdict depends on a field the extractor could not verify)
If F is unsatisfiable on its own, the extracted facts contradict each other (or the domain rules) and the
core names the conflicting fields; every rule is then REVIEW.

The playbook is illustrative: a company that mostly receives information under mutual NDAs. It is not legal advice.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import z3

from schema import ATOMS, TYPED, UNKNOWN

z3.set_param("smt.core.minimize", True)

Tri, (YES, NO, SILENT) = z3.EnumSort("Tri", ["yes", "no", "silent"])
TRI_VAL = {"yes": YES, "no": NO, "silent": SILENT}

ALLOWED_LAW = ("New York", "Delaware", "California", "England and Wales")


class V:
    """The solver's variables: one per field, plus a has_* flag for each optional typed value."""
    atom = {k: z3.Const(k, Tri) for k in ATOMS}
    term = z3.Real("term_months"); has_term = z3.Bool("has_term_months")
    surv = z3.Real("survival_months"); has_surv = z3.Bool("has_survival_months")
    perpetual = z3.Bool("survival_perpetual")
    ret = z3.Real("return_days"); has_ret = z3.Bool("has_return_days")
    law = z3.String("governing_law"); has_law = z3.Bool("has_governing_law")


A = V.atom

# Facts about NDAs in general, true of any contract: a stated survival period means obligations survive, and so on.
# (Two axioms tying the survival period to the "survival" atom were removed after the test run: the prompt counts a
# period measured from disclosure as "silent" on survival, so the axioms contradicted the prompt in 21 of 123 documents.)
DOMAIN = {
    "domain:return-days-implies-return": z3.Implies(V.has_ret, A["return_or_destroy"] == YES),
    "domain:positive-durations": z3.And(z3.Implies(V.has_term, V.term > 0), z3.Implies(V.has_surv, V.surv > 0),
                                        z3.Implies(V.has_ret, V.ret > 0)),
}


@dataclass
class Rule:
    id: str
    text: str
    formula: z3.BoolRef
    fields: tuple[str, ...]           # schema fields the rule reads
    atom_only: bool = field(init=False)

    def __post_init__(self):
        self.atom_only = all(f in ATOMS for f in self.fields)


RULES = [
    Rule("R1", "We keep the right to develop similar information independently.",
         A["independent_development"] == YES, ("independent_development",)),
    Rule("R2", "Information we receive from a third party is not restricted.",
         A["third_party_acquisition"] == YES, ("third_party_acquisition",)),
    Rule("R3", "We may share with employees who need to know.",
         A["share_employees"] == YES, ("share_employees",)),
    Rule("R4", "We may share with advisors, consultants and agents.",
         A["share_third_parties"] == YES, ("share_third_parties",)),
    Rule("R5", "No non-solicitation clause in an NDA.",
         A["non_solicitation"] != YES, ("non_solicitation",)),
    Rule("R6", "If we must return or destroy information, we may keep archival copies.",
         z3.Implies(A["return_or_destroy"] == YES, A["retention_permitted"] == YES),
         ("return_or_destroy", "retention_permitted")),
    Rule("R7", "Orally disclosed information is covered only if it is identified as confidential.",
         z3.Implies(A["oral_included"] == YES, A["express_identification"] == YES),
         ("oral_included", "express_identification")),
    Rule("R8", "Confidentiality lasts at most 60 months, none of it perpetual, and obligations that survive the agreement have a stated end.",
         z3.And(z3.Not(V.perpetual), z3.Implies(V.has_surv, V.surv <= 60),
                z3.Implies(A["survival"] == YES, z3.Or(V.has_surv, V.perpetual))),
         ("survival", "survival_perpetual", "survival_months")),
    Rule("R9", "The agreement runs at most 36 months.",
         z3.Implies(V.has_term, V.term <= 36), ("term_months",)),
    Rule("R10", "At least 10 days to return or destroy information.",
         z3.Implies(V.has_ret, V.ret >= 10), ("return_days",)),
    Rule("R11", "Governing law is " + ", ".join(ALLOWED_LAW[:-1]) + " or " + ALLOWED_LAW[-1] + ".",
         z3.Implies(V.has_law, z3.Or(*[V.law == z3.StringVal(x) for x in ALLOWED_LAW])), ("governing_law",)),
]


def canonical_law(value: str) -> str:
    v = value.lower()
    for name in ALLOWED_LAW:
        if name.lower() in v or (name == "England and Wales" and "england" in v):
            return name
    return value.strip()


def fact_constraints(facts: dict) -> dict[str, z3.BoolRef]:
    """name -> constraint for every known field. UNKNOWN fields get no constraint, so they stay free."""
    out = {}
    for k in ATOMS:
        v = facts.get(k, UNKNOWN)
        if v != UNKNOWN:
            out[f"fact:{k}"] = A[k] == TRI_VAL[v]
    num = {"term_months": (V.term, V.has_term), "survival_months": (V.surv, V.has_surv), "return_days": (V.ret, V.has_ret)}
    for k, (var, has) in num.items():
        v = facts.get(k, UNKNOWN)
        if v == UNKNOWN:
            continue
        out[f"fact:{k}"] = z3.Not(has) if v is None else z3.And(has, var == z3.RealVal(str(float(v))))
    v = facts.get("survival_perpetual", UNKNOWN)
    if v != UNKNOWN:
        out["fact:survival_perpetual"] = V.perpetual if v else z3.Not(V.perpetual)
    v = facts.get("governing_law", UNKNOWN)
    if v != UNKNOWN:
        out["fact:governing_law"] = z3.Not(V.has_law) if v is None else z3.And(V.has_law, V.law == z3.StringVal(canonical_law(v)))
    return out


def _solver(tracked: dict[str, z3.BoolRef]) -> z3.Solver:
    s = z3.Solver()
    for name, c in tracked.items():
        s.assert_and_track(c, z3.Bool(name))
    return s


def check_playbook_consistent() -> bool:
    """The rules and domain facts can all hold at once, so some contract can comply."""
    s = z3.Solver()
    s.add(*DOMAIN.values(), *[r.formula for r in RULES])
    return s.check() == z3.sat


def evaluate(facts: dict, rules: list[Rule] = RULES) -> dict:
    tracked = {**DOMAIN, **fact_constraints(facts)}
    base = _solver(tracked)
    contradiction = None
    if base.check() == z3.unsat:
        # The extracted facts contradict each other. Report the core, then treat its fields as unknown: rules that
        # read them come out REVIEW (or PASS where they hold either way), and the other rules are still decided.
        contradiction = sorted(str(c) for c in base.unsat_core())
        facts = {**facts, **{c[5:]: UNKNOWN for c in contradiction if c.startswith("fact:")}}
        tracked = {**DOMAIN, **fact_constraints(facts)}
    verdicts = []
    for r in rules:
        unknown = [f for f in r.fields if facts.get(f, UNKNOWN) == UNKNOWN]
        s_fail = _solver({**tracked, "rule:negated": z3.Not(r.formula)})
        if s_fail.check() == z3.unsat:
            verdicts.append({"rule": r.id, "verdict": "PASS", "because": [], "depends_on": []})
            continue
        s_pass = _solver({**tracked, "rule": r.formula})
        if s_pass.check() == z3.unsat:
            core = sorted(str(c) for c in s_pass.unsat_core() if str(c) != "rule")
            verdicts.append({"rule": r.id, "verdict": "FAIL", "because": core, "depends_on": []})
        else:
            verdicts.append({"rule": r.id, "verdict": "REVIEW", "because": [], "depends_on": unknown})
    return {"contradiction": contradiction, "verdicts": verdicts}


def report(facts: dict, quotes: dict, result: dict) -> str:
    """Human-readable findings: each FAIL with the clauses that cause it, each REVIEW with what it waits on."""
    lines = []
    if result["contradiction"]:
        lines.append("Extracted facts contradict each other: " + ", ".join(result["contradiction"]))
    text = {r.id: r.text for r in RULES}
    for v in result["verdicts"]:
        if v["verdict"] == "PASS":
            continue
        lines.append(f"{v['verdict']:6} {v['rule']}: {text[v['rule']]}")
        for c in v["because"]:
            if c.startswith("fact:"):
                k = c[5:]
                q = quotes.get(k) or ""
                lines.append(f"         {k} = {facts[k]!r}" + (f'  "{q[:160]}"' if q else "  (contract silent)"))
            else:
                lines.append(f"         {c}")
        if v["depends_on"]:
            lines.append("         unverified: " + ", ".join(v["depends_on"]))
    return "\n".join(lines) or "All rules pass."
