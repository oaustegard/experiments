# Can an LLM say what is meaningful in an affinity-proteomics results table?

A study of this kind measures a few hundred plasma proteins in cases and controls and asks which
differences matter. Many of the biggest differences usually come from how the groups were
recruited or how the blood was handled. Lower kidney function raises every small filtered protein,
and slow processing releases platelet proteins. Disease effects are somewhere in what remains.
This experiment simulates such a study on a panel shaped like ProteinXI from Meso Scale Diagnostics
(MSD): absolute pg/mL, with censoring at a detection limit. It plants one real disease signal, an
interferon-gamma program (a set of proteins that interferon-gamma induces together), beside kidney
and platelet confounding. Claude is then asked to sort the differences, given one of two inputs:
the per-protein results table a lab would export, or an evidence packet from a deterministic
pipeline, which holds QC flags, covariate-adjusted statistics, module scores and annotated
principal axes. The comparison is between those two inputs, each with a detailed and a bare
instruction, on Sonnet 5.5 and Haiku 5.5.

## Answer

With kidney and platelet confounding in simulated case/control data, does Claude separate disease
from confounding better from a pipeline's evidence packet than from the results table?

It depends on the packet's module file (which proteins belong to which process). With an
interferon disease signal, neither Sonnet 5.5 nor Haiku 5.5 called confounders disease,
and the packet curbed overcalling: Haiku given the bare table claimed a signal on all 3 null
datasets (mean P = 0.57), <!-- @evidence[[results/summary_haiku.json#table_bare.null_p_mean]] -->
against 0.25 with the packet. <!-- @evidence[[results/summary_haiku.json#packet_bare.null_p_mean]] -->

When the disease injured the kidney and the module file listed KIM-1 as a filtration nuisance,
Sonnet given the packet detected it in 0 of 3 seeds, <!-- @evidence[[results/summary_renal.json#sonnet.packet.detected]] -->
even with NGAL at adjusted q = 0.00027 on seed 2. <!-- @evidence[[results/summary_renal.json#adjusted_stats.s2.NGAL-LCN2.q_adj]] -->
The bare table, which did not show that eGFR differed, found it in 3 of 3 seeds on each model. <!-- @evidence[[results/summary_renal.json#haiku.table_bare.detected]] -->
With KIM-1 and NGAL listed as tubular injury and each effect also adjusted for eGFR alone, each
model detected it in 5 of 6 packet runs (2 arms x 3 seeds), <!-- @evidence[[results/summary_v2.json#sonnet.packet_arms_renal_detected]] -->
with no false signal on null.

The LLM defers to the module file. The corrected file's note states the
simulator's rule: this shows deference, not good curation.

## Findings

1. With a correct module file, the packet recovered the kidney injury without hurting
   calibration (Round 5, pipeline v2, described under Method). With KIM-1 and NGAL in a
   tubular_injury biology module and each protein's case effect also reported adjusted for eGFR
   alone, Sonnet detected it in 5 of 6 packet runs and Haiku in 5 of 6. <!-- @evidence[[results/summary_v2.json#haiku.packet_arms_renal_detected]] -->
   Both misses were seed 1, the weakest (KIM-1 q 0.14 in the fully adjusted model).
   Null runs reaching P 0.5: 0 in each arm. <!-- @evidence[[results/summary_v2.json#sonnet.packet.null_false_signal]] -->
   Every detecting answer cited both the eGFR-only-adjusted effect (KIM-1 fold 1.85, q 0.01 on
   seed 1) and the tubular_injury module's q in the fully adjusted model.
2. When the disease itself injured the kidney, every arm that knew eGFR differed explained the
   injury away (Round 4). The Sonnet packet arm detected it in 0 of 3 runs, <!-- @evidence[[results/summary_renal.json#sonnet.packet.detected]] -->
   and so did Sonnet's detailed-instruction table arm (0 of 3). <!-- @evidence[[results/summary_renal.json#sonnet.table.detected]] -->
   The bare table, with no cohort data, detected it in 3 of 3 runs on Sonnet, <!-- @evidence[[results/summary_renal.json#sonnet.table_bare.detected]] -->
   calling the filtration markers disease as well in 1 run. Haiku: 0 of 3 with the packet,
   0 of 3 with the detailed-instruction table, 1 of 3 with the packet and bare instruction,
   3 of 3 with the bare table. <!-- @evidence[[results/summary_renal.json#sonnet.table_bare.runs_calling_filtration_markers_disease]] -->
   Its reasoning: KIM-1 and NGAL rose far more than cystatin C (on seed 1, 2.18x and 1.55x against 1.33x).
3. No arm on either model called a mostly kidney or platelet finding disease biology (Rounds 1-3).
   Misattributed runs: 0 of 6 confounded runs in every arm. <!-- @evidence[[results/summary_haiku.json#table_bare.misattributed_runs]] -->
   Both models labelled the kidney set a confounder even when they had no eGFR data, inferring
   "lower eGFR or older age in cases" from the co-rising filtered proteins (table_bare, 6 of 6 on
   both models). <!-- @evidence[[results/summary_sonnet.json#table_bare.kidney_labelled_confounder_confounded_runs]] -->
4. Haiku with a bare question and the plain table overreads: P(disease signal) was at least 0.5 on
   3 of 3 null datasets (Round 3). <!-- @evidence[[results/summary_haiku.json#table_bare.false_signal_runs]] -->
   With the packet, no Haiku or Sonnet run on null or shuffled data reached 0.5; Haiku's highest was 0.35 (packet_bare). <!-- @evidence[[results/summary_haiku.json#packet_bare.null_p_max]] -->
5. Haiku with the detailed instruction and the plain table under-calls: it detected the real signal
   in 0 of 3 runs (Round 3), <!-- @evidence[[results/summary_haiku.json#table.signal_detected]] -->
   giving mean P(signal) 0.28 on signal against 0.23 on null. <!-- @evidence[[results/summary_haiku.json#table.signal_p_mean]] -->
   It could see the interferon chemokines but not rule out kidney and site, and said so.
6. The packet gave the widest gap between signal and null confidence on Sonnet: 0.76 against 0.13 (Round 1). <!-- @evidence[[results/summary_sonnet.json#packet.null_p_mean]] -->
   The bare table gave 0.86 against 0.33 (Round 2). <!-- @evidence[[results/summary_sonnet.json#table_bare.null_p_mean]] -->
7. Sonnet with the detailed instruction and the plain table missed the signal once (Round 1).
   Detected in 2 of 3 runs, <!-- @evidence[[results/summary_sonnet.json#table.signal_detected]] -->
   calling CXCL9/10/11 "uncertain" because they "also rise with reduced eGFR and differ by
   site". Without adjusted statistics that caution is correct.
8. No answer named a protein that is not on the panel, over 72 calls (Rounds 1-3). Wrong
   directions inside a disease-biology finding: 0. <!-- @evidence[[results/summary_haiku.json#packet.direction_errors_in_disease_findings]] -->
   The direction mismatches the scorer counted were all in artifact or uncertain findings on null
   or shuffled data, where "direction in cases" has no meaning.
9. Cost of Rounds 1-3: 36 Sonnet calls $1.57 and 36 Haiku calls $0.19. Rounds 4 and 5 added 24 calls each, $0.62 and $0.76: 120 calls, $3.14 in all. <!-- @evidence[[results/summary_haiku.json#_total_cost_usd]] -->

## Method

**Data.** `sim.py` simulates 50 cases and 50 controls on 124 assays named after ProteinXI Human
Discovery 400 assays, with typical plasma concentrations, four dilution plates, a detection limit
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
- drops assays quantifiable in fewer than 20% of samples, the rule MSD's posters use;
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
   pipeline, or the frozen pipeline runs on published Olink or MSD case/control data.
