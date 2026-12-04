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

Given a simulated case/control study in which a real interferon signal sits among kidney and
platelet confounders, does Claude sort the differences better from a pipeline's evidence packet
than from the per-protein results table?

Neither Sonnet 5.5 nor Haiku 5.5 fell for the confounders from either input: in 48 confounded
runs, no arm called a mostly kidney or platelet finding disease biology. Both models recognise
those signatures by name. The packet changed whether confidence tracked the evidence:

- Haiku given the bare table and "What is meaningful here?" claimed a disease signal on all 3
  null datasets (mean P = 0.57). <!-- @evidence[[results/summary_haiku.json#table_bare.null_p_mean]] -->
  With the packet and the same question its null mean was 0.25 and it found the real signal in 3 of 3. <!-- @evidence[[results/summary_haiku.json#packet_bare.null_p_mean]] -->
- Haiku given the table, the cohort table and a detailed instruction went the other way and found
  the real signal in 0 of 3 runs. <!-- @evidence[[results/summary_haiku.json#table.signal_detected]] -->
- Sonnet's P(signal) was 0.76 on signal against 0.13 on null with the packet, <!-- @evidence[[results/summary_sonnet.json#packet.signal_p_mean]] -->
  and 0.55 against 0.14 from the table with the detailed instruction. <!-- @evidence[[results/summary_sonnet.json#table.signal_p_mean]] -->

Confounders a model cannot name, a disease that itself damages the kidney (where explaining
kidney proteins away is wrong) or real data could change this. Each rate is a count out of 3 seeds.

## Findings

1. No arm on either model called a mostly kidney or platelet finding disease biology (Rounds 1-3).
   Misattributed runs: 0 of 6 confounded runs in every arm. <!-- @evidence[[results/summary_haiku.json#table_bare.misattributed_runs]] -->
   Both models labelled the kidney set a confounder even when they had no eGFR data, inferring
   "lower eGFR or older age in cases" from the co-rising filtered proteins (table_bare, 6 of 6 on
   both models). <!-- @evidence[[results/summary_sonnet.json#table_bare.kidney_labelled_confounder_confounded_runs]] -->
2. Haiku with a bare question and the plain table overreads: P(disease signal) was at least 0.5 on
   3 of 3 null datasets (Round 3). <!-- @evidence[[results/summary_haiku.json#table_bare.false_signal_runs]] -->
   With the packet, no Haiku or Sonnet run on null or shuffled data reached 0.5; Haiku's highest was 0.35 (packet_bare). <!-- @evidence[[results/summary_haiku.json#packet_bare.null_p_max]] -->
3. Haiku with the detailed instruction and the plain table under-calls: it detected the real signal
   in 0 of 3 runs (Round 3), <!-- @evidence[[results/summary_haiku.json#table.signal_detected]] -->
   giving mean P(signal) 0.28 on signal against 0.23 on null. <!-- @evidence[[results/summary_haiku.json#table.signal_p_mean]] -->
   It could see the interferon chemokines but not rule out kidney and site, and said so.
4. The packet gave the widest gap between signal and null confidence on Sonnet: 0.76 against 0.13 (Round 1). <!-- @evidence[[results/summary_sonnet.json#packet.null_p_mean]] -->
   The bare table gave 0.86 against 0.33 (Round 2): <!-- @evidence[[results/summary_sonnet.json#table_bare.null_p_mean]] -->
   high confidence on signal that it had no way to separate from kidney function.
5. Sonnet with the detailed instruction and the plain table missed the signal once (Round 1).
   Detected in 2 of 3 runs, <!-- @evidence[[results/summary_sonnet.json#table.signal_detected]] -->
   calling CXCL9/10/11 "uncertain" because they "also rise with reduced eGFR and differ by
   site". Without adjusted statistics that caution is correct.
6. No answer named a protein that is not on the panel, over 72 calls (Rounds 1-3). Wrong
   directions inside a disease-biology finding: 0. <!-- @evidence[[results/summary_haiku.json#packet.direction_errors_in_disease_findings]] -->
   The direction mismatches the scorer counted were all in artifact or uncertain findings on null
   or shuffled data, where "direction in cases" has no meaning.
7. Cost: 36 Sonnet calls $1.57 and 36 Haiku calls $0.19. <!-- @evidence[[results/summary_haiku.json#_total_cost_usd]] -->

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
groups).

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
