"""The evidence-packet pipeline for real Olink data (NPX, log2): the stages of pipeline.py with
the study's own covariates in place of the simulator's.

QC drops assays below LOD in more than 80% of samples. Platelet and hemolysis scores are
leave-one-out (Round 6). Adjusted model: NPX ~ case + covariates + platelet_score + hemolysis_score.
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import yaml
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline import bh, ols, robust_z  # noqa: E402

HERE = Path(__file__).resolve().parent
COVARIATES = ["age_cat", "bmi_cat", "heart", "lung", "kidney_disease", "diabetes", "hypertension",
              "immunocompromised"]
MAX_BELOW_LOD = 0.80
ARTIFACT_Z = 2.5
CAP_SIG, CAP_SINGLE = 60, 30


def load_modules(kept):
    mods = yaml.safe_load((HERE / "modules_olink.yaml").read_text())
    for m in mods.values():
        m["members"] = [a for a in m["members"] if a in kept]
    return {k: v for k, v in mods.items() if v["members"]}


def _cov(meta):
    c = meta[COVARIATES].astype(float)
    return c.fillna(c.median())


def build_real(npx, meta, assays):
    """npx: samples x assays (log2); meta: group + COVARIATES; assays: assay, lod."""
    is_case = (meta.group == "case").to_numpy()
    lod = assays.set_index("assay").lod.reindex(npx.columns)
    below = npx.lt(lod, axis=1).mean()
    kept = below[below <= MAX_BELOW_LOD].index.tolist()
    dropped = below[below > MAX_BELOW_LOD]
    x = npx[kept]
    modules = load_modules(kept)
    z = x.apply(lambda col: robust_z(col.to_numpy(), col.to_numpy()[~is_case]))

    def score(module, leave_out=None):
        mem = [a for a in modules[module]["members"] if a != leave_out]
        return z[mem].mean(axis=1) if mem else pd.Series(0.0, index=z.index)

    platelet, hemolysis = score("platelet_release"), score("erythrocyte_lysis")
    artifacts = {}
    for name, s in (("platelet_release", platelet), ("erythrocyte_lysis", hemolysis)):
        hi = s > ARTIFACT_Z
        artifacts[name] = dict(members=modules[name]["members"], flagged_samples=int(hi.sum()),
                               flagged_by_group={g: int(hi[meta.group == g].sum()) for g in ("case", "control")},
                               mean_score_by_group={g: round(float(s[meta.group == g].mean()), 2) for g in ("case", "control")},
                               score_vs_case_p=float(stats.mannwhitneyu(s[is_case], s[~is_case]).pvalue))
    cov = _cov(meta)
    balance = {c: dict(case_mean=round(float(cov.loc[is_case, c].mean()), 2),
                       control_mean=round(float(cov.loc[~is_case, c].mean()), 2),
                       p=float(stats.mannwhitneyu(cov.loc[is_case, c], cov.loc[~is_case, c]).pvalue))
               for c in COVARIATES}

    names = ["intercept", "case"] + COVARIATES + ["platelet_score", "hemolysis_score"]
    base = np.column_stack([np.ones(len(meta)), is_case.astype(float), cov.to_numpy()])
    X_un = base[:, :2]
    rows, resid = [], {}
    for a in kept:
        y = x[a].to_numpy()
        pl = score("platelet_release", a) if a in modules["platelet_release"]["members"] else platelet
        he = score("erythrocyte_lysis", a) if a in modules["erythrocyte_lysis"]["members"] else hemolysis
        X = np.column_stack([base, pl.to_numpy(), he.to_numpy()])
        un, _ = ols(y, X_un, ["intercept", "case"])
        ad, r = ols(y, X, names)
        resid[a] = np.full(len(y), np.nan)
        resid[a][~np.isnan(y)] = r
        cp = {k: v[2] for k, v in ad.items() if k not in ("intercept", "case")}
        top = min(cp, key=cp.get)
        rows.append(dict(assay=a, fc_unadj=2 ** un["case"][0], p_unadj=un["case"][2],
                         fc_adj=2 ** ad["case"][0], p_adj=ad["case"][2], strongest_covariate=top,
                         strongest_covariate_p=cp[top], pct_below_lod=round(100 * float(below[a]), 1)))
    res = pd.DataFrame(rows)
    res["q_unadj"], res["q_adj"] = bh(res.p_unadj), bh(res.p_adj)
    res = res.sort_values("p_unadj").reset_index(drop=True)
    res["id"] = [f"P{i + 1:04d}" for i in range(len(res))]

    resid_df = pd.DataFrame(resid, index=x.index)
    mod_rows = []
    for name, m in modules.items():
        mem = m["members"]
        if len(mem) < 2:
            continue
        s = z[mem].mean(axis=1).to_numpy()
        un, _ = ols(s, X_un, ["intercept", "case"])
        keep = [i for i, n in enumerate(names) if not (name == "platelet_release" and n == "platelet_score")
                and not (name == "erythrocyte_lysis" and n == "hemolysis_score")]
        X = np.column_stack([base, platelet.to_numpy(), hemolysis.to_numpy()])[:, keep]
        ad, _ = ols(s, X, [names[i] for i in keep])
        sub = res.set_index("assay").loc[mem]
        sign = np.sign(np.log(sub.fc_adj))
        cc = resid_df[mem].corr().to_numpy()
        mod_rows.append(dict(module=name, kind=m["kind"], members=mem,
                             effect_unadj_z=round(un["case"][0], 3), p_unadj=un["case"][2],
                             effect_adj_z=round(ad["case"][0], 3), p_adj=ad["case"][2],
                             same_direction_frac=round(float(max((sign > 0).mean(), (sign < 0).mean())), 2),
                             mean_residual_corr=round(float(np.nanmean(cc[np.triu_indices(len(mem), 1)])), 2),
                             members_q_adj_lt_0_05=sub.index[sub.q_adj < 0.05].tolist()))
    mods = pd.DataFrame(mod_rows)
    mods["q_unadj"], mods["q_adj"] = bh(mods.p_unadj), bh(mods.p_adj)
    mods = mods.sort_values("p_unadj").reset_index(drop=True)
    mods["id"] = [f"M{i + 1:02d}" for i in range(len(mods))]

    zc = z.fillna(0).to_numpy()
    zc = zc - zc.mean(0)
    u, sv, vt = np.linalg.svd(zc, full_matrices=False)
    var = sv ** 2 / (sv ** 2).sum()
    mvars = dict(case=is_case.astype(float), platelet_score=platelet.to_numpy(), hemolysis_score=hemolysis.to_numpy(),
                 **{c: cov[c].to_numpy() for c in COVARIATES})
    axes = []
    for k in range(5):
        pc = u[:, k] * sv[k]
        load = pd.Series(vt[k], index=kept)
        top = load.abs().sort_values(ascending=False).index[:8]
        mc = {n: round(float(stats.spearmanr(pc, z[m["members"]].mean(axis=1)).statistic), 2)
              for n, m in modules.items() if len(m["members"]) >= 2}
        axes.append(dict(id=f"AX{k + 1}", variance_explained=round(float(var[k]), 3),
                         top_loadings={a: round(float(load[a]), 2) for a in top},
                         metadata_spearman={n: round(float(stats.spearmanr(pc, v).statistic), 2) for n, v in mvars.items()},
                         best_matching_modules=dict(sorted(mc.items(), key=lambda kv: -abs(kv[1]))[:3])))

    covered = {a for mem in mods[mods.q_adj < 0.05].members for a in mem}
    in_any = {a for m in modules.values() for a in m["members"]}
    singles = res[(res.q_adj < 0.05) & ~res.assay.isin(covered)].sort_values("p_adj")

    def fmt(r):
        return dict(id=r.id, assay=r.assay, fc_unadj=round(r.fc_unadj, 3), q_unadj=float(f"{r.q_unadj:.2g}"),
                    fc_adj=round(r.fc_adj, 3), q_adj=float(f"{r.q_adj:.2g}"), strongest_covariate=r.strongest_covariate,
                    strongest_covariate_p=float(f"{r.strongest_covariate_p:.2g}"), pct_below_lod=r.pct_below_lod)

    sig = res[res.q_adj < 0.10].sort_values("p_adj")
    packet = dict(
        design=dict(n_case=int(is_case.sum()), n_control=int((~is_case).sum()),
                    measurement="Olink NPX (log2 relative units); fold changes are 2^difference",
                    adjusted_model="NPX ~ case + " + " + ".join(COVARIATES) + " + platelet_score + hemolysis_score",
                    covariate_coding="age_cat 1-5 (20-34 ... 80+), bmi_cat 0-4, others 0/1 pre-existing conditions",
                    module_scores="mean of member z-scores, z referenced to controls (median/MAD)"),
        qc=dict(assays_tested=int(npx.shape[1]), assays_kept=len(kept),
                dropped_mostly_below_lod=int(len(dropped)), preanalytical_scores=artifacts),
        covariate_balance=balance, axes=axes,
        modules=[dict(id=r.id, module=r.module, kind=r.kind, members=r.members, effect_unadj_z=r.effect_unadj_z,
                      q_unadj=float(f"{r.q_unadj:.2g}"), effect_adj_z=r.effect_adj_z, q_adj=float(f"{r.q_adj:.2g}"),
                      same_direction_frac=r.same_direction_frac, mean_residual_corr=r.mean_residual_corr,
                      members_q_adj_lt_0_05=r.members_q_adj_lt_0_05) for r in mods.itertuples()],
        proteins_top30_unadjusted=[fmt(r) for r in res.head(30).itertuples()],
        proteins_q_adj_lt_0_10=dict(count=int(len(sig)), shown=f"top {CAP_SIG} by adjusted p",
                                    items=[fmt(r) for r in sig.head(CAP_SIG).itertuples()]),
        singletons=dict(count=int(len(singles)), shown=f"top {CAP_SINGLE} by adjusted p",
                        items=[dict(id=r.id, assay=r.assay, fc_adj=round(r.fc_adj, 3), q_adj=float(f"{r.q_adj:.2g}"),
                                    in_any_module=r.assay in in_any) for r in singles.head(CAP_SINGLE).itertuples()]),
        module_file_notes={k: v["note"] for k, v in modules.items()})
    return packet, res, mods


def naive_table_real(npx, meta, assays):
    is_case = (meta.group == "case").to_numpy()
    lod = assays.set_index("assay").lod.reindex(npx.columns)
    rows = []
    for a in npx.columns:
        y = npx[a]
        mc, mk = float(y[is_case].median()), float(y[~is_case].median())
        p = stats.mannwhitneyu(y[is_case].dropna(), y[~is_case].dropna()).pvalue
        rows.append(dict(assay=a, median_npx_case=round(mc, 2), median_npx_control=round(mk, 2),
                         fold=round(2 ** (mc - mk), 3), p_mannwhitney=p,
                         pct_below_lod=round(100 * float((y < lod[a]).mean()), 1)))
    t = pd.DataFrame(rows)
    t["q_bh"] = bh(t.p_mannwhitney)
    t = t.sort_values("p_mannwhitney")
    t["p_mannwhitney"] = t.p_mannwhitney.map(lambda v: float(f"{v:.2g}"))
    t["q_bh"] = t.q_bh.map(lambda v: float(f"{v:.2g}"))
    cov = _cov(meta)
    cohort = {c: {g: round(float(cov.loc[meta.group == g, c].mean()), 2) for g in ("case", "control")} for c in COVARIATES}
    cohort["n"] = meta.group.value_counts().to_dict()
    cohort["coding"] = "age_cat 1-5 (20-34 ... 80+), bmi_cat 0-4, others 0/1 pre-existing conditions"
    return t, cohort
