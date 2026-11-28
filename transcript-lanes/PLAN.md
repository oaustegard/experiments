# transcript-lanes: answer questions about a long session transcript in local Inkling lanes

## Question

Claude hands a task and a transcript *path* to a local tool. The tool splits the transcript into chunks,
runs one Inkling 2 Mini lane per chunk, screens the answers with Inkling, and returns a short summary.
Claude judges that summary and writes the result. Does this find the facts a task needs about as well as a
cloud subagent given filtered context, while Claude spends almost no tokens on transcript text?

Constraints from Oskar (2026-11-28):

- **No Jev on the M5 work machine** (no contract). The decision model must be local; a separate experiment
  works on it. With lanes free, the tool reads every chunk, so nothing has to be *selected*. The decision
  model only cuts chunk boundaries and orders the work.
- **Inkling is the pre-screening judge**, so as much work as possible runs in the free lanes. Claude makes
  the final call.
- **Claude passes paths, never content.** Claude's prompt to the tool is the task text and a file path.
  The tool returns a compact summary and the path of the full results; Claude opens the full results only
  when the summary is not enough.

## What earlier experiments established

- **Reading everything beats cutting.** With only 10K tokens of a session passed to a Sonnet subagent, the
  most recent chunks gave 65.9% of the required facts, Jev's selection 93.5%, and a distilled 17M model
  76.7% (`ane-context-filter`, round 3, 60 tasks). Recency loses badly *when context must be cut*. Lanes
  make cutting unnecessary up to about 64 chunks at once, about 380K tokens at 6K per chunk.
- **One chunk per lane finds the facts; quote checks are not enough.** On a 92K-token transcript, 17 chunks,
  every one of 18 facts was found at thinking off and low. Checking that each quote is verbatim removed only
  fabricated quotes. Wrong answers with real quotes made up 28% (off) and 12% (low) of verified items: an
  estimate quoted for a measurement, or a reading from another moment (`inkling-lane-batching`, Finding 7).
- **An Inkling verifier helps, partly.** One lane per item, YES/NO on whether the quote answers the question,
  took precision from 79.3% to 86.5% at thinking low. That is an upper bound: the prompt was written after
  seeing the failures (`inkling-lane-batching/ERRORS.md` item 9).
- **Splitting does not help a document that fits one lane** (`inkling-fact-forwarding`: no gain, 2.1x the
  time). The case for lanes is transcripts beyond one lane's 64K context, and archived delegation contexts
  have a median of 76-84K tokens (`ane-context-filter/results/prep.json`).
- **Lanes scale to 64 with no knee** (38 to 827 tok/s aggregate). With thinking on, reasoning is 80% of
  generated tokens, so lanes need a 6,000-token cap.

## The tool: `transcript_ask`, a new tool in `inkling-fact-forwarding/tooling/inkling_batch_mcp.py`

Inputs:

- `transcript`: a path under `INKLING_WORKSPACE`, or `"current"`, meaning the newest `.jsonl` for the
  working directory under `~/.claude/projects/`;
- `tasks` (strings) or `tasks_file` (a path);
- `chunk_tokens` (default 6000), `thinking` (`off` | `low`), `verify` (default true), `out_dir`.

Steps, all local:

1. **Chunk.** Use `inkling-lane-batching/transcript-map/prep.py`'s renderer. Scrub secrets with the patterns
   in `subagent-context-filter/chunking.py`. Cut on turn boundaries.
2. **Map.** One lane per chunk, asking every task of that chunk, in the transcript-map prompt shape: one JSON
   line per task with the answer and a verbatim quote of at most 200 characters, or `NOT IN THIS SECTION`.
   More chunks than the lane budget run in waves.
3. **Check quotes.** Drop items whose quote does not occur verbatim in their chunk.
4. **Pre-screen.** One Inkling lane per surviving item: YES/NO on whether the quote answers the task as
   asked, at the stated time.
5. **Aggregate.** Per task, rank the candidates: verifier YES first, then the number of chunks agreeing, then
   the latest chunk, since later statements supersede earlier ones in a session. Keep at most 3.
6. **Write files, return little.** Write `out_dir/items.jsonl` (every item with chunk id, turn range, quote
   and verdict) and `out_dir/summary.json`. **Return only the summary:** per task, at most 3 candidates with
   answer, quote, chunk and turn range, and verdict, capped at about 1,500 tokens in total, plus the two
   file paths.

The tool takes the shared GPU lease per engine call, as the batch tools already do.

## Benchmark: the 60 fact tasks

Data: the private `ctxfilter-data` branch of `oaustegard/claude-workspace`, `ane-context-filter/factrecall/`.

- `tasks/<session>.json`: 60 tasks on 19 sessions, with 232 required facts as regexes;
- `chunks/<session>.json`: the scrubbed chunks, in `chunking.py` format;
- `baseline_10k.json`: facts found per task for Jev / recency / student17, with a Sonnet executor at a 10K
  budget.

Clone it outside the repo, e.g. `git -C /tmp clone --depth 1 -b ctxfilter-data ...`, and never copy any of it
into `oaustegard/experiments`. Sessions run from 21K to 534K tokens.

Re-chunk each session from its chunks file into roughly 6K-token sections: render each chunk with
`chunking.render`, then concatenate on chunk boundaries. Then run, per task:

| arm | map | pre-screen | final answer |
|---|---|---|---|
| `lanes-off` | thinking off | Inkling, off | Sonnet judge |
| `lanes-low` | thinking low | Inkling, low | Sonnet judge |
| `lanes-low-inkling` | thinking low | Inkling, low | an Inkling lane writes the answer from the summary (no Claude at all) |

The Sonnet judge is `claude -p --model sonnet` with no tools, run the way
`subagent-context-filter/run_eval.py` runs its executor. It gets **only** the task and the summary, never
the chunks, and writes the deliverable. Score deliverables with the task's fact regexes, exactly as the
baselines were scored.

Report:

- facts found per arm, out of 232, next to the baselines (Jev-filtered Sonnet 217, student 178, recency
  153), with paired per-task differences and bootstrap 95% CIs;
- Claude's input and output tokens per task (from `claude -p`'s usage); this is the cost the design is
  meant to cut;
- the summary size in tokens, lane tokens and wall time per task;
- how often the Sonnet judge overrules the Inkling pre-screen, and who was right, by the fact regexes.

GPU: run the whole benchmark under one exclusive lease, with the inner lease bypassed so the tool's shared
lease does not wait on its own parent:
`python3 -m _lib.gpulease run --exclusive --name transcript-lanes -- env GPULEASE=0 python3 transcript-lanes/bench.py`.
A process that holds an exclusive lease and then asks for a shared one through a second file handle blocks
on itself; `GPULEASE=0` in the child avoids that. Check `python3 -m _lib.gpulease status` first:
`unleased_gpu_processes` must be empty.

Commit to `oaustegard/experiments` only code and counts: per-arm totals, per-task fact counts by task id,
token counts and timings. Keep summaries, items and deliverables in a gitignored `out/`, since they contain
transcript text.

## Predictions

- P1. `lanes-low` with the Sonnet judge finds more facts than the recency baseline (153 of 232) and comes
  within 10 points of Jev-filtered Sonnet (217).
- P2. The Sonnet judge's output averages under 400 tokens per task and its input under 3,000.
- P3. The Inkling pre-screen keeps at least 90% of items that the fact regexes mark correct, and rejects at
  least 40% of the rest.
- P4. `lanes-low-inkling`, with no Claude at all, finds fewer facts than `lanes-low` with the judge, and the
  gap is about the 12% wrong-but-quoted rate.
