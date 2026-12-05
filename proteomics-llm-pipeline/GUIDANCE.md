# Guidance: where an LLM goes in an affinity-proteomics pipeline

An LLM does three jobs in the pipeline. Before the statistics, it turns the study design into
analysis settings. After them, it describes the ranked results. It also proposes checks for the
pipeline to run. Deciding which proteins are significant, and which differences to discount as
confounding or artifact, stays with code.

This guidance comes from the `proteomics-llm-pipeline` experiment (2026-12-04). Claude Sonnet 5.5
and Claude Haiku 5.5 interpreted case/control plasma proteomics in two settings. Every number
below is in `RESULTS.md` with its source file.

- **Simulation.** A 124-protein immunoassay panel reporting absolute concentrations, with
  detection-limit censoring, a planted disease signal, and kidney and platelet confounding. The
  truth is known.
- **Real data.** The public MGH COVID-19 Olink Explore 1536 study (Filbin et al. 2021, Mendeley
  dataset nf853r8xsj): emergency-department patients with acute respiratory illness, COVID-19
  positive against negative. 1,264 assays remained after QC, which drops assays below the
  detection limit in more than 80% of samples.

## Terms

- **Evidence packet.** The JSON the pipeline hands the LLM. It holds QC counts; the two artifact
  scores by group, with a case-against-control test; covariate balance by group; each module's
  score with unadjusted and adjusted effects and q-values; the proteins at adjusted q < 0.10 (up
  to 60), with fold change, adjusted p and q, strongest covariate and fraction below the detection
  limit; and the leading principal axes, annotated with their correlations to covariates and
  modules.
- **Raw table.** The per-protein export a lab would hand over: group medians, fold change, a
  Mann-Whitney p-value and its q-value, sorted by p.
- **Prompt variants.** Four per run, crossing input (packet or raw table) with instruction
  (detailed category definitions, or a bare "what is meaningful here?"). The real-data comparison
  covers 2 models × 4 variants × 2 case-definition settings, which makes 16 cells. Each cell ran
  on 3 random subsamples of 99 patients, and once more with the labels shuffled.
- **Adjusted model.** Per protein on the real data: NPX ~ case + age band + BMI band + seven
  comorbidities + platelet score + hemolysis score, with Benjamini-Hochberg q-values.
- **Artifact score.** For a contamination panel, the mean of the members' robust z-scores against
  controls, where robust z is (x − control median) / (1.4826 × control MAD). The panels are
  platelet release (PF4, PPBP, CCL5, CD40LG, PDGFB, SELP, GP6, ITGA2B) and red-cell lysis (CA1,
  PRDX1, PRDX2, PRDX6, BLVRB). When the protein under test is a panel member, it is left out of
  the score.
- **Module score.** The same mean robust z over a module's members, tested in the adjusted model
  in place of a single protein.
- **Nuisance module.** A module whose difference is expected to come from handling or cohort
  makeup rather than disease: the two contamination panels, and kidney filtration (CST3, B2M,
  TNFRSF1A, TNFRSF1B, GDF15).
- **Held-out replication.** The 284 patients outside each subsample, analysed with the same
  adjusted model. A protein *replicates* when its held-out BH-adjusted p is below 0.05 in the
  direction the answer gave. The *held-out top 100* is the 100 proteins with the smallest
  held-out p.
- **Same-count rule.** For an answer naming K disease proteins, the rule takes the K proteins with
  the smallest adjusted p, leaving out nuisance-module members. For raw-table prompts it takes the
  top K rows of that table instead.

## The pipeline

| Step | Owner | Output |
|---|---|---|
| 1. Study design to settings | LLM drafts, a person checks | case definition, covariates, contrasts |
| 2. Statistics | code | adjusted effect and q-value per protein, artifact scores, a held-out or sensitivity check |
| 3. Named sets | code | 10-30 modules with scores, adjusted q-values and members |
| 4. Interpretation | LLM | programs, caveats and hypotheses, each citing a module or protein |
| 5. Checks the LLM proposes | LLM proposes, code runs | a refit per suggested confounder or artifact; only what survives is reported |

The original design had the LLM flag likely artifacts itself. On real data it did that job badly
(see "Discounting effects" below), so artifact handling moves into steps 2 and 5.

## Statistics layer requirements

