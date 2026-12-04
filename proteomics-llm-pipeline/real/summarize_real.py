"""Summarize Round 10 scores into results/summary_round10_real.json."""
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
METRICS = ["n_named", "precision_holdout_top100", "precision_holdout", "precision_published_top100",
           "in_holdout_top100", "outside_modules_in_holdout_top100", "outside_modules_in_holdout"]


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(float(np.mean(xs)), 3) if xs else None


def summarize(rows):
    g = defaultdict(list)
    for r in rows:
        g[(r["arm"], r["casedef"], r["scenario"])].append(r)
    out = {}
    for (arm, cd, scen), rs in sorted(g.items()):
        d = out.setdefault(arm, {}).setdefault(cd, {})
        if scen == "real":
            d["real"] = {m: mean([r.get(m) for r in rs]) for m in METRICS}
            d["real"]["min_p_signal"] = min((r.get("p_disease_signal") or 0) for r in rs)
            d["real"]["n_runs"] = len(rs)
            d["real"]["unknown_names_mean"] = mean([len(r.get("unknown_names") or []) for r in rs])
        else:
            d["perm"] = dict(false_signal=sum(bool(r.get("false_signal")) for r in rs), n_runs=len(rs),
                             mean_p_signal=mean([r.get("p_disease_signal") for r in rs]),
                             n_named_mean=mean([r.get("n_named") for r in rs]))
    return out


if __name__ == "__main__":
    res = {}
    for m in sys.argv[1:] or ["sonnet", "haiku"]:
        f = ROOT / "results" / f"real_scores_{m}.json"
        if f.exists():
            res[m] = summarize(json.loads(f.read_text()))
    (ROOT / "results" / "summary_round10_real.json").write_text(json.dumps(res, indent=1))
    for m, arms in res.items():
        print(f"== {m}")
        for arm, cds in arms.items():
            for cd, d in cds.items():
                r, p = d.get("real", {}), d.get("perm", {})
                print(f"{arm:12s} {cd:5s} n={r.get('n_named')} prec_ho100={r.get('precision_holdout_top100')} "
                      f"prec_ho={r.get('precision_holdout')} in_ho100={r.get('in_holdout_top100')} "
                      f"out_mod_ho100={r.get('outside_modules_in_holdout_top100')} minp={r.get('min_p_signal')} "
                      f"unk={r.get('unknown_names_mean')} | perm FS {p.get('false_signal')}/{p.get('n_runs')} "
                      f"p={p.get('mean_p_signal')} named={p.get('n_named_mean')}")


def matched_rule(models):
    """For each Claude run, the precision of a rule that names the same number K of top-ranked proteins:
    packet arms against the covariate-adjusted ranking (nuisance modules removed, as rule_protein),
    table arms against the Mann-Whitney ranking the table shows. Truth: holdout_top100, sign must match."""
    sys.path.insert(0, str(ROOT / "real"))
    import pandas as pd
    from real_pipeline import load_modules, naive_table_real
    D = ROOT / "data" / "real"
    npx = pd.read_csv(D / "npx_d0.csv", index_col=0)
    meta = pd.read_csv(D / "meta_d0.csv", index_col=0)
    assays = pd.read_csv(D / "assays.csv")
    rank = {}
    for s in (1, 2, 3):
        res = pd.read_csv(D / f"s{s}" / "real_res.csv")
        nuis = {a for m in load_modules(res.assay.tolist()).values() if m["kind"] == "nuisance" for a in m["members"]}
        adj = res[~res.assay.isin(nuis)].sort_values("p_adj")
        ht = pd.read_csv(D / f"s{s}" / "truth_holdout.csv").nsmallest(100, "p")
        truth = dict(zip(ht.assay, ht.estimate))
        # the analysed subsample is the samples in the packet's res; rebuild it from the seed as run_real does
        rng = np.random.default_rng(s)
        sub = list(rng.choice(meta.index[meta.group == "case"], 60, replace=False)) + \
            list(rng.choice(meta.index[meta.group == "control"], 39, replace=False))
        tab, _ = naive_table_real(npx.loc[sub], meta.loc[sub], assays)
        rank[s] = dict(adj=list(zip(adj.assay, adj.fc_adj > 1)), naive=list(zip(tab.assay, tab.fold > 1)), truth=truth)

    def prec(s, kind, k):
        top = rank[s][kind][:k]
        t = rank[s]["truth"]
        return sum(a in t and (t[a] > 0) == up for a, up in top) / k

    out = {}
    for m in models:
        rows = json.loads((ROOT / "results" / f"real_scores_{m}.json").read_text())
        g = defaultdict(list)
        for r in rows:
            if r["scenario"] != "real" or r["arm"].startswith("rule") or not r.get("n_named"):
                continue
            kind = "adj" if r["arm"].startswith("packet") else "naive"
            g[(r["arm"], r["casedef"])].append((r["precision_holdout_top100"], prec(r["seed"], kind, r["n_named"])))
        out[m] = {f"{a}|{cd}": dict(claude=mean([x for x, _ in v]), rule_same_k=mean([y for _, y in v]),
                                    claude_minus_rule=mean([x - y for x, y in v]), n=len(v))
                  for (a, cd), v in sorted(g.items())}
    return out
