"""Collect the scores, the miss diagnoses and the adjudicated flags into ../results/contracts_summary.json,
the file RESULTS.md cites. Run after score.py and diagnose.py for each split."""
import ast, json
from pathlib import Path
HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "results" / "contracts_summary.json"


def split(name: str, score: Path) -> dict | None:
    if not score.exists():
        return None
    s = json.loads(score.read_text())
    planted = s["drift"]["planted"] + s["flip"]["planted"]
    caught = s["drift"]["kept_by_judge"] + s["flip"]["kept_by_judge"]
    s["planted_total"], s["caught_total"] = planted, caught
    s["caught_pct"] = round(100 * caught / planted, 1)
    s["originals"]["cleared_pct"] = round(100 * s["originals"]["documents_cleared"] / s["originals"]["documents"], 1)
    diag = HERE / "out" / f"diagnose_{name}.txt"
    if diag.exists():
        s["miss_causes"] = ast.literal_eval(diag.read_text().splitlines()[0])
    return s


adj = json.loads((HERE / "adjudication.json").read_text())
summary = {
    "dev": split("dev", HERE / "out" / "score_dev.json"),
    "test": split("test", HERE / "out" / "score_test.json"),
    "eval": split("eval", HERE / "out" / "score_eval.json"),
    "eval_run1_mixed_effort": split("eval_run1", HERE / "superseded" / "out" / "score_eval_run1.json"),
}
for k, flags in adj.items():
    if k == "note" or not isinstance(flags, list):
        continue
    v = [f["verdict"] for f in flags]
    summary.setdefault("adjudicated", {})[k] = {"issues": len(v), "real": v.count("real"),
                                                "false_alarm": v.count("false_alarm")}
known = adj.get("known_terms_flaws")
if known:
    summary["known_terms_flaws"] = known
OUT.write_text(json.dumps(summary, indent=1) + "\n")
print(json.dumps(summary, indent=1)[:1500])