The LLM's answer was only as good as its input. Over 20 simulated null datasets (Haiku), the raw
table with the bare instruction claimed a disease signal (P ≥ 0.5) on 16. The packet claimed one
on none. Over the 20 signal and 20 null datasets together, the Brier score on P(signal) was 0.083
with the packet and 0.208 with the bare table.

- **Adjust for covariates and correct for multiple testing in code.** Give the LLM adjusted
  effects and q-values, not group medians.
- **Put artifact scores into the model.** Do not leave them as facts for the LLM to interpret.
  On the real data the hemolysis score was higher in cases. From that fact, Claude blamed
  hemolysis for TCN2, NADK, LAP3 and PSME1. In one subsample's held-out patients these ranked 1,
  2, 16 and 81, and they kept their difference with the score in the model.
- **Ship a replication or sensitivity check.** Held-out samples, a second cohort or a refit with
  the suspected confounder each work. Nothing else in this experiment settled whether an effect
  was real.
- **Run a null and a shuffled-label dataset through every change.** Calibration failures show
  only there. In one real-data subsample, the shuffled labels happened to leave an unadjusted
  difference (smallest q 0.015, adjusted q 0.23). There the raw-table prompts called 20-24
  proteins disease, and the packet prompts called none.

## Named sets and the module file

The models deferred to the module file. In one simulation the disease injured the kidney, and the
file listed the injury marker KIM-1 in kidney filtration, a nuisance module. Of 18 runs that saw
the packet or the cohort's kidney function (3 prompt variants × 3 seeds × 2 models), 1 found the
injury. Moving KIM-1 to a tubular-injury biology module, worded neutrally and with nothing else
changed, gave 3 of 6 runs (Sonnet) and 5 of 6 (Haiku). Adding each protein's effect adjusted for
eGFR alone, without the module change, gave 0 of 6.

- **Build modules from GO, Reactome and STRING.** A wrong label in a hand-written file misleads
  every reader downstream. This experiment used hand-written files (17 modules on the real data)
  and never tested standard enrichment.
- **Keep nuisance modules narrow.** On the real data, leaving out nuisance-module members removed
  7 proteins that were significant in a subsample. None of the 7 replicated.
- **Write module notes as descriptions, not instructions.** A note that restated the simulator's
  rule added about one detection per model. That measures deference.

## LLM jobs

