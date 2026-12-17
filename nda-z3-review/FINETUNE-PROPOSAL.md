# Proposal: fine-tune Inkling 2 Mini as the contract reader for the Z3 pipeline

For a model with access to Inkling 2 Mini, on Tinker or locally, to implement. Written 2026-12-17 after Round 10 of
[`RESULTS.md`](RESULTS.md). Read that file's Answer, Findings 1, 6 and 11, and Method before starting.

## Goal

The experiment so far used Claude Haiku at low reasoning effort as a stand-in for Inkling 2 Mini. Inkling itself was
never run. This proposal asks two questions, in order:

1. How does untuned Inkling 2 Mini do in the pipeline, measured the same way Haiku was?
2. Does a LoRA fine-tune of Inkling 2 Mini on the pipeline's extraction task improve on that?

Fine-tune the extraction step only: turning contract text into quoted, typed statements. The misses point there. In 5
of the 11 held-out misses the model recorded nothing for the original sentence, Haiku often reads one sentence two
ways (Finding 6), and only 12.9% of extracted statements on test landed on one of the 51 catalog variables. Z3 and the
pairing step need no training. The judge stays untuned in this proposal.

The fine-tune is not meant to teach law. It is meant to make a small open-weight model fill in this pipeline's schema
as well as a larger model does, so a legal team could run the whole thing on its own machines.

## What exists

All paths are relative to `nda-z3-review/`.

| part | where | notes |
|---|---|---|
| NDA playbook check | `run.py`, `extract.py`, `schema.py`, `playbook.py`, `score.py` | `extract.py` already has an `openai` backend for any OpenAI-compatible server (Ollama by default) |
| Contradiction search | `contracts/pipeline.py` | roles, extraction in 6,000-character chunks, validation, Z3 passes, `near_conflicts`, judge |
| Extraction prompt | `contracts/pipeline.py` `EXTRACT_PROMPT`, `SYSTEM`, `catalog.catalog_text()` | `PROMPT_VERSION = "v1"` |
| Contract splits | `contracts/corpus.py` → `contracts/manifest.json` | eval 24 (13 CUAD + 11 public terms), dev 3, test 13 |
| Planted contradictions | `contracts/mutate.py` (copied, seed 1 on test), `contracts/plants_reworded.json` (the 46 reworded plants of Round 10, frozen) | `reworded.py` reads the frozen file, so a rerun sees the same sentences |
| Scoring | `contracts/score.py`, `contracts/diagnose.py`, `contracts/reworded.py`, `contracts/summarize.py` | |
| Adjudication | `contracts/adjudication.json` | every kept flag on an unmodified contract, marked real or false alarm |
| Data | `./fetch_data.sh` | ContractNLI (train 423, dev 61, test 123 NDAs) and CUAD (510 contracts) |

Numbers to compare against, all Haiku at low effort on the test splits:

| measure | Haiku-low | source |
|---|---|---|
| NDA facts matching experts | 83.1% (majority answer 65.9%) | `results/summary_test_haiku_low.json` |
| NDA breaches missed, 7 scorable rules | 19.8% | same |
| Copied plants caught | 27 of 38 (18 of 22 number changes, 9 of 16 permission flips) | `results/contracts_summary.json` |
| Misses with no statement for the original sentence | 5 of 11 | `results/contracts_diagnose_test.txt` |
| Reworded plants caught, without / with pairing by meaning | 8 / 20 of 38 | `results/contracts_reworded_test.json` |
| Unmodified contracts cleared | 9 of 13 (8 with pairing) | same files |
| Issues kept on unmodified contracts, real | 4, 1 real (pairing adds 3, 1 real) | `contracts/adjudication.json` |

## Step 0: backend switch, with a cache fix first

`contracts/pipeline.py` calls `claude_call` directly. Add one dispatch function used by `roles`, `extract_chunk`,
`judge` and `reworded.reword`, selected by `NDA_BACKEND` (`claude` or `openai`), `NDA_MODEL` and `NDA_BASE_URL`.
Reuse `extract.py`'s OpenAI-compatible client. If Tinker's sampler is not OpenAI-compatible, add a `tinker` backend
rather than a proxy.

**The model cache key does not include the model.** `_cached` keys on the prompt version, the roles and the chunk text
only, so an Inkling run against the existing `contracts/cache/` would silently return Haiku's answers. Put the backend
and model id (and adapter id, for a fine-tune) into every cache key before the first Inkling call, and add a test in
`contracts/test_model.py` that two model ids give two cache paths.

Record the model id, adapter id, any reasoning setting and the sampling temperature in each output file. Use
temperature 0 if the server allows it.

## Step 1: untuned baseline

Run untuned Inkling 2 Mini for every model call (roles, extraction, judge) through the unchanged pipeline:

1. NDA: `python3 run.py --backend openai --model <inkling> --split test --out results/test_inkling.jsonl`, then
   `python3 score.py results/test_inkling.jsonl --reeval`.
2. Contracts, from `contracts/`: `python3 run_dev.py test`, `python3 score.py test`, `python3 diagnose.py test`, then
   `python3 reworded.py test --no-copy`. Write outputs under a model-specific name; do not overwrite Haiku's
   `out/test.json`.
3. Read every kept flag on the 13 unmodified test contracts against the full contract and add a verdict to
   `contracts/adjudication.json` under a new key (`inkling_test_base`), with the same rules as before: real only if a
   reviewer would want it raised, duplicates on one pair of clauses counted once.

