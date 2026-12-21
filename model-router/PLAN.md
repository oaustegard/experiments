# model-router: handoff plan (2026-12-21)

Read `RESULTS.md` first: `## Answer` and `## Findings` hold the current state; the Log has rounds 1 to 3.

## Where things stand

- **Deployed.** The effort-escalator mod (oaustegard/claude-code-mods, `effort-escalator/hooks/policy.ts`, commit
  ce117f9) rates each prompt by the median of Jev's four ratings. Measured against the hindsight judges it cuts
  under-called turns from 0.318 to 0.137 at a medium default. Round 3 found that the user's corrections do not track
  those under-calls, so the benefit is unconfirmed by outcomes. Revert = restore the old `decide()` (top rating at
  >= 0.8, else none).
- **Not deployed.** The model advisor is unchanged. Its blind-session rule (P(tier or above) >= 0.75) is the worst
  tier reader measured; a logistic calibrator over Jev is better per turn (0.665 vs 0.578 exact) but no better than
  "always Opus" at session start.
- **Negative.** Trained Ettin-17m routers stay below Jev (AUROC 0.62-0.66 vs 0.762). Weight soups lose to prediction
  ensembles. A ranked-probability loss adds ~0.01 AUROC. Ettin students trained on 644 turns barely imitate Jev
  (effort top-1 agreement 0.60-0.66 vs 0.57 majority).
- **Outcome labels exist.** A Jev yes/no read of the next human prompt labels corrections (agrees with judges at
  AUROC 0.878); 15.7% of 1,188 turns were corrected. Nothing at prompt time predicts them (escalator AUROC 0.541).

## Data: rebuild before any task

`data/` and `out/` are gitignored and transcript-derived; this repo is public, so they are never committed. Rebuild
in a CCotw session that has claude-workspace (with its `transcripts` branch) and Jev credentials:

```bash
cd model-router && mkdir -p data out
python3 extract.py data/turns_all.jsonl                 # ~4 min; all sessions to date
python3 -c "import json;w=open('data/turns.jsonl','w');[w.write(l) for l in open('data/turns_all.jsonl') if json.loads(l)['kind']=='human' and (json.loads(l)['ts'] or '')<'2026-12-07T12']"   # the rounds-1-2 window (1,084 turns)
python3 label.py opus 8 4 & python3 label.py sonnet 8 4 & wait   # hindsight labels, ~$17 list via claude -p, ~15 min
python3 jev_baseline.py; python3 escalator_replay.py   # Jev replays, ~3,300 calls
python3 outcomes.py; python3 outcome_label.py          # dispatch + correction outcomes, ~2,250 Jev calls
pip install transformers                                # for ettin2.py / soup.py
```

Labels are stochastic, so a rebuild reproduces the tables to within a few points, not exactly. To widen the window
past 2026-12-07, change the cut in the second line and relabel only the new turns (label.py resumes).

## Tasks, in priority order

- [ ] **1. Re-check the deployed escalator rule against outcomes.** After a few hundred new turns run under the median
  rule (it went live 2026-12-21), rerun `extract.py`, `outcome_label.py` and a split of `outcome_eval.py` by date:
  is the correction rate after ce117f9 different from before? Also read the mod's log on several sessions
  (`/tmp/effort-escalator.log`, lost per container) for how often turns are raised. Decide keep or revert.
- [ ] **2. Persist the escalator's decisions.** The mod logs to `/tmp/effort-escalator.log`, which dies with the
  container. Write each decision (Jev probabilities, chosen level, default) somewhere that survives, e.g. into the
  transcript (an `additionalContext` line the extractor can parse) or claude-workspace `.supervisor/`. Without it,
  task 1 has to reconstruct decisions by replaying Jev.
- [ ] **3. Local decision model for Claude Code Desktop (Oskar's question).** Route 1 first: run jev-mlx
  (Qwen3.5-0.8B / 4B letter readout, `~/Projects/fm/jev-mlx` on Oskar's Mac) zero-shot on the escalator's exact
  question over the 1,084 turns, through the GPU Bridge native runner (`scripts/gpu_bridge.py submit-py`, see
  claude-workspace `docs/gpu-bridge.md`; needs the mac-native tab seen < 15 min). Score agreement with Jev and with
  the judges' effort. Route 2 if route 1 is weak: distill Jev into Ettin-17m/32m on every prompt available
  (all 2,294 turns plus subagent prompts; Jev labels are nearly free), with the jina recipe ideas off. Target:
  top-1 agreement with Jev well above 0.57, under 20 ms on CPU. The mod swap is small: replace `rate()`'s network
  call with a local process. Remember round 3: a Jev copy inherits Jev's unproven value.
- [ ] **4. Counterfactual outcomes for routing.** The labels a tier router needs are "did the cheaper tier succeed".
  Pick archived tasks that have a check (tests, a grader), re-run a sample on two tiers or efforts, and record
  pass/fail. Quote the cost first (claude-workspace CLAUDE.md: paid batches over $5 need Oskar's go-ahead).
  `swe-ladder` is the prior art.
- [ ] **5. Model advisor blind rule.** Optional: replace `floor_tier` (P >= 0.75) in claude-workspace
  `scripts/model_advisor.py` and mods `model-advisor` with the median tier, scored with `session_eval.py` first.
  Session-start evidence is weak (94 sessions), so only do it if it does not under-call more than the current rule.

## Gotchas met in this work

- Read Jev's ordinal outputs as a median, not top pick over a bar (METHODS.md).
- Weight soups of small independent LoRAs lose to ensembles (METHODS.md).
- Outcome labelling traps: read only the parent's first text after a subagent result; exclude review/audit/fresh-eyes
  dispatches; structural redo-by-similarity flags templated pipelines (METHODS.md).
- `evaluate.py` scores every `out/ettin_*_e*.json` it finds; the table gets long.
- GPU Bridge can train: WebGPU LoRA for Ettin-17m (`ettin-wgsl-train`) and PyTorch-MPS via `submit-py`.
- The CCotw effort default moves (high on 2026-12-15, medium on 2026-12-21): check with claude-workspace
  `scripts/effort_probe.py` before reasoning about the escalator.