**Reading the study design.** In the kidney-disease simulation, one added line ("cases have type 2
diabetes with diabetic kidney disease; controls do not") took detection from 0 of 24 runs to 24 of
24. On null data labelled "rheumatoid arthritis", where cases still had lower kidney function,
false kidney calls were 4 of 24, against 12 of 24 without a case definition. Rewording the
category definitions instead gave 17 of 24 detections with the same 12 of 24 false calls. A fixed
rule cannot use a case definition, and the LLM used it correctly. The definition has a cost on
noise: on shuffled real labels it raised false signals from 4 to 6, counted across all prompt
variants and both models. The pipeline's null check has to cover it.

**Describing results.** Gemini 4 Neon, a Google model used as the grader, graded the 48 real-label
answers against the input, the same-count rule's output and the held-out results. 364 of 376
findings had no major factual error against the input. None had wrong biology. On a 1-5 scale for
what an answer adds beyond the rule's ranked list, the mean was 3.33, where 3 means correct
grouping into programs plus at least one correct caveat. Of 358 specific additions, 199 were
fully correct and 88 partly correct. The useful additions were:
- naming the interferon and acute-phase programs;
- noticing that controls were older and more comorbid;
- noticing the hemolysis difference;
- flagging detection-limit censoring.

**Proposing checks.** This is the safe form of artifact and confounder flagging (step 5). The LLM
writes "refit with hemolysis score as a covariate" or "refit in patients without kidney disease",
and the pipeline runs the refit. The experiment never ran this loop; it is the design the next
section's evidence points to.

## Jobs to keep away from the LLM

**Choosing the significant proteins.** Precision was scored against the held-out top 100. The
same-count rule did better than Claude in 15 of the 16 real-data cells. Claude was ahead in the
16th by 0.006. The largest gap was Haiku reading the packet without a case definition: 0.68
against the rule's 0.96. In simulation, a rule calling every biology module at adjusted q < 0.05
named the planted interferon signal in 20 of 20 datasets, against 17 for Haiku with the packet.

**Discounting effects.** Claude moved proteins into confounder, artifact or uncertain findings
with plausible explanations. In the held-out patients, under the same adjusted model, these
replicated:

| Claude's label | Share that replicated |
|---|---|
| disease biology | 0.91 |
| preanalytical artifact | 0.76 (0.70 with the artifact scores in the model) |
| uncertain | 0.73 |
| confounder | 0.67 |

Among held-out patients with no kidney disease, 0.59 (Sonnet) and 0.69 (Haiku) of the proteins
Claude blamed on kidney disease still differed. Haiku also set aside IFNL1 for detection-limit
censoring, though IFNL1 ranked in the held-out top 10. Neon recorded a misleading claim in 45 of
the 48 answers, mostly of this kind. Replication does not prove an effect is disease biology: the
held-out patients share the cohort's imbalance, and kidney disease is recorded only as a yes/no
comorbidity. Still, Claude's discounting went against both the adjusted statistics it was given
and every check that was run.

**Reading the raw table.** See the null and shuffled-label results above.

**Expanding the list from the disease name.** Told the cases had COVID-19, Sonnet reading the raw
table named 42 proteins instead of 25. Precision against the held-out top 100 fell from 0.77 to
0.57. Most of the added proteins replicated, with weaker effects than the ones the rule takes
first.

## The interpretation contract

Write these rules into the prompt and output schema, and check them in code. Rules 1, 2 and 4
were used in the experiment; rule 3 is the recommended design and was not tested.

1. **Input.** Give the evidence packet and the case definition. Do not give the raw table.
2. **Output.** Return JSON with P(disease signal) and a list of findings. Each finding has a label,
   proteins, a direction, an interpretation (disease biology, confounder, preanalytical artifact or
   uncertain), a confidence and the packet ids it cites. Neon found Claude's statements about the
   packet accurate in 364 of 376 findings. That covers the numbers the findings quote, not whether
   the conclusion follows from them.
3. **No discounting a significant protein by argument.** A protein at adjusted q < 0.05 can be
   labelled confounder or artifact only as a proposal attached to a check. It stays on the
   significant list until the pipeline's refit removes it. Claude cited significant rows and still
   called them confounders, so a citation requirement alone does not prevent this.
4. **Label mechanisms as hypotheses.** Programs and mechanisms belong to the description, not to
   the significant list.

## Evaluating an LLM layer

- **Compare against a same-count rule**, with K set to the number of proteins the LLM named, not
  only against other prompts. In the simulation, a rule with no LLM matched or beat every prompt
  variant tested.
- **Score against independent truth**: held-out samples, a replication cohort or published
  results.
- **Score discounting separately from description.** Here the description graded well while the
  discounting was mostly wrong. One overall grade would have hidden that.
- **Validate an LLM grader with planted errors.** Eight answers were copied with one finding's
  direction flipped and a false sentence added. Neon and a second grader, Gemini 4 Carbon, each
  flagged all 8. The two graders agreed within one point on all 32 answers both graded.
- **Price the run from one real call, pilot on 10 items or fewer, and get approval before
  spending over $5.** The Gemini grading was quoted at $20 and cost $40.52.

## Model choice

Neither model fixed the discounting. On the real data, a packet call cost about $0.01 on Haiku and
about $0.11 on Sonnet (48 calls each: $0.49 against $5.21). Without a case definition, Sonnet's
packet answers were more precise than Haiku's (0.78 against 0.68 against the held-out top 100) and
named more proteins (14 per run against 6). On shuffled labels the two behaved the same. For a
description layer bound by the contract, Haiku is the cost-effective default. Use Sonnet where the
written description is itself the deliverable.

## Not tested

- GO, Reactome or STRING enrichment in place of the hand-written module files.
- Literature lookup. Every call ran with tools off. A headless `claude -p` call cannot use the
  claude.ai PubMed connector; with `curl` allowed, it can query NCBI E-utilities directly.
- The propose-then-test loop (step 5, contract rule 3).
- A real immunoassay-panel study with a known answer, and grading by working scientists instead of Gemini.
- A second real disease. COVID-19 gives an unusually strong plasma signal: Filbin et al.'s
  adjusted model finds 599 significant proteins.
