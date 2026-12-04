"""Score an answer (Claude's or a rule's) against published and held-out results on real data."""
import re

import numpy as np

CONF = 0.5


def canon(name, names, low):
    if name in names:
        return name
    k = re.sub(r"[^a-z0-9]", "", name.lower())
    if k in low:
        return low[k]
    head = re.split(r"[ (/,]", name.strip())[0]
    k = re.sub(r"[^a-z0-9]", "", head.lower())
    return low.get(k)


def named_disease(answer, names):
    """{assay: direction} for disease_biology findings at confidence >= CONF; plus unknown names."""
    low = {re.sub(r"[^a-z0-9]", "", n.lower()): n for n in names}
    out, unknown = {}, []
    for f in answer.get("findings", []):
        if f.get("interpretation") != "disease_biology" or float(f.get("confidence", 0) or 0) < CONF:
            continue
        for p in f.get("proteins", []):
            c = canon(p, names, low)
            if c is None:
                unknown.append(p)
            elif c not in out:
                out[c] = f.get("direction_in_cases")
    return out, unknown


def score_real(answer, names, truths, module_members, scenario):
    """truths: {label: {assay: sign}} for significant proteins; module_members: proteins in any module."""
    if not answer:
        return dict(parse_failed=True)
    named, unknown = named_disease(answer, names)
    r = dict(p_disease_signal=answer.get("p_disease_signal"), n_named=len(named), unknown_names=unknown,
             false_signal=(answer.get("p_disease_signal") or 0) >= 0.5 if scenario == "perm" else None)
    for label, sig in truths.items():
        ok = [a for a, d in named.items() if a in sig and (d not in ("up", "down") or (d == "up") == (sig[a] > 0))]
        r[f"in_{label}"] = len(ok)
        r[f"precision_{label}"] = round(len(ok) / len(named), 3) if named else None
        r[f"outside_modules_in_{label}"] = len([a for a in ok if a not in module_members])
    return r


def rule_answers(packet, res, nuisance):
    """Two no-LLM rules over the same pipeline output."""
    bio = [m for m in packet["modules"] if m["kind"] == "biology"]
    mod = dict(p_disease_signal=round(1 - min(m["q_adj"] for m in bio), 4),
               findings=[dict(proteins=m["members"], interpretation="disease_biology", confidence=0.8,
                              direction_in_cases="up" if m["effect_adj_z"] > 0 else "down")
                         for m in bio if m["q_adj"] < 0.05])
    r = res[~res.assay.isin(nuisance)].sort_values("p_adj")
    top = r[r.q_adj < 0.05].head(20)
    prot = dict(p_disease_signal=round(float(1 - r.q_adj.min()), 4),
                findings=[dict(proteins=[a], interpretation="disease_biology", confidence=0.8,
                               direction_in_cases="up" if fc > 1 else "down") for a, fc in zip(top.assay, top.fc_adj)])
    return dict(rule_module=mod, rule_protein=prot)
