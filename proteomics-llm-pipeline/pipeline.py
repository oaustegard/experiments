"""Deterministic stages 1-4: QC, covariate-adjusted statistics, modules, dominant axes -> evidence packet.

Sees only what a real analysis would: measurements with flags, sample metadata (group, age, sex,
BMI, eGFR, site), assay limits and the curated module file. Never panel.TRUTH or LOADINGS.
"""
from pathlib import Path

import numpy as np
import pandas as pd
import yaml
from scipy import stats

HERE = Path(__file__).resolve().parent
MIN_QUANT = 0.20  # common vendor rule: drop assays quantifiable in fewer than 20% of samples
ARTIFACT_Z = 2.5


EGFR_NOTE_V2 = ("fc_adj_egfr_only: case effect from log10(conc) ~ case + egfr. A protein that eGFR "
                "fully explains has fc_adj_egfr_only near 1; one still raised after adjusting for "
                "eGFR alone carries case signal that reduced filtration does not account for.")
EGFR_NOTE_NEUTRAL = "fc_adj_egfr_only, q_adj_egfr_only: case effect from log10(conc) ~ case + egfr."

# Pipeline variants. v1: Rounds 1-4. v2: Round 5. m1, e1, m1e1: Round 6 ablation of v2 with
# neutral wording (m = tubular module, e = eGFR-only columns). loo: Round 6 leave-one-out
# platelet and hemolysis scores on v1.
VARIANTS = {
    "v1": dict(modules="modules.yaml", egfr=False, egfr_note=None, loo=False),
    "v2": dict(modules="modules_v2.yaml", egfr=True, egfr_note=EGFR_NOTE_V2, loo=False),
    "m1": dict(modules="modules_v3.yaml", egfr=False, egfr_note=None, loo=False),
    "e1": dict(modules="modules.yaml", egfr=True, egfr_note=EGFR_NOTE_NEUTRAL, loo=False),
    "m1e1": dict(modules="modules_v3.yaml", egfr=True, egfr_note=EGFR_NOTE_NEUTRAL, loo=False),
    "loo": dict(modules="modules.yaml", egfr=False, egfr_note=None, loo=True),
}


def load_modules(variant="v1"):
    return yaml.safe_load((HERE / VARIANTS[variant]["modules"]).read_text())


def bh(p):
    p = np.asarray(p, float)
    order = np.argsort(p)
    q = np.empty_like(p)
    ranked = p[order] * len(p) / (np.arange(len(p)) + 1)
    q[order] = np.minimum.accumulate(ranked[::-1])[::-1].clip(max=1)
    return q


def ols(y, X, names):
    """OLS with t-tests; returns {name: (beta, se, p)}."""
    ok = ~np.isnan(y)
    y, X = y[ok], X[ok]
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ beta
    dof = max(len(y) - X.shape[1], 1)
    s2 = resid @ resid / dof
    cov = s2 * np.linalg.pinv(X.T @ X)
    se = np.sqrt(np.diag(cov))
    t = beta / se
    p = 2 * stats.t.sf(np.abs(t), dof)
    return {n: (beta[i], se[i], p[i]) for i, n in enumerate(names)}, resid


def robust_z(x, ref):
    med = np.nanmedian(ref)
    mad = np.nanmedian(np.abs(ref - med)) * 1.4826
    return (x - med) / (mad if mad > 0 else np.nanstd(ref))


