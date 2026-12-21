# model-router: plan (updated 2026-12-21, round 4)

Read `RESULTS.md` first: `## Answer` and `## Findings` hold the current state; the Log has rounds 1 to 4.

## Where things stand

- **Deployed.** The effort-escalator mod (oaustegard/claude-code-mods, `effort-escalator/hooks/policy.ts`) rates each
  prompt by the median of Jev's four ratings (ce117f9) and looks the effort up in a table per model. The Opus row is
  low / low / high / xhigh for trivial / routine / moderate / hard (f959874), read off published Opus 5.6 benchmarks and
  untested on our turns. Every decision is stored in the session transcript (d2eb9ac), and `extract.py` reads it.
- **Not deployed.** The model advisor's rule is unchanged (its Fable tier is gone). Its blind-session rule (P(tier or above) >= 0.75) is the worst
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
python3 -c "import json;w=open('data/turns.jsonl','w');[w.write(l) for l in open('data/turns_all.jsonl') if json.loads(l)['kind']=='human' and (json.loads(l)['ts'] or '')<'2026-12-07T12']"   # the rounds-1-2 window (1,084 turns); drop the date cut for natural_experiment.py and replay_effort.py
python3 label.py opus 8 4 & python3 label.py sonnet 8 4 & wait   # hindsight labels, ~$17 list via claude -p, ~15 min
python3 jev_baseline.py; python3 escalator_replay.py   # Jev replays, ~3,300 calls
python3 outcomes.py; python3 outcome_label.py          # dispatch + correction outcomes, ~2,250 Jev calls
pip install transformers                                # for ettin2.py / soup.py
```

Labels are stochastic, so a rebuild reproduces the tables to within a few points, not exactly. To widen the window
past 2026-12-07, change the cut in the second line and relabel only the new turns (label.py resumes).

## Tasks, in priority order

- [ ] **1. Run the paired replay: routine turns at low against high.** `replay_effort.py` is built, and the pilot's two
  turns are done. Quote: 38 more turns, about $13 at list price through `claude -p`, so it needs Oskar's go-ahead (over
  $5). Run `build`, `run`, `score`. Decide on `low_minus_control` in `results/replay_effort.json`: if low is materially
  worse more often than the second high answer is, by an interval that excludes 0, set routine back to medium in the
  mod's `EFFORT` table and in its README. At 40 turns only a large gap (about 15 points or more) will show.
  It covers short turns only: 38% of routine turns, 5% of their output tokens. Long go-aheads need task 4.
  This replaces the before-and-after check on corrections, which would need 668 labelled turns a side and is mixed up
  with the move to Opus 5.6 (RESULTS finding 9).
- [x] **2. Persist the escalator's decisions.** Done in claude-code-mods d2eb9ac: a transcript row named
  `effort-escalator.decision` just before each rated prompt. Turns before that commit have to be replayed through Jev
  with `escalator_replay.py`.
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
  `swe-ladder` is the prior art. Its Haiku and Sonnet runs are from the 5.5 models. Long tool-using turns, which hold nearly
  all the output tokens, can only be tested this way: the replay in task 1 leaves them out.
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
- The CCotw effort default moves (high on 2026-12-15; medium in one session and high in another on 2026-12-21): check with claude-workspace
  `scripts/effort_probe.py` before reasoning about the escalator.
