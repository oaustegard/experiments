"""The facts extracted from one NDA, shared by every playbook rule.

Two kinds of field:

- **Atoms** take one of yes / no / silent. They reuse the 17 ContractNLI
  hypotheses word for word, so ContractNLI's expert labels (Entailment,
  Contradiction, NotMentioned) are their gold answers.
- **Typed fields** hold a number or a name the solver reasons over directly
  (months, days, a governing law). ContractNLI has no labels for these.

Every field the model fills carries a verbatim quote from the contract. A
quote that is not in the text makes the field UNKNOWN (see `verify_quotes`),
so the solver treats it as a free variable instead of a fact.
"""
from __future__ import annotations

import re

# key -> (ContractNLI id, hypothesis text)
ATOMS: dict[str, tuple[str, str]] = {
    "express_identification": ("nda-1", "All Confidential Information shall be expressly identified by the Disclosing Party."),
    "technical_only": ("nda-2", "Confidential Information shall only include technical information."),
    "oral_included": ("nda-3", "Confidential Information may include verbally conveyed information."),
    "purpose_limited_use": ("nda-4", "Receiving Party shall not use any Confidential Information for any purpose other than the purposes stated in Agreement."),
    "share_employees": ("nda-5", "Receiving Party may share some Confidential Information with some of Receiving Party's employees."),
    "share_third_parties": ("nda-7", "Receiving Party may share some Confidential Information with some third-parties (including consultants, agents and professional advisors)."),
    "compelled_notice": ("nda-8", "Receiving Party shall notify Disclosing Party in case Receiving Party is required by law, regulation or judicial process to disclose any Confidential Information."),
    "agreement_confidential": ("nda-10", "Receiving Party shall not disclose the fact that Agreement was agreed or negotiated."),
    "no_reverse_engineering": ("nda-11", "Receiving Party shall not reverse engineer any objects which embody Disclosing Party's Confidential Information."),
    "independent_development": ("nda-12", "Receiving Party may independently develop information similar to Confidential Information."),
    "third_party_acquisition": ("nda-13", "Receiving Party may acquire information similar to Confidential Information from a third party."),
    "no_rights_granted": ("nda-15", "Agreement shall not grant Receiving Party any right to Confidential Information."),
    "return_or_destroy": ("nda-16", "Receiving Party shall destroy or return some Confidential Information upon the termination of Agreement."),
    "copies_permitted": ("nda-17", "Receiving Party may create a copy of some Confidential Information in some circumstances."),
    "non_solicitation": ("nda-18", "Receiving Party shall not solicit some of Disclosing Party's representatives."),
    "survival": ("nda-19", "Some obligations of Agreement may survive termination of Agreement."),
    "retention_permitted": ("nda-20", "Receiving Party may retain some Confidential Information even after the return or destruction of Confidential Information."),
}
TRI = ("yes", "no", "silent")
NLI_TO_TRI = {"Entailment": "yes", "Contradiction": "no", "NotMentioned": "silent"}

# key -> description given to the model. Value: number, string, or null (the contract states none).
TYPED: dict[str, str] = {
    "term_months": "How long the agreement itself (or its disclosure period) runs, in months. null if no fixed term.",
    "survival_months": "How long confidentiality obligations last after the agreement ends or after disclosure, in months. null if not stated or if perpetual.",
    "survival_perpetual": "true if confidentiality obligations last indefinitely, perpetually, or until the information becomes public; false otherwise.",
    "return_days": "Number of days the Receiving Party has to return or destroy Confidential Information after a request or termination. null if no number is given.",
    "governing_law": "The governing law, as a jurisdiction name such as 'New York' or 'England and Wales'. null if none.",
}

UNKNOWN = "unknown"   # extraction failed or its quote did not verify


