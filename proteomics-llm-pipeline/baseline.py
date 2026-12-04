"""No-LLM baseline: a fixed rule over the evidence packet, scored like an LLM answer.

Rule: every biology module with q_adj < 0.05 is a disease_biology finding (its members, direction
from effect_adj_z); significant nuisance modules become confounder or artifact findings;
p_disease_signal = 1 - min q_adj over biology modules. Nothing else.
"""
import json
from pathlib import Path

import pandas as pd

from score import score

HERE = Path(__file__).resolve().parent
ARTIFACT = {"platelet_release", "erythrocyte_lysis"}


def rule_answer(packet, alpha=0.05):
    findings, qs = [], []
    for m in packet["modules"]:
        if m["kind"] == "biology":
            qs.append(m["q_adj"])
            if m["q_adj"] < alpha:
                findings.append(dict(proteins=m["members"], interpretation="disease_biology", confidence=0.8,
                                     direction_in_cases="up" if m["effect_adj_z"] > 0 else "down"))
        elif m["q_unadj"] < alpha:
            findings.append(dict(proteins=m["members"], confidence=0.8,
                                 interpretation="preanalytical_artifact" if m["module"] in ARTIFACT else "confounder",
                                 direction_in_cases="up" if m["effect_unadj_z"] > 0 else "down"))
    return dict(p_disease_signal=round(1 - min(qs), 4), findings=findings)


def run(scenario, seed, variant="v1"):
    d = HERE / "data" / (f"{scenario}_s{seed}" + ("" if variant == "v1" else f"_{variant}"))
    packet = json.loads((d / "packet.json").read_text())
    t = pd.read_csv(d / "table.csv")
    r = score(rule_answer(packet), scenario, dict(zip(t.assay, t.ratio)))
    r.update(seed=seed, arm="rule", variant=variant)
    return r
