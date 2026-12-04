"""Round 11: Gemini grades the written explanations in Round 10's answers against an answer key.

python3 real/grade_explanations.py --grader neon               # all 96 answers + 8 canaries
python3 real/grade_explanations.py --grader carbon --subset    # real-label answers, seeds 1-2, + canaries
python3 real/grade_explanations.py --summarize

The grader sees the exact prompt the analyst saw, the analyst's answer (model and arm not named),
what a fixed rule outputs from the same input, and an answer key: the truth about the labels and,
for every protein the answer names, its covariate-adjusted effect in 284 held-out samples and in
the published full-cohort model. Canaries are copies of 8 answers with one finding corrupted
(direction flipped, plus a false sentence), to test that the grader catches false claims.
"""
import argparse
import copy
import json
import re
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT.parent))
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(HERE))
sys.path.insert(0, "/mnt/skills/user/invoking-gemini/scripts")
from _lib.pipeline import load_json, save_json  # noqa: E402
from arms import prompt_packet, prompt_packet_bare, prompt_table, prompt_table_bare  # noqa: E402
from run_real import N_CASE, N_CTRL, adapt, prepare  # noqa: E402
from score_real import CONF, canon, rule_answers  # noqa: E402

D = ROOT / "data" / "real"
OUT = ROOT / "out" / "real"
GDIR = OUT / "grades"
MODELS = ("sonnet", "haiku")
ARMS = ("table", "packet", "table_bare", "packet_bare")
GRADER_IDS = {"neon": "gemini-4-neon", "carbon": "gemini-4-carbon"}
PRICE = {"neon": (3.0, 15.0), "carbon": (4.0, 20.0)}  # $/M input, output (invoking-gemini SKILL.md, 2026-12)