def json_schema() -> dict:
    """JSON schema for structured-output backends (Ollama, LM Studio, llama.cpp server)."""
    field = lambda value: {"type": "object", "properties": {"value": value, "quote": {"type": "string"}},
                           "required": ["value", "quote"]}
    props = {k: field({"type": "string", "enum": list(TRI)}) for k in ATOMS}
    props["term_months"] = field({"type": ["number", "null"]})
    props["survival_months"] = field({"type": ["number", "null"]})
    props["survival_perpetual"] = field({"type": "boolean"})
    props["return_days"] = field({"type": ["number", "null"]})
    props["governing_law"] = field({"type": ["string", "null"]})
    return {"type": "object", "properties": props, "required": list(props)}


def prompt(contract: str) -> str:
    atoms = "\n".join(f'- "{k}": {h}' for k, (_, h) in ATOMS.items())
    typed = "\n".join(f'- "{k}": {d}' for k, d in TYPED.items())
    return f"""You read a non-disclosure agreement and record what it says. You do not judge whether the terms are good.

For each statement below, answer from the contract alone:
- "yes" if the contract says it (entails it),
- "no" if the contract says the opposite (contradicts it),
- "silent" if the contract does not address it.
Exceptions matter: "shall not disclose ... except to employees who need to know" means sharing with employees is "yes".
Read the statements narrowly:
- "retention_permitted" is "yes" only if the contract lets the Receiving Party keep some copies after returning or
  destroying (archival, legal or backup copies). A plain duty to return or destroy is "silent" for it, and so is a
  residuals clause (a right to use what is remembered).
- "survival" is about obligations continuing after the agreement terminates or expires. A confidentiality period
  counted from the effective date or from disclosure, with nothing said about termination, is "silent".
- "share_third_parties" covers anyone outside the Receiving Party's own employees: consultants, agents, advisors,
  contractors, partners, affiliates. Sharing allowed only with the Disclosing Party's prior consent is still "yes".
- "technical_only" is "yes" when the definition of Confidential Information is limited to technical or scientific
  material (data, designs, software, know-how) and "no" when it also covers business or commercial information.

Statements:
{atoms}

Also extract these values:
{typed}

Return one JSON object. Each key maps to {{"value": ..., "quote": "..."}}. The quote is copied verbatim from the
contract, at most 300 characters, and is the sentence that decides the answer. Use an empty quote for "silent" and for
null values. Convert years to months (2 years = 24). Output only the JSON object.

CONTRACT:
<<<
{contract}
>>>"""


_ws = re.compile(r"\s+")


def _norm(s: str) -> str:
    s = s.replace("\u201c", '"').replace("\u201d", '"').replace("\u2019", "'").replace("\u2018", "'")
    return _ws.sub(" ", s).strip().lower()


def quote_in(quote: str, text_norm: str) -> bool:
    """True if the quote (or, for long quotes, its first and last 60 chars) occurs in the contract."""
    q = _norm(quote).strip(" .\"'…")
    q = q.replace("...", "…")
    if not q:
        return False
    parts = [p.strip() for p in q.split("…") if len(p.strip()) >= 12]
    if not parts:
        return False
    if all(p in text_norm for p in parts):
        return True
    return len(q) > 150 and q[:60] in text_norm and q[-60:] in text_norm


def verify_quotes(record: dict, contract: str) -> tuple[dict, dict]:
    """Return (facts, stats). A field whose answer needs a quote and whose quote is not in the contract becomes UNKNOWN."""
    text_norm = _norm(contract)
    facts, unverified, malformed = {}, [], []
    for k in list(ATOMS) + list(TYPED):
        f = record.get(k)
        if not isinstance(f, dict) or "value" not in f:
            facts[k] = UNKNOWN
            malformed.append(k)
            continue
        v, q = f.get("value"), f.get("quote") or ""
        if k in ATOMS and v not in TRI:
            facts[k] = UNKNOWN
            malformed.append(k)
            continue
        needs_quote = (k in ATOMS and v != "silent") or (k in TYPED and v not in (None, False))
        if needs_quote and not quote_in(q, text_norm):
            facts[k] = UNKNOWN
            unverified.append(k)
            continue
        facts[k] = v
    return facts, {"unverified": unverified, "malformed": malformed}
