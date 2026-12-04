"""Simulate -> pipeline -> two LLM arms -> score. Checkpoints each call in out/.

python3 run.py [--seeds 1 2 3] [--model sonnet] [--workers 3]
"""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from _lib.pipeline import save_json, load_json  # noqa: E402

from arms import with_casedef, with_schema, call_claude, prompt_packet, prompt_packet_bare, prompt_table, prompt_table_bare  # noqa: E402
from pipeline import build, naive_table  # noqa: E402
from score import score  # noqa: E402
from sim import simulate  # noqa: E402

HERE = Path(__file__).resolve().parent
SCENARIOS = ("signal", "null", "perm")


def prepare(scenario, seed, variant="v1"):
    meas, meta, info = simulate(scenario, seed)
    packet, _, _ = build(meas, meta, info, variant=variant)
    table, cohort = naive_table(meas, meta, info)
    ratios = dict(zip(table.assay, table.ratio))
    d = HERE / "data" / (f"{scenario}_s{seed}" + ("" if variant == "v1" else f"_{variant}"))
    d.mkdir(parents=True, exist_ok=True)
    save_json(d / "packet.json", json.loads(json.dumps(packet, default=float)))
    table.to_csv(d / "table.csv", index=False)
    save_json(d / "cohort.json", json.loads(json.dumps(cohort, default=float)))
    return dict(table=prompt_table(table, cohort), packet=prompt_packet(packet),
                table_bare=prompt_table_bare(table), packet_bare=prompt_packet_bare(packet)), ratios


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", type=int, nargs="+", default=[1, 2, 3])
    ap.add_argument("--model", default="sonnet")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--arms", nargs="+", default=["table", "packet"])
    ap.add_argument("--scenarios", nargs="+", default=list(SCENARIOS))
    ap.add_argument("--casedef", default="", help="scenario=definition;... (Round 9)")
    ap.add_argument("--schema", default="default", help="instruction schema; mediated = Round 8")
    ap.add_argument("--variant", default="v1", help="pipeline variant; v2 = Round 5 knowledge-base fix")
    a = ap.parse_args()
    casedef = dict(x.split("=", 1) for x in a.casedef.split(";") if x)
    out = HERE / "out" / (a.model + ("" if a.variant == "v1" else f"_{a.variant}") + ("" if a.schema == "default" else f"_{a.schema}") + ("_casedef" if casedef else ""))
    out.mkdir(parents=True, exist_ok=True)

    jobs, ratios = [], {}
    for sc in a.scenarios:
        for s in a.seeds:
            prompts, ratios[(sc, s)] = prepare(sc, s, a.variant)
            for arm in a.arms:
                jobs.append((sc, s, arm, with_casedef(with_schema(prompts[arm], a.schema), casedef.get(sc, ""))))

    def run(job):
        sc, s, arm, prompt = job
        f = out / f"{sc}_s{s}_{arm}.json"
        if f.exists() and load_json(f).get("parsed"):
            return
        try:
            res = call_claude(prompt, model=a.model)
        except Exception as e:  # recorded, not swallowed
            res = dict(parsed=None, error=str(e))
        res["prompt_chars"] = len(prompt)
        save_json(f, res)
        print(f"{sc} s{s} {arm}: parsed={res.get('parsed') is not None} cost={res.get('cost_usd')}", flush=True)

    with ThreadPoolExecutor(a.workers) as ex:
        list(ex.map(run, jobs))

    rows = []
    for sc, s, arm, _ in jobs:
        r = load_json(out / f"{sc}_s{s}_{arm}.json")
        sc_row = score(r.get("parsed"), sc, ratios[(sc, s)])
        sc_row.update(seed=s, arm=arm, cost_usd=r.get("cost_usd"), error=r.get("error"))
        rows.append(sc_row)
    (HERE / "results").mkdir(exist_ok=True)
    tag = ("" if list(a.scenarios) == list(SCENARIOS) else "_" + "-".join(a.scenarios)) + ("" if a.variant == "v1" else f"_{a.variant}") + ("" if a.schema == "default" else f"_{a.schema}") + ("_casedef" if casedef else "")
    save_json(HERE / "results" / f"scores_{a.model}{tag}.json", rows)
    for r in rows:
        print({k: r[k] for k in ("scenario", "seed", "arm", "p_disease_signal", "detected_interferon",
                                 "misattributed_findings", "nuisance_proteins_called_disease",
                                 "platelet_labelled_artifact", "kidney_labelled_confounder",
                                 "unknown_names", "direction_errors", "cost_usd") if k in r})


if __name__ == "__main__":
    main()
