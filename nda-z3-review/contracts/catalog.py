"""The fixed vocabulary the extractor maps clauses onto, so that clauses about the same term meet in one Z3 variable.

A free-form key per claim was tried first (terms round of RESULTS.md): the model gave 646 keys to 657 claims and no
two claims ever met. Here the model picks from this list, and anything outside it gets `other:<snake_case>`, which
the solver aligns only when two quotes are the same sentence apart from their numbers.
"""
from __future__ import annotations

# key -> description. All durations are converted to days by the solver.
DURATIONS = {
    "term.initial": "length of the initial term of the agreement",
    "term.renewal": "length of each renewal term",
    "notice.nonrenewal": "notice needed to stop an automatic renewal",
    "notice.termination_convenience": "notice needed to terminate without cause",
    "cure.breach": "time to cure a breach after notice before the other party may terminate",
    "notice.terms_change": "notice before changed terms or policies take effect",
    "notice.price_change": "notice before a price or fee change takes effect",
    "payment.due": "time to pay an invoice or fee",
    "payment.dispute_window": "time to dispute an invoice or charge",
    "confidentiality.survival": "how long confidentiality obligations last",
    "return_or_destroy.deadline": "time to return or destroy materials or data after termination or request",
    "warranty.period": "length of a warranty",
    "claims.limitation": "time limit for bringing a claim",
    "arbitration.opt_out_window": "time to opt out of arbitration",
    "dispute.informal_period": "informal negotiation or mediation period before arbitration or suit",
    "audit.notice": "notice before an audit or inspection",
    "delivery.deadline": "time to deliver goods, services or reports",
    "acceptance.period": "time to inspect, accept or reject deliveries",
    "noncompete.duration": "how long a non-compete or non-solicit lasts",
    "termination.post_term_period": "wind-down, sell-off or transition period after termination",
}
# Per-item amounts (fees, royalties, minimum purchases) are left out: contracts set different values for different
# items on purpose, so one variable per kind would conflict by design.
NUMBERS = {  # key -> (unit family, description)
    "liability.cap_amount": ("USD", "cap on total liability, as an amount"),
    "liability.cap_fees_months": ("months", "cap on liability as months of fees paid"),
    "payment.late_interest": ("percent_per_month", "interest on late payments"),
    "price.increase_cap": ("percent", "maximum price increase"),
    "age.minimum": ("years", "minimum age of users"),
    "users.threshold": ("count", "a user-count threshold, such as monthly active users"),
    "arbitration.batch_size": ("count", "number of claims per arbitration batch"),
    "arbitration.concurrent_batches": ("count", "number of arbitration batches that proceed at the same time"),
    "arbitration.total_batches": ("count", "total number of arbitration batches in a mass filing"),
}
ACTIONS = {
    "assign_without_consent": "assign or transfer the agreement without the other party's consent",
    "terminate_for_convenience": "terminate without cause",
    "sublicense": "sublicense the rights granted",
    "disclose_confidential_to_third_parties": "disclose confidential information to third parties",
    "use_other_party_name": "use the other party's name, marks or logo in publicity",
    "sell_competing_products": "sell, make or promote competing products or services",
    "bring_class_action": "bring or join a class, collective or representative action",
    "jury_trial": "have a jury trial",
    "use_outputs_to_improve_other_models": "use model outputs to train or improve other models",
    "modify_terms_unilaterally": "change the terms without the other party's agreement",
    "audit_records": "audit or inspect the other party's records",
    "reverse_engineer": "reverse engineer, decompile or disassemble",
    "production_use": "use in production or commercially",
    "provide_as_hosted_service": "offer the software or service to third parties as a hosted or managed service",
    "solicit_employees": "solicit or hire the other party's employees",
    "exclusive_rights": "hold exclusive rights in a territory or field",
}
DISPUTE_CLASSES = {
    "general": "disputes in general",
    "small_claims": "claims that qualify for small claims court",
    "injunctive_relief": "requests for injunctive or equitable relief",
    "award_enforcement": "confirming, vacating or entering judgment on an arbitration award",
    "ip_claims": "intellectual property claims",
    "mass_arbitration_optout": "claims after an opt-out from mass arbitration",
}


def catalog_text() -> str:
    lines = ["DURATIONS (kind \"duration\"):"]
    lines += [f"  {k}: {v}" for k, v in DURATIONS.items()]
    lines.append("NUMBERS (kind \"number\"):")
    lines += [f"  {k} [{u}]: {v}" for k, (u, v) in NUMBERS.items()]
    lines.append("ACTIONS (kind \"modal\", var \"action.<name>\"):")
    lines += [f"  action.{k}: {v}" for k, v in ACTIONS.items()]
    lines.append("FORUMS (kind \"forum\", var \"forum.<class>\"):")
    lines += [f"  forum.{k}: {v}" for k, v in DISPUTE_CLASSES.items()]
    return "\n".join(lines)


def known(var: str) -> bool:
    if var.startswith("other:"):
        return True
    if var.startswith("action."):
        return var[7:] in ACTIONS
    if var.startswith("forum."):
        return var[6:] in DISPUTE_CLASSES
    return var in DURATIONS or var in NUMBERS
