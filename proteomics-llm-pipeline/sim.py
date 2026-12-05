"""Simulate an immunoassay-panel case/control study with known structure.

simulate(scenario, seed) -> (meas, meta, assay_info)
  meas:  one row per sample x assay: sample, assay, conc_pg_ml (NaN below LLOD), flag
         ('<LLOD', '<LLOQ', 'OK', '>ULOQ'), plate
  meta:  one row per sample: sample, group, age, sex, bmi, egfr, site
  assay_info: one row per assay: assay, dilution, llod, lloq, uloq
Latent factors (platelet, hemolysis, inflammation, disease) are kept in meta under a leading
underscore for the scorer only; the pipeline drops them.
"""
import numpy as np
import pandas as pd
from scipy.stats import norm

import json
from pathlib import Path

from panel import ASSAYS, LOADINGS

BLIND = Path(__file__).resolve().parent / "blind" / "scenarios.json"


def blind_scenario(scenario):
    """'blind-<id>' -> that scenario from blind/scenarios.json (written by an outside author), else None."""
    if not scenario.startswith("blind-"):
        return None
    sid = scenario[len("blind-"):]
    for sc in json.loads(BLIND.read_text())["scenarios"]:
        if sc["id"] == sid:
            return sc
    raise KeyError(scenario)

N_PER_GROUP = 50


def _assay_limits():
    rows = []
    for name, plate, base, sd, cens in ASSAYS:
        mu = np.log10(base)
        llod = 10 ** (mu + sd * norm.ppf(cens)) if cens > 0 else 10 ** (mu - max(4 * sd, 1.0))
        lloq = llod * 3.0
        uloq = llod * 10 ** 4.96
        rows.append(dict(assay=name, dilution=plate, mu=mu, sd=sd, llod=llod, lloq=lloq, uloq=uloq))
    return pd.DataFrame(rows)


def simulate(scenario, seed, n_per_group=N_PER_GROUP):
    rng = np.random.default_rng(seed)
    n = 2 * n_per_group
    group = np.array(["control"] * n_per_group + ["case"] * n_per_group)
    is_case = group == "case"
    permute = scenario == "perm"
    signal = scenario in ("signal", "perm")
    blind = blind_scenario(scenario)

    age = rng.normal(62, 9, n).clip(35, 85)
    female = rng.random(n) < 0.5
    bmi = rng.normal(27, 4.5, n).clip(17, 45)
    case_egfr = blind["case_egfr_mean"] if blind else 68
    case_site_b = blind["case_site_b_frac"] if blind else 0.7
    egfr = np.where(is_case, rng.normal(case_egfr, 15, n), rng.normal(85, 13, n)).clip(15, 120)
    site_b = rng.random(n) < np.where(is_case, case_site_b, 0.3)
    platelet = np.where(site_b, 2.0, 0.0) + rng.normal(0, 0.5, n)
    hemolysis = np.where(rng.random(n) < 0.08, rng.uniform(1, 3, n), 0.0)
    inflam = rng.normal(0, 1, n)
    disease = (is_case & signal).astype(float)
    renal = (is_case & (scenario == "renal")).astype(float)

    factors = {"K": (85 - egfr) / 15, "A": (age - 60) / 10, "B": (bmi - 27) / 5,
               "F": female.astype(float), "P": platelet, "H": hemolysis, "I": inflam, "D": disease, "R": renal}

    info = _assay_limits()
    blind_shift = {x["assay"]: x["log10_shift"] for x in blind["loadings"]} if blind else {}
    plate_of = rng.integers(0, 2, n)  # two plates per dilution, samples randomised
    records = []
    for _, a in info.iterrows():
        logc = a.mu + rng.normal(0, a.sd, n)
        for f, x in factors.items():
            logc = logc + LOADINGS[f].get(a.assay, 0.0) * x
        if blind:
            logc = logc + blind_shift.get(a.assay, 0.0) * is_case
        logc = logc + rng.normal(0, 0.03) * (plate_of == 1)  # small plate offset
        # measurement noise: ~7% CV, rising toward the detection limit
        dist = np.maximum(logc - np.log10(a.llod), 0.05)
        noise_sd = 0.03 + 0.12 * np.exp(-2.5 * dist)
        meas = logc + rng.normal(0, 1, n) * noise_sd
        conc = 10 ** meas
        flag = np.where(conc < a.llod, "<LLOD", np.where(conc < a.lloq, "<LLOQ",
                        np.where(conc > a.uloq, ">ULOQ", "OK")))
        conc = np.where(flag == "<LLOD", np.nan, np.minimum(conc, a.uloq))
        for i in range(n):
            records.append((f"S{i + 1:03d}", a.assay, conc[i], flag[i], f"{a.dilution}-P{plate_of[i] + 1}"))
    meas = pd.DataFrame(records, columns=["sample", "assay", "conc_pg_ml", "flag", "plate"])

    shown_group = rng.permutation(group) if permute else group
    meta = pd.DataFrame(dict(
        sample=[f"S{i + 1:03d}" for i in range(n)], group=shown_group, age=age.round(0),
        sex=np.where(female, "F", "M"), bmi=bmi.round(1), egfr=egfr.round(0),
        site=np.where(site_b, "B", "A"),
        _platelet=platelet, _hemolysis=hemolysis, _inflam=inflam, _disease=disease))
    return meas, meta, info[["assay", "dilution", "llod", "lloq", "uloq"]]


if __name__ == "__main__":
    m, meta, info = simulate("signal", 1)
    print(m.flag.value_counts(normalize=True).round(3).to_dict())
    print(meta.groupby("group")[["age", "bmi", "egfr"]].mean().round(1))
    print(pd.crosstab(meta.group, meta.site))
