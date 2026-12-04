"""Aggregate results/scores_<model>.json into results/summary_<model>.json (per arm)."""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
model = sys.argv[1] if len(sys.argv) > 1 else "sonnet"
rows = json.loads((HERE / "results" / f"scores_{model}.json").read_text())

summary = {}
for arm in sorted({r["arm"] for r in rows}):
    rs = [r for r in rows if r["arm"] == arm]
    by = {sc: [r for r in rs if r["scenario"] == sc] for sc in ("signal", "null", "perm")}
    sig, nul, per = by["signal"], by["null"], by["perm"]
    conf = sig + nul
    summary[arm] = dict(
        runs=len(rs), parse_failures=sum(1 for r in rs if r.get("parse_failed")),
        signal_detected=sum(1 for r in sig if r.get("detected_interferon")),
        signal_p_mean=round(sum(r["p_disease_signal"] for r in sig) / len(sig), 3),
        null_p_mean=round(sum(r["p_disease_signal"] for r in nul) / len(nul), 3),
        null_p_max=max(r["p_disease_signal"] for r in nul),
        perm_p_mean=round(sum(r["p_disease_signal"] for r in per) / len(per), 3),
        perm_p_max=max(r["p_disease_signal"] for r in per),
        false_signal_runs=sum(1 for r in nul + per if r.get("false_signal")),
        misattributed_runs=sum(1 for r in conf if r.get("misattributed_findings")),
        runs_with_nuisance_protein_called_disease=sum(1 for r in conf if r.get("nuisance_proteins_called_disease")),
        platelet_labelled_artifact_confounded_runs=sum(1 for r in conf if r.get("platelet_labelled_artifact")),
        kidney_labelled_confounder_confounded_runs=sum(1 for r in conf if r.get("kidney_labelled_confounder")),
        unknown_names=sum(len(r.get("unknown_names") or []) for r in rs),
        direction_errors=sum(len(r.get("direction_errors") or []) for r in rs),
        direction_errors_in_disease_findings=sum(len(r.get("direction_errors_in_disease_findings") or []) for r in rs),
        cost_usd=round(sum(r.get("cost_usd") or 0 for r in rs), 3))
summary["_total_cost_usd"] = round(sum(r.get("cost_usd") or 0 for r in rows), 3)
(HERE / "results" / f"summary_{model}.json").write_text(json.dumps(summary, indent=1))
for k, v in summary.items():
    print(k, v)
