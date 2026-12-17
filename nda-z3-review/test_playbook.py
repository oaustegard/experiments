"""Checks for the solver half: no model, no network. Run: python3 -m pytest -q test_playbook.py"""
from playbook import RULES, check_playbook_consistent, evaluate
from schema import ATOMS, UNKNOWN, quote_in, verify_quotes, _norm

COMPLIANT = {
    **{k: "silent" for k in ATOMS},
    "independent_development": "yes", "third_party_acquisition": "yes", "share_employees": "yes",
    "share_third_parties": "yes", "survival": "yes", "return_or_destroy": "yes", "retention_permitted": "yes",
    "term_months": 24, "survival_months": 36, "survival_perpetual": False, "return_days": 30,
    "governing_law": "the State of New York",
}


def verdicts(facts):
    return {v["rule"]: v for v in evaluate(facts)["verdicts"]}


def test_playbook_is_satisfiable():
    assert check_playbook_consistent()


def test_every_rule_can_fail():
    """A rule that cannot fail is dead weight; each must have a contract that breaks it."""
    import z3
    from playbook import DOMAIN
    for r in RULES:
        s = z3.Solver(); s.add(*DOMAIN.values(), z3.Not(r.formula))
        assert s.check() == z3.sat, r.id


def test_compliant_contract_passes_everything():
    assert {v["verdict"] for v in verdicts(COMPLIANT).values()} == {"PASS"}


def test_typed_breach_fails_with_core():
    v = verdicts({**COMPLIANT, "survival_months": 84})["R8"]
    assert v["verdict"] == "FAIL"
    assert "fact:survival_months" in v["because"]


def test_perpetual_fails():
    # 36 months, but trade secrets perpetually: the cap alone is fine, so the core must name the perpetual clause.
    v = verdicts({**COMPLIANT, "survival_perpetual": True})["R8"]
    assert v["verdict"] == "FAIL" and "fact:survival_perpetual" in v["because"]


def test_unknown_field_gives_review():
    v = verdicts({**COMPLIANT, "independent_development": UNKNOWN})["R1"]
    assert v["verdict"] == "REVIEW" and v["depends_on"] == ["independent_development"]


def test_unknown_irrelevant_when_rule_is_vacuous():
    # R6 holds whenever there is no return obligation, whatever the retention clause says.
    v = verdicts({**COMPLIANT, "return_or_destroy": "no", "return_days": None,
                  "retention_permitted": UNKNOWN})["R6"]
    assert v["verdict"] == "PASS"


def test_implication_rule_core_names_both_clauses():
    v = verdicts({**COMPLIANT, "return_or_destroy": "yes", "retention_permitted": "no"})["R6"]
    assert v["verdict"] == "FAIL"
    assert set(v["because"]) == {"fact:return_or_destroy", "fact:retention_permitted"}


def test_contradictory_facts_are_reported_and_contained():
    r = evaluate({**COMPLIANT, "return_or_destroy": "no"})   # a 30-day return deadline, yet "no return duty"
    assert "fact:return_or_destroy" in r["contradiction"] and "fact:return_days" in r["contradiction"]
    v = {x["rule"]: x["verdict"] for x in r["verdicts"]}
    assert v["R10"] == "REVIEW"                    # reads the conflicting return deadline
    assert v["R6"] == "PASS"                       # retention is permitted, so R6 holds whichever way return reads
    assert v["R1"] == "PASS" and v["R8"] == "PASS"            # the rest are still decided


def test_period_from_disclosure_is_capped():
    # ContractNLI reads a period counted from disclosure as silent on "survival"; the cap must still apply.
    assert verdicts({**COMPLIANT, "survival": "silent", "survival_months": 120})["R8"]["verdict"] == "FAIL"


def test_law_outside_list_fails():
    assert verdicts({**COMPLIANT, "governing_law": "Laws of the Republic of India"})["R11"]["verdict"] == "FAIL"


def test_quote_must_be_in_contract():
    text = "1. The Recipient may disclose Confidential Information to its employees who need to know.\n2. Term: two years."
    rec = {k: {"value": "silent", "quote": ""} for k in ATOMS}
    rec["share_employees"] = {"value": "yes", "quote": "may disclose Confidential  Information to its employees"}
    rec["share_third_parties"] = {"value": "yes", "quote": "may disclose to its lawyers and accountants"}
    for k in ("term_months", "survival_months", "return_days", "governing_law"):
        rec[k] = {"value": None, "quote": ""}
    rec["survival_perpetual"] = {"value": False, "quote": ""}
    facts, stats = verify_quotes(rec, text)
    assert facts["share_employees"] == "yes"
    assert facts["share_third_parties"] == UNKNOWN and stats["unverified"] == ["share_third_parties"]


def test_quote_with_ellipsis():
    t = _norm("The Recipient shall, within ten (10) days of a written request, return all documents to the Discloser.")
    assert quote_in("within ten (10) days of a written request ... return all documents", t)
