"""Round 10: the pipeline and four Claude arms on the public MGH COVID-19 Olink data.

python3 real/run_real.py --model sonnet [--seeds 1 2 3] [--workers 4]
Per seed: 60 COVID+ and 39 COVID- day-0 samples (the analysed subsample) and the rest (held out);
scenarios real and perm (subsample labels shuffled); case definition none or covid.
Truth: the paper's model on all 383 samples (published; overlaps the subsample) and the same
covariate model refit on the held-out samples only (holdout; independent of the subsample).
"""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT.parent))
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(HERE))
from _lib.pipeline import save_json, load_json  # noqa: E402
from arms import call_claude, prompt_packet, prompt_packet_bare, prompt_table, prompt_table_bare  # noqa: E402
from pipeline import bh, ols  # noqa: E402
from real_pipeline import COVARIATES, _cov, build_real, load_modules, naive_table_real  # noqa: E402
from score_real import rule_answers, score_real  # noqa: E402

D = ROOT / "data" / "real"
N_CASE, N_CTRL = 60, 39
CASEDEF = {"none": "", "covid": "Study design: cases are emergency-department patients with acute respiratory "
           "illness who tested positive for SARS-CoV-2; controls had the same presentation and tested negative.\n\n"}


def adapt(prompt, nc, nk, casedef):
    p = prompt.replace("run on an immunoassay panel with absolute\nquantification (pg/mL): 50 cases and 50 controls.",
                       f"run on an Olink Explore proximity-extension panel\n(NPX, log2 relative units): {nc} cases and {nk} controls.")
    p = p.replace("(immunoassay panel, absolute quantification in\npg/mL, 50 cases vs 50 controls)",
                  f"(Olink Explore panel, NPX log2 relative units,\n{nc} cases vs {nk} controls)")
    p = p.replace("age, sex, BMI, kidney function\n  (eGFR) or collection site",
                  "age, BMI or pre-existing conditions\n  (heart, lung or kidney disease, diabetes, hypertension, immunosuppression)")
    assert "pg/mL" not in p and "50 cases" not in p
    anchor = "Name proteins exactly as they appear in the data."
    return p.replace(anchor, CASEDEF[casedef] + anchor, 1)


def holdout_truth(npx, meta):
    is_case = (meta.group == "case").to_numpy()
    X = np.column_stack([np.ones(len(meta)), is_case.astype(float), _cov(meta).to_numpy()])
    rows = [(a, *ols(npx[a].to_numpy(), X, ["intercept", "case"] + COVARIATES)[0]["case"]) for a in npx.columns]
    t = pd.DataFrame(rows, columns=["assay", "estimate", "se", "p"])
    t["adj_p"] = bh(t.p)
    return t


def prepare(seed):
    npx = pd.read_csv(D / "npx_d0.csv", index_col=0)
    meta = pd.read_csv(D / "meta_d0.csv", index_col=0)
    assays = pd.read_csv(D / "assays.csv")
    rng = np.random.default_rng(seed)
    sub = list(rng.choice(meta.index[meta.group == "case"], N_CASE, replace=False)) + \
        list(rng.choice(meta.index[meta.group == "control"], N_CTRL, replace=False))
    held = [s for s in meta.index if s not in set(sub)]
    out = D / f"s{seed}"
    out.mkdir(exist_ok=True)
    ht = holdout_truth(npx.loc[held], meta.loc[held])
    ht.to_csv(out / "truth_holdout.csv", index=False)
    pub = pd.read_csv(D / "truth_covid.csv")
    pt, hh = pub.nsmallest(100, "p"), ht.nsmallest(100, "p")
    truths = {"published": {a: e for a, e, q in zip(pub.assay, pub.estimate, pub.adj_p) if q < 0.05},
              "holdout": {a: e for a, e, q in zip(ht.assay, ht.estimate, ht.adj_p) if q < 0.05},
              "published_top100": dict(zip(pt.assay, pt.estimate)), "holdout_top100": dict(zip(hh.assay, hh.estimate))}
    data = {}
    for scen in ("real", "perm"):
        m = meta.loc[sub].copy()
        if scen == "perm":
            m["group"] = np.random.default_rng(seed + 1000).permutation(m.group.to_numpy())
        packet, res, _ = build_real(npx.loc[sub], m, assays)
        table, cohort = naive_table_real(npx.loc[sub], m, assays)
        packet = json.loads(json.dumps(packet, default=float))
        save_json(out / f"{scen}_packet.json", packet)
        res.to_csv(out / f"{scen}_res.csv", index=False)
        data[scen] = dict(packet=packet, res=res, table=table, cohort=cohort)
    kept = data["real"]["res"].assay.tolist()
    mods = load_modules(kept)
    members = {a for m in mods.values() for a in m["members"]}
    nuisance = {a for m in mods.values() if m["kind"] == "nuisance" for a in m["members"]}
    return data, truths, members, nuisance, list(npx.columns)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="sonnet")
    ap.add_argument("--seeds", type=int, nargs="+", default=[1, 2, 3])
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    odir = ROOT / "out" / "real" / a.model
    odir.mkdir(parents=True, exist_ok=True)
    jobs, ctx = [], {}
    for s in a.seeds:
        data, truths, members, nuisance, names = prepare(s)
        ctx[s] = (data, truths, members, nuisance, names)
        for scen, d in data.items():
            built = dict(table=prompt_table(d["table"], d["cohort"]), packet=prompt_packet(d["packet"]),
                         table_bare=prompt_table_bare(d["table"]), packet_bare=prompt_packet_bare(d["packet"]))
            for cd in CASEDEF:
                for arm, pr in built.items():
                    jobs.append((s, scen, cd, arm, adapt(pr, N_CASE, N_CTRL, cd)))

    def run(job):
        s, scen, cd, arm, prompt = job
        f = odir / f"{scen}_s{s}_{cd}_{arm}.json"
        if f.exists() and load_json(f).get("parsed"):
            return
        try:
            res = call_claude(prompt, model=a.model)
        except Exception as e:  # recorded, not swallowed
            res = dict(parsed=None, error=str(e))
        res["prompt_chars"] = len(prompt)
        save_json(f, res)
        print(f"{scen} s{s} {cd} {arm}: parsed={res.get('parsed') is not None} cost={res.get('cost_usd')}", flush=True)

    with ThreadPoolExecutor(a.workers) as ex:
        list(ex.map(run, jobs))

    rows = []
    for s, scen, cd, arm, _ in jobs:
        data, truths, members, nuisance, names = ctx[s]
        r = load_json(odir / f"{scen}_s{s}_{cd}_{arm}.json")
        row = score_real(r.get("parsed"), names, truths, members, scen)
        row.update(seed=s, scenario=scen, casedef=cd, arm=arm, cost_usd=r.get("cost_usd"))
        rows.append(row)
    for s, (data, truths, members, nuisance, names) in ctx.items():
        for scen, d in data.items():
            for arm, ans in rule_answers(d["packet"], d["res"], nuisance).items():
                row = score_real(ans, names, truths, members, scen)
                row.update(seed=s, scenario=scen, casedef="n/a", arm=arm, cost_usd=0)
                rows.append(row)
    (ROOT / "results").mkdir(exist_ok=True)
    save_json(ROOT / "results" / f"real_scores_{a.model}.json", rows)
    print(f"{len(rows)} rows; cost {sum(r.get('cost_usd') or 0 for r in rows):.2f}")


if __name__ == "__main__":
    main()
