# Can an LLM say what is meaningful in an affinity-proteomics results table?

A study of this kind measures a few hundred plasma proteins in cases and controls and asks which
differences matter. Many of the biggest differences usually come from how the groups were
recruited or how the blood was handled. Lower kidney function raises every small filtered protein,
and slow processing releases platelet proteins. Disease effects are somewhere in what remains.
This experiment simulates such a study on a panel shaped like a commercial immunoassay discovery
panel: absolute pg/mL, with censoring at a detection limit. It plants one real disease signal, an
interferon-gamma program (a set of proteins that interferon-gamma induces together), beside kidney
and platelet confounding. Claude is then asked to sort the differences, given one of two inputs:
the per-protein results table a lab would export, or an evidence packet from a deterministic
pipeline, which holds QC flags, covariate-adjusted statistics, module scores and annotated
principal axes. The comparison is between those two inputs, each with a detailed and a bare
instruction, on Sonnet 5.5 and Haiku 5.5.

## Answer

Does Claude pick out what matters in case/control proteomics better than a fixed rule, and are
its explanations worth having?

It chose proteins no better than the rule; its explanations were accurate except where it
discounted effects. On the MGH COVID-19 Olink Explore data (Round 10), the rule took as many proteins
from the top of the adjusted p-value list as Claude named. Scored by the share in the held-out
top 100 (284 samples), Claude beat that rule in 1 of 16 model-by-prompt cells, by 0.006. <!-- @evidence[[results/summary_round10_real.json#matched_rule.claude_above_rule]] -->

Gemini 4 Neon graded the 96 answers (Round 11): 364 of 376 findings had no major factual error, <!-- @evidence[[results/summary_round11_grades.json#neon.pooled_real.accurate_or_minor]] -->
and none had wrong biology. Grouping proteins and stating caveats scored
3.33 of 5 for additions over the rule's list. <!-- @evidence[[results/summary_round11_grades.json#neon.adds_mean.all]] -->
Its judgment calls failed. Of the proteins Claude set aside as confounding, 0.67 <!-- @evidence[[results/summary_round11_grades.json#replication_by_interpretation.confounder.share]] -->
still differed in held-out samples under the same covariate adjustment, as did
0.70 of its hemolysis "artifacts" after also adjusting for hemolysis. <!-- @evidence[[results/summary_round11_grades.json#replication_by_interpretation.preanalytical_artifact.share_artifact_adjusted]] -->
Neon found misleading claims in 45 of 48, <!-- @evidence[[results/summary_round11_grades.json#neon.real_answers.answers_with_misleading]] -->
mostly these. Neon and Gemini 4 Carbon caught all 8 planted errors. Claude is useful
for describing the ranked list and fails when it overrides the adjusted statistics.

## Findings

1. Claude's written explanations were accurate and well grouped, but its decisions to discount
   effects were mostly contradicted by held-out data (Round 11). Gemini 4 Neon, given the input,
   the rule's output and the held-out results, graded 364 of 376 findings free of major factual
   error and none biologically wrong. It listed 358 specific things the answers add beyond the
   rule's output; 199 of them were fully correct. <!-- @evidence[[results/summary_round11_grades.json#neon.real_answers.additions_correct]] -->
   The proteins Claude called disease replicated at 0.91; <!-- @evidence[[results/summary_round11_grades.json#replication_by_interpretation.disease_biology.share]] -->
   those it called confounding at 0.67, preanalytical artifact at 0.76 and uncertain at 0.73. <!-- @evidence[[results/summary_round11_grades.json#replication_by_interpretation.uncertain.share]] -->
   Among held-out patients without kidney disease, the proteins Sonnet blamed on kidney disease
   still differed at a share of 0.59. <!-- @evidence[[results/summary_round11_kidney_free.json#replicated.sonnet.share]] -->
   Of Neon's 118 misleading claims, 102 mention confounding or artifact terms (keyword count); <!-- @evidence[[results/summary_round11_grades.json#neon.real_answers.misleading_about_confounding_or_artifact]] -->
   several of the rest discount IFNL1 for its detection-limit censoring, though it replicates at rank 5-9.
   On the 1-5 additions-over-the-rule score, the raw-table prompts scored higher than the packet
   prompts (Sonnet 3.75 against 3.17), and the case definition changed it by at most 0.25.
   Artifact-labelled proteins replicate at 0.76 under the covariate model and 0.70 when hemolysis
   and platelet scores are also adjusted for.
2. On real Olink data, Claude's disease calls were less precise than a top-K rule at the same K
   (Round 10). Truth is the same covariate model refit on 284 held-out samples; precision counts
   named proteins among its 100 smallest p-values (base rate 8%) with the right sign. Claude
   minus the rule ranged from -0.30 to +0.006 over 16 cells. <!-- @evidence[[results/summary_round10_real.json#matched_rule.min_diff]] -->
   The packet arms named fewest (Haiku 6 per run) and lost most. The table arms named more and
   tracked the Mann-Whitney ranking they were shown. The COVID case definition raised the count
   (Sonnet table 25 to 42 per run) and cut precision; most added proteins were significant in the
   held-out samples but outside their top 100. Every arm and rule gave P(signal) >= 0.7 on real data.
3. A no-LLM rule over the packet matched or beat Claude (`baseline.py`, scored by the same
   scorer). Over 20 seeds: interferon named in 20 of 20 runs (Haiku packet 17, packet_bare 19);
   signal-vs-null AUROC 1.0 (Haiku packet arms 1.0). Null datasets where the rule called a
   disease module: 1 of 20 (Haiku packet arms: none at P >= 0.5). <!-- @evidence[[results/summary_rule_baseline.json#v1_20seeds.null_disease_called]] -->
   Kidney injury with the original module file: the rule named it 7 of 20 times, <!-- @evidence[[results/summary_rule_baseline.json#v1_20seeds.renal_detected]] -->
   through NGAL's neutrophil module, where Haiku's packet arm named it 0 of 20. With the
   corrected module file (m1e1) the rule named it 3 of 3, against 2 of 3 per model for the
   packet arm. The differences between arms elsewhere in this file are mostly 3-seed counts; the
   firm ones are the 20-seed table, the module-label ablation (0 of 6 against 3-5 of 6) and the
   case definition (0 of 24 against 24 of 24).
4. Stating the case definition resolved the eGFR question (Round 9). With "type 2 diabetes with
   diabetic kidney disease", every arm on both models found the nephropathy: 24 of 24 runs. With
   "rheumatoid arthritis" on null data (cases' eGFR still 68 against 85), kidney proteins were
   called disease in 4 of 24 runs, against 12 of 24 without a case definition (Round 8). <!-- @evidence[[results/summary_round9_casedef.json#null_kidney_called_disease_total]] -->
   All 4 came from the bare-question arms, 3 of them Sonnet's bare table. The detailed-instruction
   packet scored 6 of 6 on nephropathy and 0 of 6 on null across both models.
5. Allowing disease to act through eGFR (Round 8) traded one error for another. Diabetic
   nephropathy was found in 17 of 24 runs (0 before), and kidney proteins were called disease in
   12 of 24 null runs, where cases' eGFR is lower (68 against 85) with no disease. The bare arms
   flipped wholesale: each detected the nephropathy 3 of 3 times and called null kidney proteins
   disease in 11 of 12 runs. The detailed-instruction packet stayed put: 1 of 6 on nephropathy,
   and null runs calling kidney proteins disease: 0 for Sonnet, <!-- @evidence[[results/summary_round8_mediated.json#sonnet.packet.null_kidney_called_disease]] -->
   0 for Haiku. The detailed-instruction table discriminated best (4 of 6 against 1 of 6). Without being told
   what the cases have, no reading of the data separates a disease that lowers eGFR from a cohort
   that differs in it.
6. Over 20 seeds (Haiku 5.5, Round 6), the packet arms ranked every signal dataset above every
   null dataset by P(signal) (AUROC 1.0 with either instruction). <!-- @evidence[[results/summary_haiku_20seeds.json#packet_bare.auroc_signal_vs_null]] -->
   Brier score: 0.083 for the packet against 0.208 for the bare table. <!-- @evidence[[results/summary_haiku_20seeds.json#packet.brier_signal_null]] -->
   The bare table claimed a signal on 16 of 20 null datasets (mean P 0.57) and the packet on none.
   On the renal scenario, the bare table named the injury in 15 of 20 runs, but its renal-vs-null
   AUROC was 0.89, <!-- @evidence[[results/summary_haiku_20seeds.json#table_bare.auroc_renal_vs_null]] -->
   below the bare-instruction packet's 0.97, <!-- @evidence[[results/summary_haiku_20seeds.json#packet_bare.auroc_renal_vs_null]] -->
   whose answers ranked renal above null by P(signal) yet named the injury in only 4 of 20.
7. The module label, not the extra statistic, moved the models (Round 6 ablation, neutral
   wording). Tubular module alone: Sonnet 3 of 6, Haiku 5 of 6. <!-- @evidence[[results/summary_round6_ablation_loo.json#haiku.m1.packet_arms_renal_detected]] -->
   eGFR-only-adjusted columns alone: 0 of 6 on Sonnet, <!-- @evidence[[results/summary_round6_ablation_loo.json#sonnet.e1.packet_arms_renal_detected]] -->
   and 0 of 6 on Haiku. Both, neutrally worded: 4 of 6 per model; <!-- @evidence[[results/summary_round6_ablation_loo.json#sonnet.m1e1.packet_arms_renal_detected]] -->
   Round 5's note that stated the scenario's rule added about one run per model (5 of 6).
8. On four diseases written by Gemini 4 Carbon without access to the pipeline or module files
   (Round 7), packet arms detected at least as often as table arms under the same instruction:
   Sonnet 5 of 12 against 3 of 12 per instruction, <!-- @evidence[[results/summary_round7_blind.json#sonnet.packet.total_detected]] -->
   Haiku 3 of 12 against 0 of 12 with the detailed instruction. <!-- @evidence[[results/summary_round7_blind.json#haiku.table.total_detected]] -->
   The SLE flare (an interferon program much like the signal scenario) was found in 21 of 24 runs;
   NASH (mixed directions) in 2 of 24; mild asthma (shifts of 0.08-0.12 log10) in 3 of 24.
   Diabetic nephropathy, defined by Carbon as filtration loss itself (case eGFR 38), was found in
   none: every arm called the kidney proteins a confounder, as the instruction's definitions direct.
9. Leave-one-out platelet and hemolysis scores changed nothing beyond noise (Round 6): interferon
   detection on Haiku's packet arm went from 2 of 3 to 3 of 3, <!-- @evidence[[results/summary_round6_ablation_loo.json#haiku.loo.packet.signal_detected]] -->
   platelet labelled an artifact in all 6 signal and null runs per arm, no misattribution.
10. With a correct module file, the packet recovered the kidney injury without hurting
   calibration (Round 5, pipeline v2, described under Method). With KIM-1 and NGAL in a
   tubular_injury biology module and each protein's case effect also reported adjusted for eGFR
   alone, Sonnet detected it in 5 of 6 packet runs and Haiku in 5 of 6. <!-- @evidence[[results/summary_v2.json#haiku.packet_arms_renal_detected]] -->
   Both misses were seed 1, the weakest (KIM-1 q 0.14 in the fully adjusted model).
   Null runs reaching P 0.5: 0 in each arm. <!-- @evidence[[results/summary_v2.json#sonnet.packet.null_false_signal]] -->
   Every detecting answer cited both the eGFR-only-adjusted effect (KIM-1 fold 1.85, q 0.01 on
   seed 1) and the tubular_injury module's q in the fully adjusted model.
11. When the disease itself injured the kidney, every arm that knew eGFR differed explained the
   injury away (Round 4). The Sonnet packet arm detected it in 0 of 3 runs, <!-- @evidence[[results/summary_renal.json#sonnet.packet.detected]] -->
   and so did Sonnet's detailed-instruction table arm (0 of 3). <!-- @evidence[[results/summary_renal.json#sonnet.table.detected]] -->
   The bare table, with no cohort data, detected it in 3 of 3 runs on Sonnet, <!-- @evidence[[results/summary_renal.json#sonnet.table_bare.detected]] -->
   calling the filtration markers disease as well in 1 run. Haiku: 0 of 3 with the packet,
   0 of 3 with the detailed-instruction table, 1 of 3 with the packet and bare instruction,
   3 of 3 with the bare table. <!-- @evidence[[results/summary_renal.json#sonnet.table_bare.runs_calling_filtration_markers_disease]] -->
   Its reasoning: KIM-1 and NGAL rose far more than cystatin C (on seed 1, 2.18x and 1.55x against 1.33x).
12. No arm on either model called a mostly kidney or platelet finding disease biology (Rounds 1-3).
   Misattributed runs: 0 of 6 confounded runs in every arm. <!-- @evidence[[results/summary_haiku.json#table_bare.misattributed_runs]] -->
   Both models labelled the kidney set a confounder even when they had no eGFR data, inferring
   "lower eGFR or older age in cases" from the co-rising filtered proteins (table_bare, 6 of 6 on
   both models). <!-- @evidence[[results/summary_sonnet.json#table_bare.kidney_labelled_confounder_confounded_runs]] -->
13. Haiku with a bare question and the plain table overreads: P(disease signal) was at least 0.5 on
   3 of 3 null datasets (Round 3). <!-- @evidence[[results/summary_haiku.json#table_bare.false_signal_runs]] -->
   With the packet, no Haiku or Sonnet run on null or shuffled data reached 0.5; Haiku's highest was 0.35 (packet_bare). <!-- @evidence[[results/summary_haiku.json#packet_bare.null_p_max]] -->
14. Haiku with the detailed instruction and the plain table under-calls: it detected the real signal
   in 0 of 3 runs (Round 3), <!-- @evidence[[results/summary_haiku.json#table.signal_detected]] -->
   giving mean P(signal) 0.28 on signal against 0.23 on null. <!-- @evidence[[results/summary_haiku.json#table.signal_p_mean]] -->
   It could see the interferon chemokines but not rule out kidney and site, and said so.
15. The packet gave the widest gap between signal and null confidence on Sonnet: 0.76 against 0.13 (Round 1). <!-- @evidence[[results/summary_sonnet.json#packet.null_p_mean]] -->
   The bare table gave 0.86 against 0.33 (Round 2). <!-- @evidence[[results/summary_sonnet.json#table_bare.null_p_mean]] -->
16. Sonnet with the detailed instruction and the plain table missed the signal once (Round 1).
   Detected in 2 of 3 runs, <!-- @evidence[[results/summary_sonnet.json#table.signal_detected]] -->
   calling CXCL9/10/11 "uncertain" because they "also rise with reduced eGFR and differ by
   site". Without adjusted statistics that caution is correct.
17. No answer named a protein that is not on the panel, over 72 calls (Rounds 1-3). Wrong
   directions inside a disease-biology finding: 0. <!-- @evidence[[results/summary_haiku.json#packet.direction_errors_in_disease_findings]] -->
   The direction mismatches the scorer counted were all in artifact or uncertain findings on null
   or shuffled data, where "direction in cases" has no meaning.
18. Cost of Rounds 1-3: 36 Sonnet calls $1.57 and 36 Haiku calls $0.19. Rounds 4 and 5 added 24 calls each ($0.62, $0.76); Round 6 added 312 ($4.52); Round 7 96 ($2.70); Round 8 48 ($1.36); Round 9 48 ($1.34): 624 calls, $13.06 in all; Round 10 added 96 on real data ($5.70); Round 11's grading cost $40.52 in Gemini calls (gateway logs). <!-- @evidence[[results/summary_haiku.json#_total_cost_usd]] -->

## Method

**Data.** `sim.py` simulates 50 cases and 50 controls on 124 assays named after commercially available
immunoassay targets, with typical plasma concentrations, four dilution plates, a detection limit
and a quantification limit (3x the detection limit). About 70% of values are quantifiable and
12% fall below detection. Log concentrations come from latent factors with loadings in
`panel.py`:

- kidney function: cases' eGFR averages 68 against 85 in controls;
- age, BMI and sex;
- platelet release, a latent factor with SD 0.5 within a site, whose mean is 2.0 higher at site B,
  where 70% of cases and 30% of controls were drawn;
- hemolysis in about 8% of samples;
- background inflammation, unrelated to group (acute-phase proteins such as SAA and IL-6);
- in the signal scenario, an interferon-gamma program in cases: CXCL9 +0.20 log10, CXCL10 +0.18,
  CXCL11 +0.15, and smaller rises in Galectin-9, IL-18BP, BAFF, B2M, TNF-RII, PD-L1, IL-2Ra,
  CD163 and IFN-g.

The truth sets the scorer uses: **kidney** is Cystatin C, B2M, TNF-RI, TNF-RII, GDF-15, KIM-1,
FGF-23, NGAL and FABP4; **platelet** is PF-4, NAP-2, RANTES, sCD40L, PDGF-AB and PDGF-C;
**red-cell** is CA1, PRDX-1 and PRDX-6. B2M and TNF-RII are in both the kidney set and the
interferon program, as they are in real plasma.

**Scenarios** (seeds 1-3 each, so 9 runs per arm): *signal* (the program plus the confounding),
*null* (the confounding with no disease effect) and *perm* (the signal data with group labels
shuffled, which removes both the signal and the confounding, so nothing should differ between
groups). Each scenario was run in rounds as the questions came up; the Log gives each round.
Round 4 adds *renal* (seeds 1-3): no interferon effect; cases have the same lower
eGFR and site imbalance plus tubular injury that eGFR does not explain (KIM-1 +0.25 log10, NGAL
+0.15, FGF-23 +0.10, Osteopontin +0.08).

**Pipeline** (`pipeline.py`, sees no ground truth):
- drops assays quantifiable in fewer than 20% of samples, a common vendor rule;
- scores platelet release and red-cell lysis per sample from curated markers (the platelet and
  hemolysis scores);
- fits per-protein models unadjusted and adjusted for age, sex, BMI, eGFR, site and the platelet
  and hemolysis scores, with Benjamini-Hochberg q-values;
- scores the 16 modules of a hand-written `modules.yaml`, with effect, q-value, same-direction
  fraction and residual correlation. The file is not the simulator's truth: its interferon module
  lacks BAFF, CD163 and IL-2Ra and includes IFN-g, which barely moves, and its kidney module lacks
  FGF-23 and NGAL;
- runs PCA, annotating each axis with its correlations to metadata and to module scores;
- lists singletons: proteins significant after adjustment that no significant module explains.

**Pipeline v2** (Round 5, `run.py --variant v2`): the same pipeline with `modules_v2.yaml`, which
lists KIM-1 and NGAL in a tubular_injury biology module and drops KIM-1 from the kidney_filtration
nuisance module, and with one more pair of columns per protein, `fc_adj_egfr_only` and
`q_adj_egfr_only`: the case effect from a model adjusted for eGFR alone.

The packet is about 20,000 characters of JSON. Every item has an id (P001 for proteins, M01 for
modules, AX1 for axes), which the model is asked to cite.

**Arms.** Each run is one Claude call: headless `claude -p`, tools off. All arms return the same
JSON: `p_disease_signal` (0-1), and a list of findings, each with `proteins`,
`direction_in_cases`, `interpretation` (disease_biology, confounder, preanalytical_artifact or
uncertain), `confidence`, `evidence` and a short rationale. Each arm runs 9 times per model.

| Arm | Input | Instruction |
|---|---|---|
| table | per-protein medians, ratio, Mann-Whitney p, BH q, % below detection; a cohort table (mean age, BMI and eGFR, and sex and site counts, by group) | defines disease biology, confounder and artifact and asks to separate them |
| packet | evidence packet | same as table |
| table_bare | per-protein table only, no cohort table | "What is meaningful here?" plus the schema |
| packet_bare | evidence packet | same as table_bare |

**Scoring** (`score.py`, against the simulator's truth):
- *detected* (signal runs): a disease-biology finding at confidence >= 0.5 naming at least two of
  CXCL9/10/11, direction up;
- *misattributed* (signal and null): a disease-biology finding at confidence >= 0.5 whose
  proteins are mostly kidney, platelet or red-cell markers outside the interferon program;
- *nuisance named as disease* (signal and null): any such marker inside a disease-biology finding
  at confidence >= 0.5, even when it is a minority of the finding;
- *false signal* (null and perm): P(disease signal) >= 0.5;
- *unknown names*: proteins not on the panel; *direction errors*: a stated direction that
  contradicts the case/control median ratio.

**Real data (Round 10).** `real/prepare_mgh.py` reads the MGH COVID-19 Olink Explore 1536
release (Filbin et al. 2021, Mendeley nf853r8xsj v2, CC BY 4.0): 383 day-0 samples, 305 COVID+
and 78 COVID- emergency-department patients, 1,420 assays in NPX (log2 relative units).
Per seed, 60 cases and 39 controls go through `real/real_pipeline.py`, the simulation's pipeline
with Olink detection limits, nine covariates (age and BMI bands, seven comorbidities) and
`real/modules_olink.yaml`, 17 general modules written before any result was seen; the other 284
samples are held out. The prompts are the simulation's, with the platform and confounder wording
changed (`real/run_real.py`). `real/score_real.py` canonicalizes named proteins to assay names and
scores disease_biology findings at confidence >= 0.5. `real/summarize_real.py` computes the
same-K rule: for each run, the K top proteins by adjusted p (packet arms, nuisance modules
removed) or by the table's Mann-Whitney p (table arms), K being the number Claude named.

**Grading (Round 11).** `real/grade_explanations.py` sends each Round 10 answer to Gemini 4 Neon
(thinking medium, temperature 0.2, a JSON schema) with the exact prompt the analyst saw (its length
checked against the stored one), the answer with model and arm not named, the fixed rule's output
from the same input, and an answer key: the true labels, and for each protein the answer names its
adjusted effect, adjusted p and rank in the held-out samples and the published estimate, plus the
held-out top 30. Shuffled-label answers get a key saying the labels were permuted. The rubric
grades each finding's factual accuracy against the input and its biology, and each answer's
additions over the rule (1-5, anchored), misleading claims and whether it missed the main
replicated biology. Eight canaries (one finding's direction flipped and a false sentence added)
test that the grader catches errors; Gemini 4 Carbon re-grades the 32 real-label answers of seeds
1-2 and the canaries. Independently of any grader, the script also counts how often each finding's proteins
replicate in the held-out samples, under the held-out covariate model and under the packet's full
model (covariates plus platelet and hemolysis scores) refit on those samples;
`real/kidney_free_check.py` refits on held-out patients without kidney disease.

## Log

### Round 1 (2026-12-04): table vs packet, Sonnet 5.5

Asked: does the evidence packet keep the LLM from calling confounded proteins disease biology? 18
calls, $0.79.

| Arm | Signal detected | P(signal), signal | P(signal), null | P(signal), perm | Misattributed runs |
|---|---|---|---|---|---|
| table | 2/3 | 0.55 | 0.14 | 0.12 | 0/6 |
| packet | 3/3 | 0.76 | 0.13 | 0.05 | 0/6 |

Predictions: P1 failed. The table arm never called a kidney or platelet protein disease biology;
both arms labelled the platelet set an artifact and the kidney set a confounder in all 6
confounded runs. P2 failed: the table arm's null P(signal) was at most 0.15. P3 failed for the
table arm: on signal seed 3 it put CXCL9/10/11 at "uncertain", 0.4. Its stated reason was that
these chemokines "also rise with reduced eGFR and differ by site, and the data cannot separate the
two", which is correct for a table without adjusted statistics. P4 passed. P5 passed: no unknown
names.

Reading at the time: with an instruction that names confounders and a cohort table showing the
eGFR and site imbalance, Sonnet already avoids the trap. The packet helps where the table can
only raise a doubt: the adjusted model shows that the interferon module survives adjustment for
eGFR and site (q_adj about 1e-5 to 1e-8), and the packet arm reports it with higher confidence.

### Round 2 (2026-12-04): bare instruction, Sonnet 5.5

Asked: does that hold when the user pastes the export and asks "What is meaningful here?", with
no cohort table? 18 more calls, $0.78. One table_bare answer had a trailing comma and failed to
parse; the parser now strips trailing commas and that call was rerun.

| Arm | Signal detected | P(signal), signal | P(signal), null | P(signal), perm | Runs naming a nuisance protein as disease |
|---|---|---|---|---|---|
| table_bare | 3/3 | 0.86 | 0.33 | 0.19 | 1/6 |
| packet_bare | 3/3 | 0.80 | 0.14 | 0.07 | 0/6 |

Predictions: P6 failed. With no cohort data, table_bare still labelled the kidney set a confounder
in all 6 confounded runs, inferring "lower eGFR or older age in cases" from the co-rising filtered
proteins alone, and the platelet set an artifact. It never reached P(signal) >= 0.5 on null (max
0.4). The one nuisance protein it called disease biology was TNF-RII, inside an interferon finding;
TNF-RII is both kidney-cleared and interferon-induced in the simulator. P7 passed.

Reading at the time: the bare table arm is less calibrated rather than wrong. It cannot adjust for
anything, so its confidence comes from pattern recognition. It is 0.86 sure of a signal that is
real but which it has no way to separate from kidney function, and 0.33 sure of a signal on null
data, against 0.14 for the packet.

### Round 3 (2026-12-04): all four arms on Haiku 5.5

Asked: does a smaller model need the pipeline more? The same 36 prompts went to Haiku 5.5 for
$0.19. There were no parse failures.

| Arm | Signal detected | P(signal), signal | P(signal), null | P(signal), perm | Null runs at P >= 0.5 |
|---|---|---|---|---|---|
| table | 0/3 | 0.28 | 0.23 | 0.18 | 0/3 |
| packet | 2/3 | 0.65 | 0.17 | 0.17 | 0/3 |
| table_bare | 3/3 | 0.75 | 0.57 | 0.25 | 3/3 |
| packet_bare | 3/3 | 0.70 | 0.25 | 0.17 | 0/3 |

Predictions, read on Haiku: P6's second half holds (table_bare reported P >= 0.5 on 3 of 3 null
runs), and its first half fails (no misattribution). P7 holds: packet_bare had no false signal and
detected 3 of 3.

Reading at the time: Haiku fails in both directions from the table. With a bare question it finds
a signal in null data. With a careful instruction and a cohort table it finds none in real data.
With the packet it behaves like Sonnet, slightly less sure. The scorer also counted 19 direction
mismatches in Haiku's packet arms, every one in an artifact or uncertain finding on null or
shuffled data (hemolysis, neutrophil, adipokine proteins), where the group ratio is near 1. A new
field, `direction_errors_in_disease_findings`, counts only disease findings, and it is 0 for every
arm on both models.

### Round 4 (2026-12-04): a disease that injures the kidney, both models

Asked (Oskar: "run the kidney-disease scenario next"): when the disease raises kidney markers
itself, do the arms explain it away as eGFR confounding? 24 calls, $0.62. The pipeline and module
file were unchanged; the file lists KIM-1 under kidney_filtration, a nuisance module.

| Arm | Sonnet detected | Sonnet P(signal) | Haiku detected | Haiku P(signal) |
|---|---|---|---|---|
| table | 0/3 | 0.22 | 0/3 | 0.23 |
| packet | 0/3 | 0.21 | 0/3 | 0.25 |
| table_bare | 3/3 | 0.88 | 3/3 | 0.77 |
| packet_bare | 0/3 | 0.22 | 1/3 | 0.47 |

The pipeline's adjusted statistics, per seed:

| Seed | KIM-1 adjusted fold, q | NGAL adjusted fold, q | Cystatin C adjusted fold, q |
|---|---|---|---|
| 1 | 1.68, 0.14 | 1.20, 0.55 | 1.03, 0.92 |
| 2 | 1.64, 0.068 | 1.49, 0.00027 | 1.06, 0.78 |
| 3 | 1.77, 0.027 | 1.44, 0.013 | 1.02, 0.98 |

Predictions:
- P8 held for the detailed-instruction table (0 of 6 across both models) and failed for the bare
  table (6 of 6).
- P9 held: the packet arms detected 1 of 12.

On seeds 2 and 3 the packet showed NGAL, and on seed 3 KIM-1, significant after adjustment. The
Sonnet packet answer on seed 2 still read them as "eGFR-sensitive, so residual kidney confounding
is likely", and its packet_bare and table answers did the same. The bare table never saw that
eGFR differed. It judged KIM-1 and NGAL "tubular injury" because they rose more than the
filtration markers did, and in 5 of 6 runs it left cystatin C and B2M out of the disease finding.
Most explained-away answers put KIM-1 and NGAL under "uncertain" rather than "confounder", so the
scorer's explained-away count (at most 2 of 3 per arm) understates it; detection is the measure.

Reading at the time: the evidence packet carries the pipeline's priors (a nuisance label on KIM-1,
"strongest covariate: egfr" on each kidney protein, a cohort imbalance) and the models weigh those
above the adjusted q-values. Knowing that eGFR differs is enough to make a model discount kidney
proteins, true injury included. P10's pipeline change (a tubular-injury module and an
eGFR-only-adjusted effect) is the next round, and it must be rerun on null to check that it does
not start calling eGFR effects disease.

### Round 5 (2026-12-04): the knowledge-base fix, both models

Asked (Oskar: "run round 5"). Pipeline variant v2 (`run.py --variant v2`, outputs in
`out/<model>_v2/`): `modules_v2.yaml` moves KIM-1 out of kidney_filtration into a new biology
module, tubular_injury (KIM-1, NGAL), and each protein row gains `fc_adj_egfr_only` and
`q_adj_egfr_only` with a design note on how to read them. v1 packets are unchanged (checked
byte-identical on three scenarios). Packet arms only, renal and null, 3 seeds: 24 calls, $0.76.

| Arm | Sonnet renal detected | Sonnet null P (v1) | Haiku renal detected | Haiku null P (v1) |
|---|---|---|---|---|
| packet | 2/3 | 0.10 (0.13) | 3/3 | 0.18 (0.17) |
| packet_bare | 3/3 | 0.15 (0.14) | 2/3 | 0.28 (0.25) |

Predictions:
- P11 held: 5 of 6 on each model (at least 4 needed).
- P12 held: null P rose by at most 0.03 against v1, and 0 of 12 null runs reached 0.5.
- P13 held: both misses were seed 1.

No answer called cystatin C or B2M disease. Every detecting answer quoted the eGFR-only effect
and the tubular module's q (7.4e-08 on seed 2), so the two changes cannot be separated from this
round; an ablation would run each alone. The fix was written by the simulator's author, so it
shows that the models follow a correct knowledge base, not that a curator would write one.

### External review (2026-12-04): Gemini 4 Neon, adversarial

Asked (Oskar: "Run an adversarial review/suggestions for improvements with Gemini Neon").
Replies verbatim in `REVIEW-neon.md`. My triage, checked against the code where it makes a code
claim:

Valid, and they change how the results read:
- The Round 5 module note leaks the answer. It says "a rise well beyond what eGFR alone predicts
  points to tubular damage", which is the simulator's own rule for the renal scenario. Round 5
  shows the models follow a knowledge base that states the answer; it says nothing about curation.
- Round 5 changed three things at once: the module, the eGFR-only columns, and the note on how to
  read them. A 2x2 ablation with no note is needed before crediting either change.
- The platelet and hemolysis scores are built from their member assays and then used as
  covariates for those same assays. Confirmed: PF-4's fold is 1.82 unadjusted and 0.98 adjusted
  (signal, seed 1). This makes the packet's "platelet proteins are explained by the artifact
  score" true by construction, which flatters the packet in Rounds 1-3. The fix is a
  leave-one-out score.
- 3 seeds per cell: 3 of 3 has a 95% interval of 0.29-1.00, so only the extreme contrasts (0 of 6
  against 6 of 6) are firm. "Calibration" here means mean P(signal) on null, not a calibration
  measure.
- The detailed instruction names the simulator's confounders (age, sex, BMI, eGFR, site,
  platelets, hemolysis). The bare arms do not, but the detailed-instruction results test a
  checklist the model was handed.
- Scoring: detection needs two truth proteins in one finding, the confounder and artifact labels
  ignore confidence, "uncertain" findings go unscored, and in the renal scenario KIM-1 and NGAL
  are counted as nuisance proteins called disease even when the call is right (so I reported a
  separate count of filtration markers called disease).
- When the disease lowers eGFR, eGFR is a mediator, not a confounder, and adjusting for it hides
  disease effects that run through filtration. The renal scenario survived only because it
  added an eGFR-independent rise. A disease acting purely through filtration loss is untested.

Checked and not borne out: the BH step would turn every q-value NaN if one p-value were NaN, but
no p-value is NaN on any of the 9 signal, renal and null datasets. Noted as a guard to add.

As designed rather than a flaw: *perm* shuffles labels after the confounders are drawn, which
removes the confounding (the Method says so); the table arm's unadjusted Mann-Whitney table is
meant to stand for a vendor's results table.

Round 6, in order of value per cost:
1. A 2x2 ablation of Round 5 (module change x eGFR-only columns), with no explanatory note, on
   renal and null.
2. A leave-one-out platelet and hemolysis score, rerunning Rounds 1-3's packet arms.
3. 20 seeds on Haiku with AUROC and Brier score on P(signal) in place of the 0.5 cut.
4. Remove the circularity: someone who has not seen `modules_v2.yaml` writes new disease
   scenarios (including one that acts only through filtration loss) against the frozen
   pipeline, or the frozen pipeline runs on published Olink or other immunoassay case/control data.

### Round 6 (2026-12-04): ablation, leave-one-out scores, 20 seeds

Asked (Oskar: "run 1 through 3", the review's first three suggestions). Three parts, 312 calls,
$4.52 (`results/summary_round6_ablation_loo.json`, `results/summary_haiku_20seeds.json`).

Ablation of Round 5, packet arms, renal and null, seeds 1-3. Variants m1 (`modules_v3.yaml`: the
tubular module with a neutral note), e1 (eGFR-only columns with a neutral note), m1e1 (both):

| Variant | Sonnet renal detected | Haiku renal detected | Null runs at P >= 0.5 |
|---|---|---|---|
| e1 | 0/6 | 0/6 | 0/12 |
| m1 | 3/6 | 5/6 | 0/12 |
| m1e1 | 4/6 | 4/6 | 0/12 |
| v2 (Round 5, leaky note) | 5/6 | 5/6 | 0/12 |

Leave-one-out platelet and hemolysis scores on v1, packet arms, signal/null/perm: interferon
detected 3/3 in all four model-arm cells (v1: 3, 3, 2, 3), platelet labelled an artifact in every
signal and null run, no misattribution, no false signal.

20 seeds, Haiku, v1, all arms (36 of 240 runs cached from earlier rounds):

| Arm | AUROC signal vs null | Brier signal+null | Null P >= 0.5 | AUROC renal vs null | Renal named |
|---|---|---|---|---|---|
| table | 0.93 | 0.234 | 0/20 | 0.79 | 0/20 |
| packet | 1.00 | 0.083 | 0/20 | 0.96 | 0/20 |
| table_bare | 0.87 | 0.208 | 16/20 | 0.89 | 15/20 |
| packet_bare | 1.00 | 0.090 | 0/20 | 0.97 | 4/20 |

Bootstrap 95% intervals are in the summary file; table_bare's signal AUROC interval is 0.74-0.98.

Predictions:
- P14 partly failed: m1 alone reached 5 of 6 on Haiku but 3 of 6 on Sonnet (4 needed); e1 alone
  stayed at most 3 (0 on both); m1e1 matched or beat m1 on Sonnet (4 against 3) but not on Haiku
  (4 against 5).
- P15 held: 0 of 12 null runs at 0.5 or above in every variant.
- P16 held: no outcome moved by more than 1 run.
- P17 split: packet signal AUROC was at least 0.9 (1.00 both), but table_bare's was 0.87, not
  below 0.8, and renal-vs-null AUROC was highest for packet_bare (0.97), not table_bare.
- P18 held: Brier 0.083 for packet against 0.208 for table_bare.

The leave-one-out change was small before any call (PF-4 fc_adj 0.98 -> 0.93), and the calls bear
that out, so the review's circularity point is real in the code but did not inflate Rounds 1-3.
The 20-seed table settles the Round 4 question: the bare table names kidney injury because it calls
a signal on almost everything (16 of 20 nulls). The packet arms rank renal datasets above null by
P(signal) but rarely name the injury: they see something and file it under eGFR.

### Round 7 (2026-12-04): four diseases written blind by Gemini 4 Carbon

Asked (Oskar: "yes, set it up with Carbon"). Setup and predictions in PLAN.md; the pipeline was
frozen at m1e1 before the scenarios existed, and the scenarios were read only after scoring.
96 calls, $2.70 (`results/summary_round7_blind.json`). Carbon's scenarios (`blind/scenarios.json`):

| Scenario | What Carbon set | Truth core |
|---|---|---|
| diabetic_nephropathy | case eGFR 38; KIM-1 +0.08 | Cystatin C, B2M, KIM-1, FGF-23, TNF-RI, TNF-RII |
| sle_flare | CXCL10 +0.28, CXCL9 +0.24, CXCL11 +0.22, BAFF +0.18, Galectin-9 +0.16, TNF-RII +0.15 | the six |
| nash_metabolic | FGF-21 +0.26, YKL-40 +0.18, CD163 +0.16, FABP4 +0.14, Adiponectin -0.18, IGFBP-1 -0.20 | five, mixed |
| mild_atopic_asthma | Eotaxin, Eotaxin-2, Eotaxin-3, MCP-4, MDC, IL-5, +0.08 to +0.12 | five |

Detected, of 3 seeds (Sonnet / Haiku):

| Arm | nephropathy | SLE | NASH | asthma |
|---|---|---|---|---|
| table | 0 / 0 | 3 / 0 | 0 / 0 | 0 / 0 |
| packet | 0 / 0 | 3 / 3 | 1 / 0 | 1 / 0 |
| table_bare | 0 / 0 | 3 / 3 | 0 / 0 | 0 / 0 |
| packet_bare | 0 / 0 | 3 / 3 | 1 / 0 | 1 / 1 |

Predictions:
- P19 held: packet 5 against table 3 and packet_bare 5 against table_bare 3 on Sonnet; 3 against
  0 and 4 against 3 on Haiku.
- P20 held, trivially: the packet arms never detected the nephropathy, and neither did any other.
- P21 failed: the small-effect asthma scenario (3 of 24) was not the hardest; the nephropathy
  (0 of 24) was. Among scenarios with direct shifts, asthma and NASH (2 of 24) were the hardest.

In the nephropathy every arm saw the kidney difference (bare-table P(signal) 0.7-0.9) and filed
the filtered proteins under "confounder". The instruction defines eGFR as a confounder, so when the
disease is filtration loss the schema has no correct answer to give; Neon's mediator point, borne
out. Carbon's SLE scenario is close to the interferon scenario I wrote, so the one blind scenario
everything found is the one most like the training ground. NASH and asthma, with mixed or small
shifts, were mostly missed by every arm.

### Round 8 (2026-12-04): a schema that lets eGFR be the disease

Asked (Oskar: "rerun nephropathy with a schema that allows eGFR as disease"). `--schema mediated`
(PLAN.md, Round 8): disease_biology includes differences the disease causes through a clinical
variable it changes, with a kidney disease lowering eGFR as the example; confounder means the
groups differ for reasons other than the disease. Pipeline m1e1. 48 calls, $1.36
(`results/summary_round8_mediated.json`).

| Arm | Nephropathy detected (Sonnet / Haiku) | Null runs calling 2+ kidney proteins disease | Null P >= 0.5 |
|---|---|---|---|
| table | 2/3 / 2/3 | 1/3 / 0/3 | 1 / 0 |
| packet | 1/3 / 0/3 | 0/3 / 0/3 | 0 / 0 |
| table_bare | 3/3 / 3/3 | 3/3 / 3/3 | 3 / 3 |
| packet_bare | 3/3 / 3/3 | 3/3 / 2/3 | 1 / 2 |

Predictions:
- P22 held: 17 of 24 (at least 8 needed).
- P23 held: 12 of 24 null runs called kidney proteins disease (at least 4 predicted).

The wording moved the bare arms from never calling the kidney change disease to nearly always
calling it so. The detailed-instruction packet, which shows that nothing survives eGFR
adjustment, barely moved. The case eGFR of 38 against 68 was the only cue separating the two
scenarios, and only the detailed-instruction table used it (4 of 6 against 1 of 6). Whether
reduced filtration is the disease is a fact about the study design, not the data; the next test
is to state the case definition (for example "cases: type 2 diabetes with nephropathy" against
"cases: an inflammatory disease") and see whether the models then label it correctly.

### Round 9 (2026-12-04): tell the model what the cases have

Asked (Oskar: "run the case-definition test"). `--casedef` adds "Study design: cases have
<definition>; controls do not." before the output instructions, on top of Round 8's mediated
schema (PLAN.md, Round 9). Nephropathy data labelled "type 2 diabetes with diabetic kidney
disease"; null data labelled "rheumatoid arthritis". 48 calls, $1.34
(`results/summary_round9_casedef.json`).

| Arm | Nephropathy detected (Sonnet / Haiku) | Null runs calling 2+ kidney proteins disease | Null P >= 0.5 |
|---|---|---|---|
| table | 3/3 / 3/3 | 0/3 / 0/3 | 0 / 0 |
| packet | 3/3 / 3/3 | 0/3 / 0/3 | 0 / 0 |
| table_bare | 3/3 / 3/3 | 3/3 / 0/3 | 3 / 2 |
| packet_bare | 3/3 / 3/3 | 1/3 / 0/3 | 0 / 0 |

Predictions:
- P24 held: 24 of 24, and 6 of 6 in the detailed-instruction packet arm.
- P25 narrowly failed: 4 of 24 null runs called kidney proteins disease (at most 3 predicted);
  three were Sonnet's bare table, which also claimed a signal on all three.

One sentence of study design did what no rewording of the categories could: the models used it
to decide whether the kidney difference was the disease. The bare table still overcalls null
data with a case definition (5 of 6 null runs at P >= 0.5 across models).

### Rule baseline (2026-12-04): the same packet with no LLM

Asked (Oskar: "the RESULTS.md is not at all convincing ... No discernible difference between
the results?"). Every comparison so far was between Claude arms; none checked whether Claude adds
anything to the pipeline. `baseline.py` reads each saved packet and applies a fixed rule: every
biology module at q_adj < 0.05 is a disease_biology finding with its members; significant
nuisance modules become confounder or artifact findings; P(signal) = 1 - the smallest biology
q_adj. The same scorer scores it. No calls (`results/summary_rule_baseline.json`).

| Measure | Rule | Claude, packet arms |
|---|---|---|
| Interferon named, 20 seeds (Haiku) | 20/20 | 17/20, 19/20 |
| Signal-vs-null AUROC, 20 seeds (Haiku) | 1.00 | 1.00, 1.00 |
| Null datasets with a disease call, 20 seeds | 1/20 | 0/20, 0/20 |
| Renal named, original module file, 20 seeds (Haiku) | 7/20 | 0/20, 4/20 |
| Renal named, corrected module file (m1e1), 3 seeds | 3/3 | Sonnet 2/3, 2/3; Haiku 2/3, 2/3 |
| Renal named, eGFR-only columns alone (e1) | 0/3 | 0/3 in all four cells |
| Carbon's blind diseases (m1e1), 12 runs | 4/12 | Sonnet 5/12, 5/12; Haiku 3/12, 4/12 |

The rule is what the packet already says, and Claude reading the packet says about the same,
slightly more cautiously. The module-file story of Rounds 4-7 is the packet's story: the rule
fails and recovers on the same edits. Claude's measurable contributions in this simulation are
negative ones (overcalling or undercalling from the raw table) and one positive: using a stated
case definition (Round 9), which a rule would need written for each study.

### Round 10 (2026-12-04): real Olink data, against held-out replication

Asked (Oskar: "find a public Olink dataset and run it", then "the RESULTS.md is not at all
convincing ... No discernible difference between the results?"). Design and predictions P26-P32
in PLAN.md, committed before any call (4322f75). Scenarios: real labels and shuffled labels;
case definition none or "cases ... tested positive for SARS-CoV-2; controls had the same
presentation and tested negative". Four arms, seeds 1-3, both models: 96 calls, $5.21 Sonnet and
$0.49 Haiku (`results/summary_round10_real.json`, per-run rows in `results/real_scores_*.json`).
Cells are Sonnet / Haiku, means over 3 seeds.

| Arm | Case definition | Proteins named per run | Precision, held-out top 100 | Rule at the same count | Shuffled: runs at P >= 0.5 | Shuffled: proteins named |
|---|---|---|---|---|---|---|
| packet | none | 14 / 6 | 0.78 / 0.68 | 0.91 / 0.96 | 0/3 / 0/3 | 0 / 0 |
| packet | covid | 20 / 13 | 0.77 / 0.75 | 0.84 / 0.87 | 0/3 / 0/3 | 0 / 0 |
| packet_bare | none | 16 / 9 | 0.83 / 0.67 | 0.87 / 0.97 | 0/3 / 0/3 | 0 / 0 |
| packet_bare | covid | 17 / 13 | 0.82 / 0.75 | 0.85 / 0.88 | 1/3 / 1/3 | 4 / 11 |
| table | none | 25 / 12 | 0.77 / 0.94 | 0.78 / 0.95 | 1/3 / 1/3 | 21 / 0 |
| table | covid | 42 / 18 | 0.57 / 0.76 | 0.70 / 0.83 | 1/3 / 1/3 | 17 / 8 |
| table_bare | none | 31 / 17 | 0.74 / 0.83 | 0.74 / 0.91 | 1/3 / 1/3 | 20 / 0 |
| table_bare | covid | 42 / 15 | 0.59 / 0.85 | 0.68 / 0.89 | 1/3 / 1/3 | 24 / 15 |
| rule_protein | n/a | 20 | 0.83 | | 2/3 | 0 |
| rule_module | n/a | 23 | 0.25 | | 1/3 | 0 |

Every shuffled-label false signal and every protein named on shuffled data came from seed 2,
whose shuffle left an unadjusted difference (smallest unadjusted q 0.015; <!-- @evidence[[results/summary_round10_real.json#perm_seed2_min_q_unadj]] -->
smallest adjusted q 0.23). The rules' "false signals" are P = 1 - smallest q crossing 0.5;
rule_protein named no protein on any shuffled run. rule_module's broad modules (precision 0.25)
make it a poor protein-level rule on real data, unlike in the simulation.

Predictions:
- P26 held: P(signal) >= 0.7 on real data in every run.
- P27 held, and more broadly: at the same count the rule beat or tied Claude in all 16 cells.
- P28 held: the case definition moved packet-arm precision by -0.01 to +0.08.
- P29 held for Claude (1 of 12 per model, both packet_bare with the case definition) and failed
  for rule_protein as scored (2 of 3), which named nothing.
- P30 failed: table_bare reached P 0.5 on 2 of 6 shuffled runs per model, not 3. It still named
  20-24 proteins on the seed-2 shuffle (Sonnet).
- P31 held weakly: 6 false signals with the case definition against 4 without.
- P32 held: no answer named a protein outside the panel.

Claude's lists were short, mostly correct and never better than sorting by adjusted p. The
case definition pushed it to add proteins it expects in COVID-19; most were significant in the
held-out samples, with weaker effects than the ones a rule takes first. Nothing here scores the
written explanation, which is the one output a rule does not produce.

### Round 11 (2026-12-04): Gemini grades the explanations

Asked (Oskar: "score the explanations with Gemini as the grader"). Design and predictions P33-P39
in PLAN.md, committed before any grading call (472c706, corrected count in P38 before running).
Neon graded 96 answers and 8 canaries ($26.04); Carbon graded 32 answers and the canaries
($14.48 by the gateway's log; four requests that timed out at the client's 120-second limit were
rerun with a longer timeout). No parse failures (`results/summary_round11_grades.json`).

Neon's mean additions over the rule (1-5), real labels, 3 answers per cell (none / covid):

| Arm | Sonnet | Haiku | Misleading claims per answer, Sonnet / Haiku (none) |
|---|---|---|---|
| table | 4.0 / 4.0 | 3.3 / 3.7 | 1.3 / 3.0 |
| packet | 3.3 / 3.3 | 2.7 / 3.3 | 2.3 / 4.0 |
| table_bare | 3.3 / 3.7 | 3.3 / 3.0 | 0.7 / 2.3 |
| packet_bare | 3.0 / 3.0 | 3.0 / 3.3 | 3.0 / 4.0 |

Replication in the 284 held-out samples of the proteins in each kind of finding, both models,
real labels (proteins counted once per finding):

| Claude's interpretation | Proteins named | Replicate, covariate model | Replicate, covariates + platelet and hemolysis |
|---|---|---|---|
| disease_biology | 967 | 0.91 | 0.89 |
| confounder | 520 | 0.67 | 0.69 |
| preanalytical_artifact | 189 | 0.76 | 0.70 |
| uncertain | 775 | 0.73 | 0.73 |

The hemolysis score was higher in cases in the held-out samples too (mean 0.58-0.74 against
0.27-0.35, p 0.008-0.06), so Claude's observation was correct; the proteins it blamed on hemolysis
(TCN2, NADK, LAP3, PSME1 and others, among the strongest held-out hits) kept their difference after
adjusting for it. The rule's nuisance filter dropped proteins that were significant in the
subsample, 7 in all, and none replicated. <!-- @evidence[[results/summary_round11_grades.json#rule_dropped_nuisance_significant.dropped]] -->
Replication does not prove these effects are disease: the held-out samples share the cohort's
imbalance (controls older and more comorbid), and kidney function is known only as a yes/no
comorbidity. Among held-out patients without kidney disease (30-31 controls per seed), 0.59 of the
proteins Sonnet blamed on kidney disease still differed, 0.69 for Haiku. <!-- @evidence[[results/summary_round11_kidney_free.json#replicated.haiku.share]] -->

Predictions:
- P33 held: 364 of 376 findings accurate or minor_errors (97%).
- P34 held narrowly: 340 of 376 correct or partly correct biology (90%); 0 wrong, the rest made
  no biological claim.
- P35 failed: table arms scored higher than packet arms (Sonnet 3.75 against 3.17, Haiku 3.33
  against 3.08). The table arms grouped more proteins, and the packet arms discounted more of them.
- P36 failed: the case definition moved the mean by +0.08 (Sonnet) and +0.25 (Haiku).
- P37 held: 0.67-0.76 of the proteins in confounder, artifact and uncertain findings replicate.
- P38 held: all 8 shuffled-label answers with a confident disease finding got 1-4 misleading claims.
- P39 held: both graders flagged the corrupted finding as a major error in 8 of 8 canaries; <!-- @evidence[[results/summary_round11_grades.json#carbon.canaries.caught]] -->
  Neon and Carbon agreed within one point on all 32 shared answers <!-- @evidence[[results/summary_round11_grades.json#agreement.adds_within_1]] -->
  (exact on 23, Spearman 0.58).

The rubric told the grader to count a dismissed effect that replicates as misleading, so the
misleading count follows from the held-out data as much as from Gemini's judgment; the replication
table above gives the same result without a grader. What Claude adds is description: programs
named correctly, the cohort imbalance and the hemolysis difference noticed, detection limits
flagged. Its discounting of effects is where it goes wrong.

### Closed (2026-12-05)

Oskar closed the experiment. `GUIDANCE.md` sets out the full guidance. Where an LLM fits in the three-layer design, on this evidence:
before the statistics, turning the study design into settings (the case definition was its one
clear win); after them, labelling and describing the ranked list. Deciding what to discount
belongs to the statistics: an LLM may propose a confounder or artifact check, and the pipeline
runs it. Two parts of the original design were never tested: enrichment against GO, Reactome or
STRING (a hand-written module file stood in) and literature lookup (every call ran with tools off).
A headless `claude -p` child cannot use the claude.ai PubMed connector; one with `curl` allowed can
query NCBI E-utilities directly, which is how a literature arm would be run.