This step answers the original question on its own and is worth doing whether or not the fine-tune goes ahead. Write
it up as a round in `RESULTS.md` before training anything.

## Step 2: training data

Two sources, built by a script in `contracts/finetune/build_sft.py`. Each example is a prompt exactly as the pipeline
sends it (same `SYSTEM`, same `EXTRACT_PROMPT`, same `catalog_text()`) and a JSON completion. Freeze `PROMPT_VERSION`
for the whole proposal; a changed prompt means rebuilding the data.

**NDAs, from expert labels.** ContractNLI's train split has gold answers for the 17 yes-or-no facts, with evidence
spans (`extract.py` `extract_gold` already builds the record). The four numeric playbook fields have no gold label, so
an example built from gold alone would teach the model to leave them out. Fill those fields from a teacher model's
extraction of the same NDA, and take the 17 facts from gold. Use dev for checkpoint choice. Never use test.

**Commercial contracts, from a teacher.** Take CUAD contracts that are not in `contracts/manifest.json` (compare by
title). Chunk them with `pipeline.chunks`, get roles and statements from a stronger model (Claude Sonnet through
`claude -p`, or Opus), and keep only statements that pass `pipeline.validate` (verbatim quote, known variable, value
in range). Hold out 10% of these contracts for checkpoint choice.

Before labelling the pool, check that the teacher is worth copying: run the full pipeline with the teacher as extractor
on `contracts` dev (3 contracts with copied and reworded plants) and on 3 to 5 eval contracts, and compare with
Haiku-low on caught plants, statements on catalog variables, and "no statement for the original sentence". If the
teacher does not beat Haiku-low there, stop and report; distilling it will not help.

Size: about 150 CUAD contracts give roughly 750 chunk examples; with 423 NDAs that is enough for a first LoRA run.
Store the generated JSONL in R2 (`austegard-media`), not git, and commit the build script and the files' SHA-256.

**Contamination rules.** No test document, and no planted sentence from `mutate.py` or `plants_reworded.json`, may
appear in training data. The build script must assert both, comparing normalised text. The eval split was tuned on in
earlier rounds; it may be used for checkpoint choice but not for training.

## Step 3: LoRA fine-tune

Train a LoRA adapter on Inkling 2 Mini (the instruct model; try the Base checkpoint only if the instruct model will not
follow the JSON format after training) with supervised fine-tuning on the completions only. Check Tinker's own
documentation and examples for the current training and sampling API rather than assuming one. Pick the checkpoint by
statement-level agreement with the teacher on the held-out 10% (precision and recall of (variable, value, quote)
triples) and NDA dev accuracy. Keep the adapter on Tinker or in R2, never in git.

Optional after SFT, only if Step 4 shows gains worth extending: reinforcement learning with checkable rewards. On NDAs
the reward is agreement with gold labels; on contracts, quote found verbatim in the text, schema validity, and
agreement with the teacher. Do not reward catching planted contradictions: that trains the model to the plant
generator.

## Step 4: evaluation

Run each arm once on test, with the pipeline, prompts, `k = 3`, `tau = 0.8` and judge unchanged:

| arm | roles and extraction | judge |
|---|---|---|
| A | untuned Inkling (Step 1) | untuned Inkling |
| B | Inkling + LoRA | untuned Inkling |

Haiku-low's existing numbers are the reference. Report the measures in the table under "What exists" for each arm,
plus the share of statements on catalog variables. Adjudicate arm B's flags on unmodified contracts under a new key.

With 38 plants the counts are noisy. Compare arms A and B plant by plant (caught in both, A only, B only, neither) and
give the exact McNemar p-value; call a difference real only if it clears 0.05, and say "within noise" otherwise. The
base Z3 pass found 24 candidates in Round 10 where Round 8 found 20 on the same cached extractions, so also rerun arm
B's Z3 and judge passes once on its cached extractions and report how much the counts move.

Decide in advance: the fine-tune is worth keeping if arm B catches significantly more plants (copied or reworded) than
arm A without fewer unmodified contracts cleared, or matches Haiku-low on NDA facts within 2 points.

## Spending

Price each paid step from one measured pilot before running the batch:

- Teacher labelling: label 10 contracts, read the cost from `claude -p`'s `total_cost_usd`, and extrapolate.
- Tinker training and sampling: get the price from Tinker's pricing page, and check whether a free tier covers it.

Get Oskar Austegard's go-ahead for any step quoted above $5. Stop at $15 for the whole proposal unless he sets a
higher budget. Kill any run that goes 25% over its quote. Report actual spend per step in the `RESULTS.md` log.

## Deliverables

- `contracts/pipeline.py` backend switch with model-aware cache keys, and its test.
- `contracts/finetune/build_sft.py` with the contamination asserts, and the data hashes.
- `results/` JSON for each arm, cited in `RESULTS.md` with evidence markers as the existing rounds are.
- `RESULTS.md`: one round per step, a Finding for the untuned baseline and one for the fine-tune, the Answer updated
  if either changes it, and the repository's checks passing (`python3 _lib/results_lint.py`,
  `python3 _lib/evidence.py`, `python3 -m pytest contracts/test_model.py`).

## Unknown before starting

- Whether Tinker has a free tier that covers this, and its limits.
- Whether a fine-tuned adapter can be shared publicly or exported to run under Ollama on a laptop. If it cannot be
  exported, the "runs on the team's own machines" benefit does not hold for the tuned model, and the write-up must say
  so.
- Whether Inkling 2 Mini has a reasoning or thinking setting, and which one matches how a laptop user would run it.
