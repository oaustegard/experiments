# Guidance: where an LLM goes in an affinity-proteomics pipeline

An LLM belongs at two points in the pipeline. Before the statistics, it turns the study design
into analysis settings. After the statistics, it describes the ranked results. Every decision about
which proteins matter, and which differences to discount, stays with the statistics.

This guidance comes from `proteomics-llm-pipeline` (Rounds 1-11, 2026-12-04). Claude Sonnet 5.5
and Haiku 5.5 interpreted case/control plasma proteomics in two settings. One was simulated
ProteinXI-like data with known truth. The other was the public MGH COVID-19 Olink Explore study
(383 patients, 1,264 assays after QC). On the real data, each run analysed 99 patients, and 284
held-out patients served as the replication truth. Every number below is in `RESULTS.md`, with
its source file.

## The pipeline

| Step | Owner | What it produces |
|---|---|---|
| 1. Study design to settings | LLM, checked by a person | case definition, covariates, contrasts |
| 2. Statistics | code | covariate-adjusted effect and q-value per protein, artifact scores, a replication check |
| 3. Named sets | code | 10-30 modules with scores, adjusted q-values and members |
| 4. Interpretation | LLM | programs, caveats and hypotheses; every claim cites a module or row |
| 5. Checks the LLM proposes | code | a refit for each suggested confounder or artifact; only what survives is reported |

The original design gave the LLM a fifth job: flagging likely artifacts. On real data it did that
job badly, so artifact handling moves into steps 2 and 5.

## Statistics layer requirements

The LLM's answer was only as good as its input. Given the evidence packet, it never claimed a
signal on 20 null datasets. Given the raw per-protein table and a bare question, it claimed one
on 16 of the 20 (Haiku, 20 seeds). Brier score on P(signal) was 0.083 with the packet and 0.208
with the bare table.

- **Adjust for covariates and correct for multiple testing in code.** Pass the LLM the adjusted
  effect and q-value for each protein, not group medians.
- **Turn contamination panels into scores and adjust for them.** Red-cell lysis and platelet
  release went into the model as leave-one-out scores (each protein's own score leaves that
  protein out). When the LLM was handed the hemolysis imbalance as a fact to interpret, it
  blamed hemolysis for TCN2, NADK, LAP3 and PSME1. Those were held-out ranks 1, 2, 16 and 81,
  and they kept their difference after adjusting for the score.
- **Ship a replication or sensitivity check with the results.** Use held-out samples, a second
  cohort or a refit with the suspected confounder. It is the only thing that settled whether an
  effect was real in this experiment.
- **Run a null and a shuffled-label dataset through every change.** A calibration failure shows
  only there. On the one shuffled seed whose labels happened to leave an unadjusted difference
  (q 0.015; adjusted q 0.23), the raw-table prompts named 20-24 proteins as disease. The packet
  prompts named none.

## Named sets and the module file

The models deferred to whatever the module file said. In one simulation, a disease injured the
kidney, and the module file listed the injury marker KIM-1 under kidney filtration, a nuisance
module. Only 1 of 18 runs that saw the packet or the cohort's eGFR found the injury. Relabelling
the module as tubular injury, with neutral wording and nothing else changed, raised detection to
3 of 6 (Sonnet) and 5 of 6 (Haiku). An eGFR-only statistic added on its own did nothing (0 of 6).

- **Build modules from GO, Reactome and STRING, not a hand-written list.** A wrong label in a
  curated file misleads every downstream reader, human or model. This experiment used a
  17-module hand-written file and never tested standard enrichment.
- **Keep nuisance modules narrow and test their members.** The real-data rule that dropped
  nuisance-module proteins discarded 7 significant proteins, and none of them replicated.
- **Write module notes as descriptions, not instructions.** A note that stated the simulator's
  own rule raised detection by about one run per model, which measures deference, not analysis.

## LLM jobs: design reading and description