def build(meas, meta, info, modules=None, variant="v1"):
    """variant: a key of VARIANTS (module file, eGFR-only columns, leave-one-out artifact scores)."""
    cfg = VARIANTS[variant]
    modules = modules or load_modules(variant)
    meta = meta[[c for c in meta.columns if not c.startswith("_")]].set_index("sample")
    samples = meta.index
    is_case = (meta.group == "case").to_numpy()

    # ---- stage 1: QC --------------------------------------------------------------------------
    flags = meas.pivot(index="sample", columns="assay", values="flag").loc[samples]
    conc = meas.pivot(index="sample", columns="assay", values="conc_pg_ml").loc[samples]
    quant_frac = flags.isin(["OK", ">ULOQ"]).mean()
    below_llod = (flags == "<LLOD").mean()
    kept = quant_frac[quant_frac >= MIN_QUANT].index.tolist()
    dropped = quant_frac[quant_frac < MIN_QUANT].sort_values()
    llod = info.set_index("assay").llod
    # below LLOD -> LLOD/2 for modelling (flag fraction is reported alongside every result)
    logc = np.log10(conc[kept].fillna(llod[kept] / 2))

    ctrl = ~is_case
    z = logc.apply(lambda col: robust_z(col.to_numpy(), col.to_numpy()[ctrl]))

    def score(module, leave_out=None):
        m = [a for a in modules[module]["members"] if a in kept and a != leave_out]
        return z[m].mean(axis=1)

    platelet = score("platelet_release")
    hemolysis = score("erythrocyte_lysis")
    artifacts = {}
    for name, s in (("platelet_release", platelet), ("erythrocyte_lysis", hemolysis)):
        hi = s > ARTIFACT_Z
        artifacts[name] = dict(
            flagged_samples=int(hi.sum()),
            flagged_by_group={g: int(hi[meta.group == g].sum()) for g in ("case", "control")},
            flagged_by_site={st: int(hi[meta.site == st].sum()) for st in sorted(meta.site.unique())},
            mean_score_by_group={g: round(float(s[meta.group == g].mean()), 2) for g in ("case", "control")},
            mean_score_by_site={st: round(float(s[meta.site == st].mean()), 2) for st in sorted(meta.site.unique())},
            score_vs_case_p=float(stats.mannwhitneyu(s[is_case], s[~is_case]).pvalue))

    # ---- covariate balance ----------------------------------------------------------------------
    balance = {}
    for c in ("age", "bmi", "egfr"):
        a, b = meta.loc[is_case, c], meta.loc[~is_case, c]
        balance[c] = dict(case_mean=round(a.mean(), 1), control_mean=round(b.mean(), 1),
                          p=float(stats.mannwhitneyu(a, b).pvalue))
    for c in ("sex", "site"):
        tab = pd.crosstab(meta.group, meta[c])
        balance[c] = dict(counts=tab.to_dict(), p=float(stats.chi2_contingency(tab)[1]))

    # ---- stage 2: per-assay models --------------------------------------------------------------
    X_un = np.column_stack([np.ones(len(meta)), is_case])
    cov = dict(case=is_case.astype(float), age=meta.age, female=(meta.sex == "F").astype(float),
               bmi=meta.bmi, egfr=meta.egfr, site_B=(meta.site == "B").astype(float),
               platelet_score=platelet, hemolysis_score=hemolysis)
    cov_names = ["intercept"] + list(cov)
    X_adj = np.column_stack([np.ones(len(meta))] + [np.asarray(v, float) for v in cov.values()])
    X_eg = np.column_stack([np.ones(len(meta)), is_case.astype(float), np.asarray(meta.egfr, float)])
    rows, resid = [], {}
    art_members = {"platelet_score": "platelet_release", "hemolysis_score": "erythrocyte_lysis"}
    for a in kept:
        y = logc[a].to_numpy()
        un, _ = ols(y, X_un, ["intercept", "case"])
        Xa = X_adj
        if cfg["loo"]:  # an artifact score must not contain the assay it adjusts
            for col, mod in art_members.items():
                if a in modules[mod]["members"]:
                    Xa = Xa.copy()
                    Xa[:, cov_names.index(col)] = np.asarray(score(mod, leave_out=a), float)
        ad, r = ols(y, Xa, cov_names)
        eg, _ = ols(y, X_eg, ["intercept", "case", "egfr"])
        resid[a] = r
        cov_p = {k: v[2] for k, v in ad.items() if k not in ("intercept", "case")}
        top_cov = min(cov_p, key=cov_p.get)
        rows.append(dict(assay=a, fc_unadj=10 ** un["case"][0], p_unadj=un["case"][2],
                         fc_adj=10 ** ad["case"][0], p_adj=ad["case"][2],
                         fc_egfr=10 ** eg["case"][0], p_egfr=eg["case"][2],
                         strongest_covariate=top_cov, strongest_covariate_p=cov_p[top_cov],
                         strongest_covariate_beta=ad[top_cov][0],
                         pct_below_llod=round(100 * below_llod[a], 1)))
    res = pd.DataFrame(rows)
    res["q_unadj"] = bh(res.p_unadj)
    res["q_adj"] = bh(res.p_adj)
    res["q_egfr"] = bh(res.p_egfr)
    res = res.sort_values("p_unadj").reset_index(drop=True)
    res["id"] = [f"P{i + 1:03d}" for i in range(len(res))]

    # ---- stage 3: modules ---------------------------------------------------------------------
    resid_df = pd.DataFrame(resid, index=samples)
    mod_rows = []
    for name, m in modules.items():
        mem = [a for a in m["members"] if a in kept]
        if len(mem) < 2:
            continue
        s = z[mem].mean(axis=1).to_numpy()
        un, _ = ols(s, X_un, ["intercept", "case"])
        ad, _ = ols(s, X_adj if name not in ("platelet_release", "erythrocyte_lysis") else
                    np.delete(X_adj, cov_names.index("platelet_score" if name == "platelet_release"
                                                     else "hemolysis_score"), axis=1),
                    cov_names if name not in ("platelet_release", "erythrocyte_lysis") else
                    [c for c in cov_names if c != ("platelet_score" if name == "platelet_release"
                                                   else "hemolysis_score")])
        sub = res.set_index("assay").loc[mem]
        sign = np.sign(np.log(sub.fc_adj))
        cc = resid_df[mem].corr().to_numpy()
        mod_rows.append(dict(
            module=name, kind=m["kind"], n_members=len(mem), members=mem,
            effect_unadj_z=round(un["case"][0], 3), p_unadj=un["case"][2],
            effect_adj_z=round(ad["case"][0], 3), p_adj=ad["case"][2],
            same_direction_frac=round(float(max((sign > 0).mean(), (sign < 0).mean())), 2),
            mean_residual_corr=round(float(cc[np.triu_indices(len(mem), 1)].mean()), 2),
            members_q_adj_lt_0_05=sub.index[sub.q_adj < 0.05].tolist()))
    mods = pd.DataFrame(mod_rows)
    mods["q_unadj"] = bh(mods.p_unadj)
    mods["q_adj"] = bh(mods.p_adj)
    mods = mods.sort_values("p_unadj").reset_index(drop=True)
    mods["id"] = [f"M{i + 1:02d}" for i in range(len(mods))]

    # ---- dominant axes (PCA on control-referenced z) ---------------------------------------------
    zc = z.fillna(0).to_numpy()
    zc = zc - zc.mean(0)
    u, sv, vt = np.linalg.svd(zc, full_matrices=False)
    var = sv ** 2 / (sv ** 2).sum()
    axes = []
    metadata_vars = dict(case=is_case.astype(float), age=meta.age.to_numpy(), bmi=meta.bmi.to_numpy(),
                         egfr=meta.egfr.to_numpy(), female=(meta.sex == "F").to_numpy().astype(float),
                         site_B=(meta.site == "B").to_numpy().astype(float),
                         platelet_score=platelet.to_numpy(), hemolysis_score=hemolysis.to_numpy())
    for k in range(5):
        pc = u[:, k] * sv[k]
        load = pd.Series(vt[k], index=kept)
        top = load.abs().sort_values(ascending=False).index[:8]
        corrs = {n: round(float(stats.spearmanr(pc, v).statistic), 2) for n, v in metadata_vars.items()}
        mod_corr = {}
        for name, m in modules.items():
            mem = [a for a in m["members"] if a in kept]
            if len(mem) >= 2:
                mod_corr[name] = round(float(stats.spearmanr(pc, z[mem].mean(axis=1)).statistic), 2)
        top_mods = dict(sorted(mod_corr.items(), key=lambda kv: -abs(kv[1]))[:3])
        axes.append(dict(id=f"AX{k + 1}", variance_explained=round(float(var[k]), 3),
                         top_loadings={a: round(float(load[a]), 2) for a in top},
                         metadata_spearman=corrs, best_matching_modules=top_mods))

    # ---- singletons -----------------------------------------------------------------------------
    sig_mods = mods[mods.q_adj < 0.05]
    covered = {a for mem in sig_mods.members for a in mem}
    singles = res[(res.q_adj < 0.05) & ~res.assay.isin(covered)]
    in_any = {a for m in modules.values() for a in m["members"]}

    # ---- packet ---------------------------------------------------------------------------------
    def fmt(r):
        d = dict(id=r.id, assay=r.assay, fc_unadj=round(r.fc_unadj, 3), q_unadj=float(f"{r.q_unadj:.2g}"),
                 fc_adj=round(r.fc_adj, 3), q_adj=float(f"{r.q_adj:.2g}"))
        if cfg["egfr"]:
            d.update(fc_adj_egfr_only=round(r.fc_egfr, 3), q_adj_egfr_only=float(f"{r.q_egfr:.2g}"))
        d.update(strongest_covariate=r.strongest_covariate,
                 strongest_covariate_p=float(f"{r.strongest_covariate_p:.2g}"),
                 pct_below_llod=r.pct_below_llod)
        return d

    packet = dict(
        design=dict(n_case=int(is_case.sum()), n_control=int((~is_case).sum()),
                    adjusted_model="log10(conc) ~ case + age + female + bmi + egfr + site_B + platelet_score + hemolysis_score",
                    censoring="values below LLOD set to LLOD/2 for modelling; pct_below_llod reported per assay",
                    module_scores="mean of member z-scores, z referenced to controls (median/MAD)",
                    **({} if not cfg["egfr"] else dict(egfr_only_model=cfg["egfr_note"]))),
        qc=dict(assays_tested=int(len(quant_frac)), assays_kept=len(kept),
                dropped_for_low_quantifiability={a: round(float(v), 2) for a, v in dropped.items()},
                preanalytical_scores=artifacts),
        covariate_balance=balance,
        axes=axes,
        modules=[dict(id=r.id, module=r.module, kind=r.kind, members=r.members,
                      effect_unadj_z=r.effect_unadj_z, q_unadj=float(f"{r.q_unadj:.2g}"),
                      effect_adj_z=r.effect_adj_z, q_adj=float(f"{r.q_adj:.2g}"),
                      same_direction_frac=r.same_direction_frac, mean_residual_corr=r.mean_residual_corr,
                      members_q_adj_lt_0_05=r.members_q_adj_lt_0_05) for r in mods.itertuples()],
        proteins_top30_unadjusted=[fmt(r) for r in res.head(30).itertuples()],
        proteins_q_adj_lt_0_10=[fmt(r) for r in res[res.q_adj < 0.10].sort_values("p_adj").itertuples()],
        singletons=[dict(id=r.id, assay=r.assay, fc_adj=round(r.fc_adj, 3), q_adj=float(f"{r.q_adj:.2g}"),
                         in_any_module=r.assay in in_any,
                         possible_technical_causes="single-assay effect: binding variant, cross-reactivity, one-plate issue")
                    for r in singles.itertuples()],
        module_file_notes={k: v["note"] for k, v in modules.items()},
    )
    return packet, res, mods


