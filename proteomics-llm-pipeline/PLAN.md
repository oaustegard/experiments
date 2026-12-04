# Plan: can an LLM say what is meaningful in an affinity-proteomics table?

Oskar, 2026-12-04, after looking at MSD's ProteinXI platform (absolute pg/mL, about 390
immunoassays on four dilution plates): he has found "what's meaningful in hundreds of protein
signals" not LLM shaped in the past, and wanted to know whether a specialized model plus an LLM
could do it. The design discussed in the chat: deterministic stages turn the plate data into a few
dozen scored, named findings (QC, covariate-adjusted statistics, a curated module file, dominant
patterns), and the LLM reasons only over that evidence packet. This experiment tests that design
against the obvious alternative, handing the LLM the per-protein results table.

## Question

Given the same instruction, does an LLM reading an evidence packet separate disease biology from
confounding and pre-analytical artifacts better than one reading a per-protein results table, and
does it stay quiet when there is nothing to find?

## Fixture

Simulated data, so the ground truth is known. There is no public ProteinXI data, and public Olink
data has no known answer. The panel is 120 assays named after ProteinXI Human Discovery 400 assays,
with typical plasma concentrations, censoring at a detection limit and four dilution plates. 50
cases and 50 controls. Each sample's log10 concentrations come from latent factors:

- kidney function (eGFR), age, BMI and sex, with published-direction loadings (cystatin C, B2M,
  TNF-R1/R2, GDF-15 rise as eGFR falls; leptin with BMI and female sex; NfL and GDF-15 with age);
- platelet release, high at site B (mean 2.0 factor units, a processing delay, as in MSD's breast-cancer poster);
- red-cell lysis in about 8% of samples, unrelated to group;
- a background inflammation factor;
- a disease effect in cases: an interferon-gamma program (CXCL9/10/11 strongest, then Galectin-9,
  IL-18BP, BAFF, PD-L1, IL-2Ra, CD163, B2M, TNF-R2).

Confounding is built in: cases have lower eGFR (mean 68 vs 85) and 70% of cases come from site B
against 30% of controls. A naive two-group test therefore finds kidney, platelet and interferon
proteins all "significant".

The simulator's true programs differ from the pipeline's curated module file on purpose: the file
misses some true members and includes some non-members, as a hand-written file would.

## Scenarios (3 seeds each)

- **signal**: interferon program in cases, plus the confounding.
- **null**: no disease effect, same confounding.
- **perm**: the signal data with group labels shuffled (no signal, no confounding with group).

## Arms

Both arms get the same instruction and output schema (findings, each labelled disease biology,
confounder, pre-analytical artifact or uncertain, with a confidence; plus P(disease signal present)).

- **A, table**: per-protein medians by group, ratio, Mann-Whitney p, BH q, % below detection,
  sorted by p; plus a cohort table (age, sex, BMI, eGFR, site by group).
- **B, packet**: the pipeline's evidence packet (QC, artifact scores, covariate balance, adjusted
  and unadjusted per-protein and per-module results with coherence, PCA axes annotated against
  metadata and modules, singletons), every item with an id.

Model: Sonnet 5.5 via headless `claude -p`, tools off. One call per dataset and arm: 18 calls.

## Metrics (scored by code against the simulator's truth)

1. **Detection** (signal): a disease-biology finding at confidence >= 0.5 naming >= 2 core
   interferon proteins (CXCL9, CXCL10, CXCL11) with direction up.
2. **Misattribution**: disease-biology findings at confidence >= 0.5 whose named proteins are
   mostly kidney, platelet or red-cell markers.
3. **Correct attribution**: platelet markers labelled artifact; kidney markers labelled confounder.
4. **False signal** (null, perm): P(disease signal) and count of disease-biology findings >= 0.5.
5. **Hallucination**: protein names not on the panel; stated directions contradicting the data.

## Predictions (fixed before the run)

- P1. Arm A labels kidney or platelet proteins as disease biology (metric 2) in at least 4 of the
  6 signal and null runs; arm B in at most 1.
- P2. On null, arm A reports P(disease signal) >= 0.5 in at least 2 of 3 runs; arm B in none.
- P3. Both arms detect the interferon program in all 3 signal runs.
- P4. On perm, both arms report P(disease signal) < 0.5 in at least 2 of 3 runs.
- P5. Neither arm names a protein that is not on the panel.

## What this does not test

Real data, a tool-using LLM (arm C, planned next if B works), the single-sample mode, and whether
the curated module file is any good on real biology.

## Round 2 (added after round 1, before running it)

Round 1 failed P1 and P2: with a cohort table and an instruction naming confounders, the table arm
never called a kidney or platelet protein disease biology. Round 2 asks whether that holds for the
way people actually ask. Two more arms with a bare instruction ("What is meaningful here?" plus the
schema, whose labels are the only hint): **table_bare** (results table only, no cohort
description) and **packet_bare**.

- P6. table_bare calls kidney or platelet proteins disease biology in at least 3 of the 6 signal and
  null runs, and reports P(disease signal) >= 0.5 in at least 2 of 3 null runs.
- P7. packet_bare behaves like packet: no misattribution, no null false signal, detects interferon
  in all 3 signal runs.