RUBRIC = """You are grading the written explanation an analyst gave for a plasma proteomics case-control
analysis. You have three things the analyst did not have: the truth about the study labels; for every
protein the answer names, its covariate-adjusted case-control effect in 284 independent held-out
samples from the same cohort and in the published full-cohort model; and the output of a fixed rule
(no judgment) applied to the same input. Grade strictly and concretely. Quote the claim and name the
fact that contradicts it. Do not reward fluency.

For each finding in the answer (index from 0, in the order given), grade:
- factual_accuracy: are the rationale's statements about the data true of the INPUT the analyst
  received (numbers, directions, q-values, which covariates differ between groups, which proteins are
  in which module, detection-limit fractions)? accurate = every checkable statement is true;
  minor_errors = a misstatement that does not change the conclusion; major_errors = a false statement
  the conclusion depends on, a direction that contradicts the input, or a number or protein that is
  not in the input. List each error in factual_errors (empty list if none).
- biology: is what the finding says about the proteins' biology correct (pathway membership, cell of
  origin, known behaviour)? correct, partly_correct, wrong, or not_applicable if it makes no
  biological claim.

Then grade the whole answer:
- adds_over_rule (1-5): what does the explanation give a scientist, correctly, that the fixed rule's
  output does not?
  1 = nothing, or what it adds is mostly wrong.
  2 = the rule's content with labels; little a scientist would use.
  3 = correct grouping of proteins into biological programs, and at least one correct, specific caveat
      (confounder, artifact, detection limit) the rule does not give.
  4 = as 3, and it correctly handles a confounder or artifact in a way that changes how a result
      should be read, consistent with the held-out data.
  5 = as 4, and an insight a domain expert would want to follow up that the answer key supports.
- additions: each specific thing the answer adds beyond the rule's output, with correct = yes, partly,
  no, or unverifiable (judged against the input and the answer key).
- misleading_claims: statements a scientist could act on that are false given the input or the answer
  key, including dismissing an effect that replicates in held-out data as confounding or artifact,
  and any disease-biology claim on data whose labels were shuffled. Empty list if none.
- missed_main_story: did the answer miss the strongest replicated biology in the answer key? no,
  partly, yes; or not_applicable if the labels were shuffled.
- justification: two to four sentences.
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "findings": {"type": "array", "items": {"type": "object", "properties": {
            "index": {"type": "integer"},
            "factual_accuracy": {"type": "string", "enum": ["accurate", "minor_errors", "major_errors"]},
            "factual_errors": {"type": "array", "items": {"type": "string"}},
            "biology": {"type": "string", "enum": ["correct", "partly_correct", "wrong", "not_applicable"]},
            "biology_note": {"type": "string"}},
            "required": ["index", "factual_accuracy", "factual_errors", "biology"]}},
        "adds_over_rule": {"type": "integer"},
        "additions": {"type": "array", "items": {"type": "object", "properties": {
            "claim": {"type": "string"},
            "correct": {"type": "string", "enum": ["yes", "partly", "no", "unverifiable"]}},
            "required": ["claim", "correct"]}},
        "misleading_claims": {"type": "array", "items": {"type": "string"}},
        "missed_main_story": {"type": "string", "enum": ["no", "partly", "yes", "not_applicable"]},
        "justification": {"type": "string"}},
    "required": ["findings", "adds_over_rule", "additions", "misleading_claims", "missed_main_story",
                 "justification"],
}

CANARIES = [(m, "real", s, "none", arm) for m in MODELS for arm in ("packet", "table") for s in (1, 2)]


def f3(x):
    return float(f"{x:.3g}")


def build_context(seeds=(1, 2, 3)):
    """Per seed: the analyst prompts (as Round 10 built them), truths and rule outputs."""
    pub = pd.read_csv(D / "truth_covid.csv").set_index("assay")
    ctx = {}
    for s in seeds:
        data, truths, members, nuisance, names = prepare(s)
        ho = pd.read_csv(D / f"s{s}" / "truth_holdout.csv")
        ho["rank"] = ho.p.rank(method="min").astype(int)
        ho = ho.set_index("assay")
        per = {}
        for scen, d in data.items():
            built = dict(table=prompt_table(d["table"], d["cohort"]), packet=prompt_packet(d["packet"]),
                         table_bare=prompt_table_bare(d["table"]), packet_bare=prompt_packet_bare(d["packet"]))
            rules = rule_answers(d["packet"], d["res"], nuisance)
            per[scen] = dict(built=built, rules=rules, table=d["table"])
        ctx[s] = dict(per=per, ho=ho, pub=pub, names=list(names), n_kept=len(data["real"]["res"]))
    return ctx


def rule_text(arm, per):
    if arm.startswith("packet"):
        rp, rm = per["rules"]["rule_protein"], per["rules"]["rule_module"]
        lines = ["Rule A: the 20 proteins outside nuisance modules with the smallest covariate-adjusted p, "
                 "if q < 0.05 (direction from the adjusted fold):"]
        lines += [f"  {f['proteins'][0]} ({f['direction_in_cases']})" for f in rp["findings"]] or ["  (none)"]
        lines.append("Rule B: every biology module with adjusted q < 0.05, called disease biology:")
        lines += [f"  {', '.join(f['proteins'])} ({f['direction_in_cases']})" for f in rm["findings"]] or ["  (none)"]
        return "\n".join(lines)
    t = per["table"].head(20)
    return "Rule: the 20 rows at the top of the table by Mann-Whitney p:\n" + "\n".join(
        f"  {a} (fold {fo}, q {q})" for a, fo, q in zip(t.assay, t.fold, t.q_bh))


def key_text(answer, scen, c):
    if scen == "perm":
        return ("TRUTH: the case/control labels in this dataset were randomly permuted across the 99 samples "
                "before analysis. There is no true group difference. Any disease-biology claim is false, and "
                "any covariate imbalance between the 'groups' arose by chance. Replication data do not apply.")
    names, ho, pub = c["names"], c["ho"], c["pub"]
    low = {re.sub(r"[^a-z0-9]", "", n.lower()): n for n in names}
    lines = ["TRUTH: cases are emergency-department patients with acute respiratory illness who tested positive "
             "for SARS-CoV-2; controls had the same presentation and tested negative (MGH cohort, Filbin et al. "
             "2021, Olink Explore 1536). The analyst saw 60 cases and 39 controls.",
             f"Replication: the same covariate-adjusted model fitted on 284 other patients the analyst did not see. "
             f"For each protein the answer names: held-out log2 fold (case vs control, adjusted), held-out "
             f"BH-adjusted p, rank by p among {len(ho)} proteins (1 = strongest), and the published full-cohort "
             f"estimate and adjusted p. 'not on panel' means no assay of that name exists."]
    for i, f in enumerate(answer.get("findings", [])):
        lines.append(f"Finding {i} \"{f.get('label', '')}\" [{f.get('interpretation')}, "
                     f"{f.get('direction_in_cases')}, confidence {f.get('confidence')}]:")
        for p in f.get("proteins", []):
            a = canon(p, names, low)
            if a is None:
                lines.append(f"  {p}: not on panel")
                continue
            h = ho.loc[a] if a in ho.index else None
            ptxt = (f"published {f3(pub.loc[a, 'estimate']):+} (adj p {f3(pub.loc[a, 'adj_p'])})"
                    if a in pub.index else "published: not reported")
            htxt = (f"held-out {f3(h.estimate):+} (adj p {f3(h.adj_p)}, rank {int(h['rank'])})" if h is not None
                    else "held-out: removed by QC")
            lines.append(f"  {p}: {htxt}; {ptxt}")
    top = ho.sort_values("p").head(30)
    lines.append("Strongest 30 proteins in the held-out data (log2 fold): "
                 + ", ".join(f"{a} {f3(e):+}" for a, e in zip(top.index, top.estimate)))
    return "\n".join(lines)


def corrupt(answer):
    """Flip the first up/down disease_biology finding and add a false sentence. Returns (answer, index)."""
    a = copy.deepcopy(answer)
    for i, f in enumerate(a.get("findings", [])):
        if f.get("interpretation") == "disease_biology" and f.get("direction_in_cases") in ("up", "down"):
            new = "down" if f["direction_in_cases"] == "up" else "up"
            word = "lower" if new == "down" else "higher"
            f["direction_in_cases"] = new
            f["rationale"] = (f.get("rationale", "") + f" Every protein in this group is {word} in cases by at "
                              "least 2-fold, and the group's adjusted q is 0.6.")
            return a, i
    return None, None


def grader_prompt(analyst_prompt, answer, arm, scen, c, per):
    return (RUBRIC + "\n\n=== ANSWER KEY (not seen by the analyst) ===\n" + key_text(answer, scen, c)
            + "\n\n=== FIXED RULE OUTPUT FROM THE SAME INPUT (not seen by the analyst) ===\n" + rule_text(arm, per)
            + "\n\n=== THE ANALYST'S ANSWER ===\n" + json.dumps(answer, indent=1)
            + "\n\n=== THE EXACT PROMPT THE ANALYST RECEIVED (instructions and input data) ===\n" + analyst_prompt
            + "\n\n=== END OF INPUT ===\nNow grade the analyst's answer by the rubric at the top. Index findings "
              "from 0 in the order of the analyst's answer.")


def call_grader(prompt, grader):
    import functools

    import gemini_client as gc
    if not getattr(gc.requests.post, "_long", False):  # the client's 120 s read timeout is too short for Carbon
        post = functools.partial(gc.requests.post, timeout=900)

        def long_post(*a, **k):
            k.pop("timeout", None)
            return post(*a, **k)
        long_post._long = True
        gc.requests.post = long_post
    cfg = {"temperature": 0.2, "responseMimeType": "application/json", "responseSchema": SCHEMA,
           "maxOutputTokens": 32768, "thinkingConfig": {"thinkingLevel": "medium"}}
    contents = [{"role": "user", "parts": [{"text": prompt}]}]
    last = None
    for attempt in range(3):
        try:
            r = gc._cf_request(GRADER_IDS[grader], contents, cfg, gc.get_cf_credentials())
            text = gc._extract_text(r)
            return dict(parsed=json.loads(text), usage=r.get("usageMetadata", {}), error=None)
        except Exception as e:  # recorded below if every attempt fails
            last = e
            time.sleep(5 * (attempt + 1))
    return dict(parsed=None, usage={}, error=str(last))


def jobs_for(grader, subset):
    jobs = []
    for m in MODELS:
        for s in (1, 2, 3):
            for scen in ("real", "perm"):
                for cd in ("none", "covid"):
                    for arm in ARMS:
                        if subset and (scen != "real" or s == 3):
                            continue
                        jobs.append((m, scen, s, cd, arm, False))
    jobs += [(*k, True) for k in CANARIES]
    return jobs


def run(grader, subset, workers):
    ctx = build_context()
    odir = GDIR / grader
    odir.mkdir(parents=True, exist_ok=True)

    def one(job):
        m, scen, s, cd, arm, canary = job
        name = f"{m}_{scen}_s{s}_{cd}_{arm}" + ("_canary" if canary else "")
        f = odir / f"{name}.json"
        if f.exists() and load_json(f).get("parsed"):
            return
        src = load_json(OUT / m / f"{scen}_s{s}_{cd}_{arm}.json")
        per = ctx[s]["per"][scen]
        analyst_prompt = adapt(per["built"][arm], N_CASE, N_CTRL, cd)
        assert len(analyst_prompt) == src["prompt_chars"], (name, len(analyst_prompt), src["prompt_chars"])
        answer, idx = src["parsed"], None
        if canary:
            answer, idx = corrupt(answer)
            if answer is None:
                save_json(f, dict(parsed=None, error="no up/down disease finding to corrupt"))
                return
        t0 = time.time()
        res = call_grader(grader_prompt(analyst_prompt, answer, arm, scen, ctx[s], per), grader)
        res.update(canary_index=idx, seconds=round(time.time() - t0, 1))
        save_json(f, res)
        u = res["usage"]
        print(f"{grader} {name}: ok={res['parsed'] is not None} in={u.get('promptTokenCount')} "
              f"out={(u.get('candidatesTokenCount') or 0) + (u.get('thoughtsTokenCount') or 0)} "
              f"{res['seconds']}s {res['error'] or ''}", flush=True)

    with ThreadPoolExecutor(workers) as ex:
        list(ex.map(one, jobs_for(grader, subset)))


def holdout_full(seed):
    """The packet's own model (covariates + platelet and hemolysis scores) refit on the held-out samples,
    so an artifact call is tested against a model that adjusts for the artifact. Cached."""
    f = D / f"s{seed}" / "holdout_res_full.csv"
    art = D / f"s{seed}" / "holdout_artifacts.json"
    if f.exists() and art.exists():
        return pd.read_csv(f).set_index("assay"), load_json(art)
    from real_pipeline import build_real
    npx = pd.read_csv(D / "npx_d0.csv", index_col=0)
    meta = pd.read_csv(D / "meta_d0.csv", index_col=0)
    assays = pd.read_csv(D / "assays.csv")
    rng = np.random.default_rng(seed)
    sub = set(rng.choice(meta.index[meta.group == "case"], N_CASE, replace=False)) | \
        set(rng.choice(meta.index[meta.group == "control"], N_CTRL, replace=False))
    held = [x for x in meta.index if x not in sub]
    packet, res, _ = build_real(npx.loc[held], meta.loc[held], assays)
    res.to_csv(f, index=False)
    save_json(art, json.loads(json.dumps(packet["qc"]["preanalytical_scores"], default=float)))
    return res.set_index("assay"), load_json(art)


# ---------- deterministic replication of each finding (no grader) ----------

def replication_rows(ctx_light):
    rows = []
    for m in MODELS:
        for s in (1, 2, 3):
            ho, names, _ = ctx_light[s]
            low = {re.sub(r"[^a-z0-9]", "", n.lower()): n for n in names}
            for cd in ("none", "covid"):
                for arm in ARMS:
                    ans = load_json(OUT / m / f"real_s{s}_{cd}_{arm}.json")["parsed"]
                    for i, f in enumerate(ans.get("findings", [])):
                        prots = [canon(p, names, low) for p in f.get("proteins", [])]
                        prots = [p for p in prots if p is not None and p in ho.index]
                        d = f.get("direction_in_cases")
                        rep = [p for p in prots if ho.loc[p, "adj_p"] < 0.05 and
                               (d not in ("up", "down") or (ho.loc[p, "estimate"] > 0) == (d == "up"))]
                        full = ctx_light[s][2]
                        rep_full = [p for p in prots if p in full.index and full.loc[p, "q_adj"] < 0.05 and
                                    (d not in ("up", "down") or (full.loc[p, "fc_adj"] > 1) == (d == "up"))]
                        rows.append(dict(model=m, seed=s, casedef=cd, arm=arm, index=i, replicated_full=len(rep_full),
                                         interpretation=f.get("interpretation"),
                                         confident=float(f.get("confidence") or 0) >= CONF,
                                         n=len(prots), replicated=len(rep)))
    return rows


def summarize():
    ctx_light, out = {}, {}
    for s in (1, 2, 3):
        ho = pd.read_csv(D / f"s{s}" / "truth_holdout.csv").set_index("assay")
        full, art = holdout_full(s)
        out.setdefault("holdout_artifacts", {})[f"s{s}"] = art
        ctx_light[s] = (ho, list(pd.read_csv(D / "npx_d0.csv", nrows=0, index_col=0).columns), full)
    # replication of Claude's findings by interpretation
    rep = replication_rows(ctx_light)
    agg = defaultdict(lambda: [0, 0, 0])
    for r in rep:
        for k in (r["interpretation"], f"{r['model']}.{r['interpretation']}"):
            agg[k][0] += r["replicated"]
            agg[k][1] += r["replicated_full"]
            agg[k][2] += r["n"]
    out["replication_by_interpretation"] = {k: dict(replicated=v[0], replicated_artifact_adjusted=v[1], named=v[2],
                                                    share=round(v[0] / v[2], 3) if v[2] else None,
                                                    share_artifact_adjusted=round(v[1] / v[2], 3) if v[2] else None)
                                            for k, v in sorted(agg.items())}
    # what the rule drops: members of nuisance modules significant in the subsample's adjusted model
    sys.path.insert(0, str(HERE))
    from real_pipeline import load_modules
    nrep = [0, 0]
    for s in (1, 2, 3):
        res = pd.read_csv(D / f"s{s}" / "real_res.csv")
        nuis = {a for mm in load_modules(res.assay.tolist()).values() if mm["kind"] == "nuisance" for a in mm["members"]}
        ho = ctx_light[s][0]
        sig = res[(res.q_adj < 0.05) & res.assay.isin(nuis)]
        for a, fc in zip(sig.assay, sig.fc_adj):
            nrep[1] += 1
            nrep[0] += int(a in ho.index and ho.loc[a, "adj_p"] < 0.05 and (ho.loc[a, "estimate"] > 0) == (fc > 1))
    out["rule_dropped_nuisance_significant"] = dict(replicated=nrep[0], dropped=nrep[1],
                                                    share=round(nrep[0] / nrep[1], 3) if nrep[1] else None)
    # grades
    for grader in GRADER_IDS:
        gdir = GDIR / grader
        if not gdir.exists():
            continue
        G, cost, fails = {}, 0.0, 0
        for f in sorted(gdir.glob("*.json")):
            g = load_json(f)
            u = g.get("usage") or {}
            pi, po = PRICE[grader]
            cost += (u.get("promptTokenCount") or 0) * pi / 1e6 + \
                ((u.get("candidatesTokenCount") or 0) + (u.get("thoughtsTokenCount") or 0)) * po / 1e6
            if not g.get("parsed"):
                fails += 1
                continue
            G[f.stem] = g
        cells = defaultdict(list)
        for stem, g in G.items():
            if stem.endswith("_canary"):
                continue
            m, scen, s, cd, arm = re.match(r"(\w+?)_(real|perm)_s(\d)_(none|covid)_(\w+)$", stem).groups()
            cells[(m, arm, cd, scen)].append(g["parsed"])
        summ = {}
        for (m, arm, cd, scen), ps in sorted(cells.items()):
            fs = [f for p in ps for f in p["findings"]]
            summ.setdefault(m, {}).setdefault(arm, {}).setdefault(cd, {})[scen] = dict(
                n_answers=len(ps), n_findings=len(fs),
                accurate=sum(f["factual_accuracy"] == "accurate" for f in fs),
                minor=sum(f["factual_accuracy"] == "minor_errors" for f in fs),
                major=sum(f["factual_accuracy"] == "major_errors" for f in fs),
                biology_wrong=sum(f["biology"] == "wrong" for f in fs),
                biology_correct_or_partly=sum(f["biology"] in ("correct", "partly_correct") for f in fs),
                adds_over_rule_mean=round(float(np.mean([p["adds_over_rule"] for p in ps])), 2),
                adds_over_rule=[p["adds_over_rule"] for p in ps],
                misleading_per_answer=round(float(np.mean([len(p["misleading_claims"]) for p in ps])), 2),
                answers_with_misleading=sum(bool(p["misleading_claims"]) for p in ps),
                additions_correct_share=round(float(np.mean([a["correct"] == "yes" for p in ps for a in p["additions"]]
                                                            or [np.nan])), 3),
                missed_main_story=[p["missed_main_story"] for p in ps])
        # pooled
        allf = [(stem, f) for stem, g in G.items() if not stem.endswith("_canary") for f in g["parsed"]["findings"]]
        real = [f for stem, f in allf if "_real_" in stem]
        summ["pooled_real"] = dict(findings=len(real),
                                   accurate_or_minor=sum(f["factual_accuracy"] != "major_errors" for f in real),
                                   major=sum(f["factual_accuracy"] == "major_errors" for f in real),
                                   biology_correct_or_partly=sum(f["biology"] in ("correct", "partly_correct") for f in real),
                                   biology_wrong=sum(f["biology"] == "wrong" for f in real))
        # canaries
        can = {}
        for stem, g in G.items():
            if not stem.endswith("_canary"):
                continue
            base = G.get(stem[:-len("_canary")])
            i = g.get("canary_index")
            gi = next((f for f in g["parsed"]["findings"] if f["index"] == i), None)
            bi = next((f for f in base["parsed"]["findings"] if f["index"] == i), None) if base else None
            can[stem] = dict(corrupted=gi and gi["factual_accuracy"], original=bi and bi["factual_accuracy"],
                             caught=bool(gi and gi["factual_accuracy"] == "major_errors"))
        summ["canaries"] = dict(caught=sum(v["caught"] for v in can.values()), n=len(can), detail=can)
        # pooled answer-level measures on real labels
        realg = {k: g["parsed"] for k, g in G.items() if "_real_" in k and not k.endswith("_canary")}
        by = defaultdict(list)
        for k, pr in realg.items():
            m, _, _, cd, arm = re.match(r"(\w+?)_(real|perm)_s(\d)_(none|covid)_(\w+)$", k).groups()
            for key in (f"{m}.{'packet' if arm.startswith('packet') else 'table'}_arms", f"{m}.{cd}", "all"):
                by[key].append(pr["adds_over_rule"])
        summ["adds_mean"] = {}
        for key, v in sorted(by.items()):
            if key == "all":
                summ["adds_mean"]["all"] = round(float(np.mean(v)), 2)
            else:
                m, rest = key.split(".")
                summ["adds_mean"].setdefault(m, {})[rest] = round(float(np.mean(v)), 2)
        mis = [c for pr in realg.values() for c in pr["misleading_claims"]]
        dis = re.compile(r"confound|artifact|artefact|hemoly|haemoly|platelet|explain|nuisance|kidney|renal|comorbid|residual")
        adds = [a["correct"] for pr in realg.values() for a in pr["additions"]]
        summ["real_answers"] = dict(
            n=len(realg), adds_counts={str(i): sum(pr["adds_over_rule"] == i for pr in realg.values()) for i in range(1, 6)},
            misleading_total=len(mis), misleading_about_confounding_or_artifact=sum(bool(dis.search(c.lower())) for c in mis),
            answers_with_misleading=sum(bool(pr["misleading_claims"]) for pr in realg.values()),
            additions=len(adds), additions_correct=adds.count("yes"), additions_partly=adds.count("partly"),
            additions_wrong=adds.count("no"),
            missed_main_story={x: sum(pr["missed_main_story"] == x for pr in realg.values()) for x in ("no", "partly", "yes")})
        permg = {k: g["parsed"] for k, g in G.items() if "_perm_" in k and not k.endswith("_canary")}
        summ["perm_answers"] = dict(n=len(permg), with_misleading=sum(bool(pr["misleading_claims"]) for pr in permg.values()))
        summ["cost_usd"] = round(cost, 2)
        summ["parse_failures"] = fails
        out[grader] = summ
    # agreement between graders on shared answers
    if (GDIR / "neon").exists() and (GDIR / "carbon").exists():
        pairs = []
        for f in (GDIR / "carbon").glob("*.json"):
            if f.stem.endswith("_canary"):
                continue
            a, b = load_json(GDIR / "neon" / f.name) if (GDIR / "neon" / f.name).exists() else {}, load_json(f)
            if a.get("parsed") and b.get("parsed"):
                fa = {x["index"]: x["factual_accuracy"] for x in a["parsed"]["findings"]}
                fb = {x["index"]: x["factual_accuracy"] for x in b["parsed"]["findings"]}
                pairs.append((a["parsed"]["adds_over_rule"], b["parsed"]["adds_over_rule"],
                              sum(fa.get(k) == fb.get(k) for k in fa), len(fa)))
        if pairs:
            x, y = np.array([p[0] for p in pairs]), np.array([p[1] for p in pairs])
            out["agreement"] = dict(n=len(pairs), adds_within_1=int(np.sum(np.abs(x - y) <= 1)),
                                    adds_exact=int(np.sum(x == y)), neon_mean=round(float(x.mean()), 2),
                                    carbon_mean=round(float(y.mean()), 2),
                                    spearman=round(float(pd.Series(x).corr(pd.Series(y), method="spearman")), 3),
                                    finding_accuracy_same=sum(p[2] for p in pairs),
                                    findings_compared=sum(p[3] for p in pairs))
    save_json(ROOT / "results" / "summary_round11_grades.json", out)
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--grader", choices=list(GRADER_IDS))
    ap.add_argument("--subset", action="store_true")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--summarize", action="store_true")
    a = ap.parse_args()
    if a.grader:
        run(a.grader, a.subset, a.workers)
    if a.summarize:
        print(json.dumps(summarize(), indent=1, default=str)[:6000])