def naive_table(meas, meta, info):
    """Arm A input: what a typical results export looks like."""
    meta = meta[[c for c in meta.columns if not c.startswith("_")]].set_index("sample")
    conc = meas.pivot(index="sample", columns="assay", values="conc_pg_ml").loc[meta.index]
    flags = meas.pivot(index="sample", columns="assay", values="flag").loc[meta.index]
    llod = info.set_index("assay").llod
    is_case = (meta.group == "case").to_numpy()
    rows = []
    for a in conc.columns:
        x = conc[a].fillna(llod[a] / 2)
        mc, mk = x[is_case].median(), x[~is_case].median()
        p = stats.mannwhitneyu(x[is_case], x[~is_case]).pvalue
        rows.append(dict(assay=a, dilution=info.set_index("assay").dilution[a],
                         median_case_pg_ml=float(f"{mc:.3g}"), median_control_pg_ml=float(f"{mk:.3g}"),
                         ratio=round(mc / mk, 3), p_mannwhitney=p,
                         pct_below_llod=round(100 * (flags[a] == "<LLOD").mean(), 1)))
    t = pd.DataFrame(rows)
    t["q_bh"] = bh(t.p_mannwhitney)
    t = t.sort_values("p_mannwhitney")
    t["p_mannwhitney"] = t.p_mannwhitney.map(lambda v: float(f"{v:.2g}"))
    t["q_bh"] = t.q_bh.map(lambda v: float(f"{v:.2g}"))
    cohort = {}
    for c in ("age", "bmi", "egfr"):
        cohort[c] = {g: round(meta.loc[meta.group == g, c].mean(), 1) for g in ("case", "control")}
    for c in ("sex", "site"):
        cohort[c] = pd.crosstab(meta.group, meta[c]).to_dict()
    return t, cohort


if __name__ == "__main__":
    import json
    from sim import simulate
    m, meta, info = simulate("signal", 1)
    packet, res, mods = build(m, meta, info)
    print(mods[["id", "module", "effect_unadj_z", "q_unadj", "effect_adj_z", "q_adj", "same_direction_frac"]].to_string())
    print(res[["assay", "fc_unadj", "q_unadj", "fc_adj", "q_adj", "strongest_covariate"]].head(20).to_string())
    print(json.dumps(packet["axes"][:3], indent=1)[:2000])
    print(len(json.dumps(packet)), "chars")
