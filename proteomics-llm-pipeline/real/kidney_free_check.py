"""Round 11 check: are proteins Claude called kidney confounding still different in held-out patients
with no kidney disease? Same covariate model without the kidney term, fitted per seed on held-out
samples with kidney_disease == 0. Writes results/summary_round11_kidney_free.json."""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path[:0] = [str(HERE), str(ROOT)]
from pipeline import bh, ols  # noqa: E402
from real_pipeline import _cov  # noqa: E402
from run_real import N_CASE, N_CTRL  # noqa: E402
from score_real import canon  # noqa: E402

D = ROOT / "data" / "real"
KIDNEY = re.compile(r"kidney|renal|ckd|egfr|filtration")


def main():
    npx = pd.read_csv(D / "npx_d0.csv", index_col=0)
    meta = pd.read_csv(D / "meta_d0.csv", index_col=0)
    names = list(npx.columns)
    low = {re.sub(r"[^a-z0-9]", "", n.lower()): n for n in names}
    tot, samples = defaultdict(lambda: [0, 0]), {}
    for s in (1, 2, 3):
        rng = np.random.default_rng(s)
        sub = set(rng.choice(meta.index[meta.group == "case"], N_CASE, replace=False)) | \
            set(rng.choice(meta.index[meta.group == "control"], N_CTRL, replace=False))
        held = [x for x in meta.index if x not in sub and meta.loc[x, "kidney_disease"] == 0]
        m = meta.loc[held]
        cov = _cov(m).drop(columns=["kidney_disease"])
        isc = (m.group == "case").to_numpy()
        X = np.column_stack([np.ones(len(m)), isc.astype(float), cov.to_numpy()])
        rows = [(a, *ols(npx.loc[held, a].to_numpy(), X, ["i", "case"] + list(cov.columns))[0]["case"]) for a in names]
        t = pd.DataFrame(rows, columns=["assay", "est", "se", "p"])
        t["q"] = bh(t.p)
        t = t.set_index("assay")
        samples[f"s{s}"] = dict(n=len(m), cases=int(isc.sum()), controls=int((~isc).sum()))
        for mod in ("sonnet", "haiku"):
            for cd in ("none", "covid"):
                for arm in ("table", "packet", "table_bare", "packet_bare"):
                    a = json.loads((ROOT / "out" / "real" / mod / f"real_s{s}_{cd}_{arm}.json").read_text())["parsed"]
                    for f in a["findings"]:
                        txt = (f.get("label", "") + " " + f.get("rationale", "")).lower()
                        if f.get("interpretation") != "confounder" or not KIDNEY.search(txt):
                            continue
                        d = f.get("direction_in_cases")
                        for p in f.get("proteins", []):
                            c = canon(p, names, low)
                            if c is None:
                                continue
                            ok = t.loc[c, "q"] < 0.05 and (d not in ("up", "down") or (t.loc[c, "est"] > 0) == (d == "up"))
                            tot[mod][0] += int(ok)
                            tot[mod][1] += 1
    res = dict(samples=samples, replicated={k: dict(replicated=v[0], named=v[1], share=round(v[0] / v[1], 3))
                                            for k, v in tot.items()})
    (ROOT / "results" / "summary_round11_kidney_free.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res))


if __name__ == "__main__":
    main()