- **Reading the study design.** In simulation, one line of case definition ("cases have type 2
  diabetes with diabetic kidney disease; controls do not") took nephropathy detection from 0 of 24
  runs to 24 of 24. False kidney calls on null data fell from 12 of 24 to 4 of 24. Rewording the
  category definitions instead traded one error for another: 17 of 24 detections, but 12 of 24
  false calls. A case definition is text a fixed rule cannot use, and the LLM used it correctly.
- **Describing results.** Gemini 4 Neon graded the 96 real-data answers against the input and the
  held-out results. 364 of 376 findings had no major factual error, and none got the biology
  wrong. Grouping proteins into programs and stating caveats scored 3.33 of 5 for what the answer
  adds beyond a ranked list. Of 358 specific additions, 199 were fully correct and 88 partly
  correct. The useful parts were naming the interferon and acute-phase programs, noticing that
  controls were older and more comorbid, noticing the hemolysis difference, and flagging
  detection-limit censoring.

## Jobs to keep away from the LLM

- **Choose the significant proteins.** For each answer, a rule took the same number of proteins
  from the top of the adjusted p-value list. Against the held-out top 100, the rule did at least
  as well as Claude in all 16 model-by-prompt cells. Claude was ahead in one cell, by 0.006, and
  as much as 0.28 behind (Haiku with the packet: 0.68 against 0.96). In simulation the same kind
  of rule named the planted interferon signal in 20 of 20 seeds, against 17 for Haiku with the
  packet.
- **Discount effects.** Claude moved proteins to confounder, artifact or uncertain findings with
  plausible stories. In the held-out patients, under the same covariate adjustment, 0.67 of its
  confounder proteins still differed, as did 0.76 of its artifact proteins and 0.73 of its
  uncertain ones. Its disease proteins replicated at 0.91. Among held-out patients with no kidney
  disease, 0.59 (Sonnet) and 0.69 (Haiku) of the proteins it blamed on kidney disease still
  differed. Haiku also discounted IFNL1 for detection-limit censoring, though IFNL1 was a held-out
  top-10 protein. Neon found misleading claims, mostly of this kind, in 45 of 48 answers.
- **Read the raw results table.** See the null and shuffled-label numbers above.
- **Work from the disease name without a check.** Told that cases had COVID-19, Sonnet with the
  table named 42 proteins instead of 25. Precision against the held-out top 100 fell from 0.77 to
  0.57. The added proteins were mostly real but weaker. On shuffled labels, the case definition
  produced 6 false signals across arms, against 4 without it.

## The interpretation contract

The prompt and the output schema should enforce these rules, and code should check them:

1. **Input:** the evidence packet (QC, artifact scores by group, covariate balance, modules with
   adjusted q-values, proteins with adjusted statistics) plus the case definition. Do not include
   the raw table.
2. **Output:** JSON with P(disease signal) and findings. Each finding has a label, proteins, a
   direction, an interpretation (disease biology, confounder, preanalytical artifact or
   uncertain), a confidence and the evidence ids it cites. Claude's citations were accurate (364
   of 376 findings).
3. **No contradicting a cited statistic.** A protein at adjusted q < 0.05 cannot be moved to
   confounder or artifact by argument. The LLM may instead emit a check, such as "refit with
   hemolysis score as a covariate" or "refit in patients without kidney disease". The pipeline
   runs the check, and the finding stands or falls on the refit. Citing a row did not stop Claude
   contradicting it: it called proteins with significant adjusted q-values confounders. This step
   was not tested; it is the design the evidence points to.
4. **Hypotheses are labelled as hypotheses.** Programs and mechanisms go into the description,
   not into the list of significant proteins.

## Evaluating an LLM layer

- **Compare against a fixed rule at the same output size**, not only against other prompts. In
  the simulation, a rule with no LLM matched or beat every prompt variant the rounds compared.
- **Score against independent truth**: held-out samples, a replication cohort or published
  results. A strong published signal makes this cheap.
- **Score the discounting separately from the description.** The description graded well while
  the discounting was mostly wrong. A single overall grade would have hidden that.
- **Validate any LLM grader with planted errors.** Neon and Carbon each caught 8 of 8 corrupted
  findings, and they agreed within one point of the 1-5 scale on 32 of 32 answers.
- **Price the run from one real call, pilot on 10 items or fewer, and ask before spending over
  $5.** The Gemini grading was quoted at $20 and cost $40.52, more than the question needed.

## Model choice

Neither model fixed the discounting problem. A Haiku packet call cost about $0.01, and a Sonnet
packet call about $0.11 (Round 10: 48 calls each, $0.49 against $5.21). Sonnet named more proteins
and was more precise with the packet (0.78 against 0.68 without a case definition). Both were
equally calibrated on shuffled labels. For a description layer behind the contract above, Haiku is
the cost-effective default. Use Sonnet where the description is the deliverable.

## Not tested

- GO, Reactome or STRING enrichment in place of the hand-written module file.
- Literature lookup. Every call ran with tools off. A headless `claude -p` child cannot use the
  claude.ai PubMed connector. With `curl` allowed, it can query NCBI E-utilities directly.
- The propose-then-test loop in contract rule 3.
- A ProteinXI study with a known answer, and grading by working scientists instead of Gemini.
- More than one real disease. COVID-19 gives an unusually strong plasma signal: 599 proteins are
  significant in the published model.
