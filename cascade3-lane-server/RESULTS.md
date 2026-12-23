# RESULTS: Nemotron-Labs Cascade-3 as a multi-lane agent server on one L40S

pi-lanes is an MCP server that hands coding tasks to coding agents running on Nemotron-Labs Cascade-3-30B-A3B, an
open mixture-of-experts model that mixes Mamba layers with attention layers. vLLM serves the
model on one Modal L40S GPU (48 GB, $2.88 per hour with the container's CPU and memory). Each
task runs in its own "lane": a fresh clone of the caller's branch, an agent run, then a shell
command from the caller (the check) whose exit code marks the lane pass or fail, and a git bundle
of the result. The agent is `lane_agent.py`; runs 3 to 14 used pi, an open-source
terminal coding agent. The question is whether this is a usable coding agent to offload work to, and how
many lanes should run at once on one GPU and how much of its memory should go to the attention
(KV) cache, which holds each conversation's context; vLLM's prefix cache reuses that context
from one turn to the next.

## Answer

Yes for small bug fixes with a test; no for building whole features.

Given clear reports of ten recent bugs from the repo owner's projects, the L40S server fixed 9 <!-- @evidence[[results/l40s_fixes_2026_12_22.json#passed]] -->
of 10, one attempt each, for $1.28 <!-- @evidence[[results/l40s_fixes_2026_12_22.json#modal_usd]] -->
in all. With eight lanes sharing the GPU, a fix took 93 <!-- @evidence[[results/l40s_fixes_2026_12_22.json#seconds_min]] -->
to 832 seconds. <!-- @evidence[[results/l40s_fixes_2026_12_22.json#seconds_max]] -->
The lanes never saw the tests that graded them. The failed lane reported that it was done, so a
result needs a test before anyone relies on it.

The same ten bugs on free Kaggle GPUs came out at 10 of 10 <!-- @evidence[[results/kaggle_2026_12_22.json#own.think.passed]] -->
with the same agent settings and 8 of 10 <!-- @evidence[[results/kaggle_2026_12_22.json#own.draft.passed]] -->
with thinking capped at 4,096 tokens per reply.

Asked for one 150-line module from a long spec, the model failed all three runs. Given an outline and
small tests by the caller, and filling in one function at a time, it passed in 2 of 3, <!-- @evidence[[results/kaggle_2026_12_22.json#outline.final_passed]] -->
but the caller's text was over half as long as the module.

The server runs `lane_agent.py`, an agent whose one tool is a bash shell, on QubridAI's int4 (W4A16)
copy of the model with 8 lanes at once.

## Twenty more bugs, with a second try per bug (2026-12-23)

On twenty other bugs from the same kinds of project, drawn and graded as in the next section, Cascade-3 fixed 16 and Haiku 5.5
19 or 20. Cascade-3 did no better than on the first twenty bugs, where it fixed 17, although its agent now gives a lane that runs
out of time a second try. The two sets hold different bugs, so the difference of one says little.

| | Cascade-3 | Haiku 5.5, low effort | Haiku 5.5, medium effort |
|---|---|---|---|
| Right, of 20 | 16 <!-- @evidence[[results/fresh_bugs_2_2026_12_23.json#cascade_right]] --> | 20 <!-- @evidence[[results/fresh_bugs_2_2026_12_23.json#haiku_low_right]] --> | 19 <!-- @evidence[[results/fresh_bugs_2_2026_12_23.json#haiku_medium_right]] --> |
| Median seconds per bug, without queueing | 329 | 26 | 38.5 |
| Cents per bug | about 6, GPU start-up included | 0.34 | 0.40 |

By language, Cascade-3 fixed 4 of 6 in Python, 6 of 6 in Go, 4 of 5 in JavaScript and 2 of 3 in Rust.

A lane has 20 minutes. When the first try has not finished after about 60% of that, the agent restores the original code and
starts again. Five lanes needed this. The second try finished with a right patch for dateutil and networkx; the first networkx try
had already left a patch that passed the related tests. For tomlkit it finished with a patch that breaks existing tests, and for
itertools and mathjs it left the source unchanged. The fourth miss, also in tomlkit, fixed slices and overlooked the last
requirement of the report.

The itertools and mathjs lanes wrote scratch scripts until the end. The agent reminds a lane to edit the source after 20
steps without a source change, but the reminder was appended to a tool result and the mathjs lane took it for output of its own
script. The code now sends it as a separate message, and does not accept a scratch file as finished work. Neither change has
been tried on a real lane.

## Twenty bugs in four languages, against Haiku (2026-12-23)

On twenty small bugs, Cascade-3 fixed three fewer than Haiku 5.5 at medium effort, took about eight times as long per bug
and cost about ten times as much on a rented GPU.

The bugs are recent ones that the maintainers of 14 open-source projects had already fixed, drawn at random: 6 bugs in
Python, 6 in Go, 5 in JavaScript and 3 in Rust. Each model got the code from before the maintainers' change and a written
report of the wrong behaviour with examples, one attempt per bug. It was not given the maintainers' tests. A patch is right
when those tests pass and the wider test suite has no new failure. Cascade-3 worked in this repository's agent
(`lane_agent.py`) on up to 16 bugs at once, with 20 minutes for each; Haiku worked in Claude Code on up to 4 at once,
with 15 minutes for each.

| | Cascade-3 | Haiku 5.5, low effort | Haiku 5.5, medium effort |
|---|---|---|---|
| Right, of 20 | 17 <!-- @evidence[[results/fresh_bugs_2026_12_23.json#cascade_right]] --> | 19 <!-- @evidence[[results/fresh_bugs_2026_12_23.json#haiku_low_right]] --> | 20 <!-- @evidence[[results/fresh_bugs_2026_12_23.json#haiku_medium_right]] --> |
| Median seconds per bug, without queueing | 275 | 28 | 36.5 |
| Cents per bug | about 5; about 9 with GPU start-up and idle time | 0.35 | 0.52 |

Cascade-3's cents are the Modal L40S at $2.88 an hour divided by twenty; Haiku's are the cost Claude Code reported.

Cascade-3's three misses:

- pflag (Go): out of time, with a patch that does not compile.
- itertools (Rust): out of time, with only scratch tests written.
- qs (JavaScript): dates in nested arrays come out right, except in an array that contains itself.

Two things to know about the scores. The agent's rule for ending a run was changed after a discarded run on these same
bugs showed one ending too early, which favours Cascade-3 slightly. One patch by Haiku at medium effort counts as right
after a leftover scratch test was removed, because the test setup had refused Haiku permission to delete it.

The bugs, reports and per-bug results are in `results/fresh_bugs_2026_12_23.json`.

## Tuning on 21 bugs (2026-12-23)

The rebuilt agent, with thinking capped at 1,024 tokens for the first reply and after a failure and 512 otherwise, ran on
21 bugs: ten from the owner's projects and eleven in boltons. Each setup had one attempt per bug, so a difference of one
or two fixes may be chance. The costs leave out about 4.5 minutes of start-up.

| | 8 lanes | 8 lanes, forked | 16 lanes |
|---|---|---|---|
| Fixed, of 21 | 19 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain8.passed]] --> | 18 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.fork8.passed]] --> | 19 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain16.passed]] --> |
| Seconds for the set | 1,379 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain8.wall_s]] --> | 1,564 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.fork8.wall_s]] --> | 1,005 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain16.wall_s]] --> |
| Tokens written | 453,434 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain8.tokens]] --> | 732,884 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.fork8.tokens]] --> | 343,649 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain16.tokens]] --> |
| Cents per fix | 5.8 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain8.cents_per_fix]] --> | 7.0 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.fork8.cents_per_fix]] --> | 4.2 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain16.cents_per_fix]] --> |

Sixteen lanes reached 17 fixes in 522 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain16.s_to_17_fixes]] --> seconds, eight lanes in 727 <!-- @evidence[[results/l40s_climb_2026_12_23.json#setups.plain8.s_to_17_fixes]] -->.
A run with 24 lanes was stopped to save money after 11 bugs, all fixed; the slow bugs had not finished, so it settles nothing.
In every setup one or two slow bugs kept the GPU nearly idle for the last minutes.

A forked lane asks for four changes and three check scripts at its first edit and keeps the change most of them agree on. It
cost more tokens and fixed no more bugs, so it is off by default. Few of the check scripts it asked for ever came: the model
often opened a file or started editing instead. The agent now asks up to three times, which has not been run with the model.
The same version, deployed as the live server, got seven of the boltons bugs through the MCP tools and fixed 6 <!-- @evidence[[results/live_check_2026_12_23.json#passed]] -->
of them. The seventh fix handled the reported example and failed the wider test. One lane also committed a stray script,
because the Write tool took `$HOME` in a path literally; that is corrected.

Against Haiku 5.5 on the eleven boltons bugs, graded by the same tests: 16 lanes fixed 10 and 8 lanes 9; Haiku fixed 9 at low
and 10 at medium effort (run 17), in a median of 10 and 12 seconds and at under half a cent a bug.

No setup fixed `bolt-fastomd`. `own-60ec695f` and `bolt-spooled` came out differently from one setup to the next.

## Findings

Findings 1 and 2 used `lane_agent.py`. The rest used pi on the L40S; there, "the
benchmark" is ten tasks from Lantern Maze, a browser game, and a round is one pass over them.

1. **Small fixes passed 9 of 10 on the L40S and 10 of 10 on Kaggle.** Ten recent fixes from
   `claude-skills`, `muninn-utilities` and `remex` were turned into bug reports, and each lane got the
   code from just before the fix, without the later history or the fix's tests. The L40S lanes passed 9 <!-- @evidence[[results/l40s_fixes_2026_12_22.json#passed]] -->
   and wrote 34,767 tokens on average. <!-- @evidence[[results/l40s_fixes_2026_12_22.json#tokens_mean]] -->
   The miss was code that reads a reply's thread root where the report says to read its parent. On Kaggle the same
   settings passed 10, <!-- @evidence[[results/kaggle_2026_12_22.json#own.think.passed]] -->
   and a 4,096-token thinking cap with a "write a draft early" rule passed 8. <!-- @evidence[[results/kaggle_2026_12_22.json#own.draft.passed]] -->
   With one attempt per bug, gaps of one or two are noise. The reports were written by someone who
   had read the fix, and most name the function to change, which makes the tasks easier.
   (`results/l40s_fixes_2026_12_22.json`, `results/kaggle_2026_12_22.json`, Log, runs 15 and 16)
2. **One whole module failed; the same module built one function at a time passed 2 of 3.** `monsters.js` holds the
   rules for a game's monsters and pits. It failed in all three
   runs of the capped setup, after 100,147 to 117,171 tokens each. Filled in function by function it
   passed 2 of 3, <!-- @evidence[[results/kaggle_2026_12_22.json#outline.final_passed]] -->
   at 230,323 <!-- @evidence[[results/kaggle_2026_12_22.json#outline.final.0.tokens]] -->
   and 302,418 tokens, <!-- @evidence[[results/kaggle_2026_12_22.json#outline.final.1.tokens]] -->
   with at least four versions of each function written and tested. The third run got stuck where a small test
   accepted a list although the outline asked for a Set. (`results/kaggle_2026_12_22.json`, Log, run 15)
3. **The benchmark's checks passed broken code.** The benchmark is ten coding tasks; seven of their checks are a syntax
   check, a search for names, or a test the lane wrote itself. Of 15 passing lanes that edited
   the game, 7 would not run in a browser; <!-- @evidence[[results/verify.json#game_js_lanes_broken]] -->
   and one lane's new test fails on its own typo
   yet exits 0, so it counted as a pass. Lanes had no browser then, so they could see neither. (`results/verify.json`, Log, run 11)
4. **Running at most 8 lanes on the full cache took the benchmark from 3 to 8 of 20 lanes.**
   With FP8 weights, 8 lanes at a time and a cache of 1.27M tokens passed 8 of 20 verified (the build also loads in a browser), <!-- @evidence[[results/bench_r3.json#score_verified.passed]] -->
   against 3 of 20 with all 20 lanes at once on a cache of 889K tokens, <!-- @evidence[[results/bench_r2.json#score_verified.passed]] -->
   where every lane hit its timeout still working. Tasks, checks and timeouts were the same.
   The 8-of-20 setup also ran the experts on Marlin (finding 8, about 8% faster) and the model
   card's sampling, so not all of the gain is the lane cap and the cache. (Log, runs 7 to 9)
5. **The int4 model did no worse than FP8.** Verified, it passed 10 of 20 lanes against 8 for FP8, both at 8 lanes at once, <!-- @evidence[[results/bench_r4.json#score_verified.passed]] -->
   decoding at 56.1 tokens per second per lane against 42.0. <!-- @evidence[[results/bench_r4.json#score.lane_out_tok_s_mean]] -->
   With two lanes per task, a difference of two lanes is within noise.
6. **Lanes are slow because the model writes a great deal.** With FP8 weights, a lane wrote 28,088 to 98,050 <!-- @evidence[[results/bench_r3.json#score.output_tokens_per_lane.max]] -->
   tokens per task at about 42 per second. <!-- @evidence[[results/bench_r3.json#score.lane_out_tok_s_mean]] -->
   A lane killed at its timeout still has its work committed and checked, and of the 9 lanes that
   passed the checks as first written, 6 had been killed that way. <!-- @evidence[[results/bench_r3.json#score.passed_after_timeout]] -->
   Lane logs show long replies, most of them thinking, and whole files rewritten several times.
   The benchmark's timeouts were 900 to 2,400 s. (`results/bench_r3.json`)
7. **Capping thinking at 2,048 or 4,096 tokens per reply made no difference with pi.** vLLM ends a reply's thinking after
   a set number of tokens. Under the original checks, lanes capped at 2,048 tokens passed 4/10 and those at 4,096 passed 5/10, <!-- @evidence[[results/bench_r3.json#score.by_thinking_level.medium]] -->
   and both wrote about the same total (means 62,025 and 63,427 tokens) in about as many turns. <!-- @evidence[[results/bench_r3.json#score.output_tokens_mean_by_level.medium]] -->
   (`results/bench_r3.json`)
8. **On the L40S, the Marlin kernels for the experts, and an int4 copy of the model, decode faster than
   vLLM's default FP8 path.** In a synthetic test, per-lane decode at 8 lanes with 35K-token prompts:
   48.2 tokens per second with vLLM's default FP8 experts (Triton kernels), <!-- @evidence[[results/tune.json#variants.fp8.decode.8.per_lane_tok_s]] -->
   52.3 with Marlin kernels (FP8 weights, bf16 arithmetic), <!-- @evidence[[results/tune.json#variants.fp8_marlin.decode.8.per_lane_tok_s]] -->
   68.2 with QubridAI's int4 (W4A16) copy of the model, <!-- @evidence[[results/tune.json#variants.w4a16.decode.8.per_lane_tok_s]] -->
   whose smaller weights leave a cache of 3,107,280 tokens. <!-- @evidence[[results/tune.json#variants.w4a16.kv_tokens]] -->
   (`results/tune.json`)
9. **Prefix caching works for this Mamba-attention model in vLLM 0.35** when the cache holds
   every running lane: 0.944 of the benchmark's prompt tokens came from cache, <!-- @evidence[[results/bench_r3.json#score.cached_share]] -->
   and 0.866 on turns 2 to 4 of synthetic four-turn conversations. <!-- @evidence[[results/tune.json#variants.fp8_marlin.turns.cached_share_turns_2_4]] -->
   (`results/bench_r3.json`, `results/tune.json`)
10. **Lanes take a git ref and return a git bundle.** The caller reads a short row per lane and
   fetches the work as branch `lanes/<job_id>` with one command, so it never types code, and the
   server holds no credential that can write to GitHub. The caller's own output stays small:
   five lanes cost it 451 characters of tool arguments. <!-- @evidence[[results/branches_test_3.json#caller_sent_chars]] -->
   (`results/branches_test_3.json`)
11. **Reading prompts is fast on an L40S.** In the first benchmark, before the tune, first turns at 16 lanes read
   44,467.3 prompt tokens per second in total. <!-- @evidence[[results/bench.json#/agent/16/turn1_prefill_tok_s_aggregate]] -->
   (`results/bench.json`)
12. **The whole-task pipeline has not completed a run.** `ship_task` chains lanes: a test lane
    writes acceptance tests, implement lanes work until a gate (those tests plus the caller's
    check) passes, and a review lane reads the result. All three runs
    failed at the test lane, so do not rely on it yet. (`results/ship.json`, Log, runs 12 and 13)
13. **With pi, two lanes passed a caller's test, and one module was still broken.** Two lanes were each
    to write `monsters.js`, the rules for the game's monsters and pits, and both passed the test. <!-- @evidence[[results/run14.json#modules_passing_test_as_launched]] -->
    In one, a monster that reaches the player's cell walks out of it again, which one added line
    fixes; the
    reference solution had the same flaw. The other never used its
    random source, so every pit landed in the top two rows. `bench/monsters_gate.mjs` checks for
    both flaws. Neither module is merged. (`results/run14.json`, Log, run 14)
14. **Each lane runs as a separate user.** Two lanes sharing one user overwrote each other's files in
    run 14. The separation was checked with two stand-in lanes on a CPU (`check_isolation.py`), not
    yet on the GPU. (`results/run14.json`, Log, run 14)

## Method

Serving (`lanes.py`): vLLM 0.35.0 with QubridAI's W4A16 copy of the model (int4 experts on
Marlin kernels; rounds 1 to 3 used NVIDIA's bf16 checkpoint quantized to FP8 at load), context 131,072 tokens, the attention
cache sized by vLLM from the memory left after loading, prefix caching with
`--enable-mamba-shared-prefix-checkpoint`, Mamba state in fp32, the model card's `nano_v3`
reasoning parser, `qwen3_coder` tool-call parser and sampling (temperature 1.0, top_p 0.95).
`lane_agent.py` sets no thinking cap by default; a reply may use 32,768
tokens. The runs with pi capped thinking per reply (4,096 tokens at pi's `medium` level) with vLLM's
`thinking_token_budget`, which appends an end string that turns the model toward a tool call. At most 8 agents run at once; the rest
queue, and a lane's timeout starts when it runs. A lane runs `lane_agent.py` (pi 1.10.0 in runs 3 to 14, and for lanes started with `team=true`) as a separate unprivileged user in a fresh clone; then the server commits the tree, runs the caller's check and stores a bundle.
Callers use the MCP tools `start_tasks`, `wait_all` and `ship_task` and fetch each lane's bundle; the
README and `lanes.py` describe them.

Ten bug fixes (`kaggle/ownbuild.py`): the ten most recent commits in the three repositories that changed
at most 70 lines in one to three Python files and added tests failing before the fix and passing after it. Each lane got a written
bug report and the code from just before the commit. Its result was then graded by applying the
commit's own tests. Limits were 1,000 s per lane on the L40S. The Kaggle runs used two T4 GPUs, llama.cpp, a 4-bit copy
of the model and six lanes at once.

Outline and fill (`kaggle/ojob_tail.py`): the caller writes a one-line comment per function and a small
test for each. The model writes four versions of each function; one that passes its small test
is kept. The joined module then runs the full test, and the function the model votes most likely at fault is
rewritten, up to eight times.

Benchmark (`bench/lantern-monsters.json`, `bench_run.py`): 10 tasks from the Lantern Maze
"monsters" feature in this repo (`lantern-maze/`), from the whole feature down to one new file or
one edit, each with a shell check and a timeout of 900 to 2,400 s; two lanes per task, so 20
lanes per round. A lane passes when its check exits 0 after the agent stops or is killed at the
timeout. Rounds 1 to 3 used FP8 weights: round 2 ran every lane at once, round 3 at most 8 at a time;
round 4 is the int4 server described above. Log runs 7 to 10 hold rounds 1 to 4. The Log also
records the feature's first run (2 of 22 lanes, with different attempt counts) and round 1.

Verification (`load_check.mjs`, `results/verify.json`): each passing lane that edited the game was
loaded in headless Chromium in the game's normal and monsters modes, and each passing test-writing lane's test was run
against the reference solution's modules (the finished
feature, on `main`). Scores marked verified drop the lanes that failed this.

Serving tune (`tune.py`): one container starts vLLM in three settings in turn (FP8 with vLLM's
default experts, FP8 with Marlin experts, the int4 checkpoint) and measures the cache size from
vLLM's log, decode at 1 to 16 lanes with 35K to 40K-token prompts, four four-turn conversations
shaped like pi's, and one tool call.

Prefill (`bench.py`, runs 1 and 2 of the log) was measured with the Python library `requests` as
prompt text.

## Log

### Run 1, 2026-12-20

vLLM 0.35.0 exited at startup: `unrecognized arguments: --mamba-cache-mode align`. Listed
`EngineArgs` fields with `bench.py::help_main` and replaced the flag.

### Run 2, 2026-12-20

Completed; the numbers in `results/bench.json`. Turn-1 cache hits at 8 and 16 lanes (0.13, 0.43) come from the
shared system prompt and sessions whose file orders begin alike.

### Run 3, 2026-12-20: the pi MCP server

`lanes.py` deployed as Modal app `pi-lanes`: vLLM as above plus an MCP endpoint (MCP SDK 2.x,
which vLLM 0.35 requires; it renamed `FastMCP` to `MCPServer`). Tools `start_task` (returns a job
id at once), `get_task` (long-polls up to 55 s) and `list_tasks`; a bearer token from the Modal
secret `pi-lanes-auth` gates every call. Each task clones a public repository (or starts an
empty one), runs `pi --mode json --no-session` against the local vLLM with thinking on, and
returns `git diff`, the final message and turn, tool and token counts. `lanes_test.py` drives it
through raw JSON-RPC from a Modal function. Three lanes: all correct in 118 to 166 s
(`results/lanes_test_3.json`); that diff also contained `__pycache__` files, now excluded
through `core.excludesFile`. Nine lanes: all correct, 44 to 245 s each, wall 429.9 s including the cold start. <!-- @evidence[[results/lanes_test.json#wall_s]] -->
Input and output are text: a task and a public repository URL in, a text diff out.

### Run 4, 2026-12-20: inputs and outputs as branches

To keep the calling model's output tokens down, `lanes.py` now takes `repo` and `ref` (a branch
or SHA the caller pushed) and returns references, not text. Tools: `start_tasks(repo, tasks,
ref, attempts, check)` starts every lane in one call, `wait_all(job_ids)` returns a compact row
per finished lane, `get_task(job_id, include_diff)` adds the patch on request. The harness wraps
each one-line task in fixed instructions, commits the working tree and pushes `lanes/<job_id>`;
without a GitHub token (the Modal secret `pi-lanes-github`) or for a repository it cannot push
to, the diff comes back inline. pi runs as the unprivileged user `lane`, whose environment holds
no token; git gets the token through environment variables in root-owned processes. A
`sandbox_repo` tool makes a local bare repository to test the push path.

First branch run: three attempts at "make test_mean pass" pushed three one-commit branches;
the `requests` task came back inline. The model did not write the requested `RESULT:` line,
so every result read `unknown` (`results/branches_test_1.json`). Second run, with
`check: python3 -m pytest -q` run by the harness: both fix attempts `pass` (2 passed), both
comment-only controls `fail` (1 failed, 1 passed); wall 187 s including the cold start; the
caller sent 595 characters and read 3,702 (`results/branches_test.json`).

### Run 5, 2026-12-20: bundles instead of pushes

Pushing from the GPU container would need a GitHub token with write access on a machine that
runs agent-written code all day. Instead each lane's commit is written as a thin bundle (the
lane branch, with the start commit as prerequisite) to the Modal Volume `pi-lanes-bundles` and
served at `GET /bundle/<job_id>` behind the same bearer token. The row's `fetch` command
downloads it and runs `git fetch <bundle> lanes/<id>:lanes/<id>`. The GitHub secret is now an
optional read-only token for cloning private repositories. Run: fix attempts `pass`, controls
`fail`, and the `requests` lane's bundle (684 bytes) fetched into a fresh clone of v2.32.3
with exit code 0, giving `src/requests/hooks.py | 1 +`; wall 247.8 s including the cold
start; the caller sent 451 characters and read 3,529 (`results/branches_test.json`).

### Run 6, 2026-12-20: a CPU front door, MCP instructions and warm()

Claude Code connects to its MCP servers when a session starts, which would have started the GPU
for every session. The MCP endpoint now runs in `front`, a small CPU function that answers
`initialize` with the workflow as MCP `instructions` and keeps job state in the Modal Dict
`pi-lanes-jobs`; the GPU worker `Lanes` only starts when `start_tasks` spawns work or a caller
runs `warm(hours)`. The front door answered from cold in 5 s with no GPU container running.
Through it, the same trial as run 5 gave the same results: fixes `pass`, controls `fail`, a
702-byte bundle fetched cleanly; lane times of about 200 s include the GPU cold start, and the
caller polled `wait_all` 5 times while the GPU started (`results/branches_test.json`). A deploy
does not replace a front-door container that is already running; stopping it
(`modal container stop --yes <id>`) brought up the new code.

### Run 7, 2026-12-20 and 21: the Lantern Maze benchmark, rounds 1 and 2

The first real use of pi-lanes was the Lantern Maze "monsters mode" feature (a WebGPU maze game in
this repo), split into lanes. Its tasks became a fixed benchmark, `bench/lantern-monsters.json`:
10 tasks, from a whole feature down to one new file, each with a shell check that the lane passes
or fails, run by `bench_run.py` (two attempts per task). The first run, the baseline, passed 2 of
22 lanes. Its failures ended after 6 to 29 turns with an empty final message and no files.

Round 1 (maxTokens 32,768 and per-lane diagnostics): 0 of 20. Round 2 capped thinking at 4,096
tokens per reply with vLLM's `--reasoning-config` (a bare forced `</think>` made the model end its
reply empty, so the end string carries a phrase telling it to act) and passed 3 of 20
(`results/bench_r2.json`). In round 2 every lane hit its timeout while still working, and most
checks failed with `MODULE_NOT_FOUND`, because the file under test had not been written yet. One
lane's log (`cf7de2e03f2d`) shows the pattern: 12 turns in 30 minutes, the longer replies 2,000 to
5,800 tokens and mostly thinking, and a scratch checker the lane wrote and then debugged.

The reading at the time: decode speed was the limit. All 20 lanes ran at once on a 6.15 GiB
attention cache, each lane got about 16 generated tokens per second, and the prefix cache served about 0.43 of prompt tokens (0.83 in run 2's synthetic test), because
the cache was too small to keep 20 conversations.

### Run 8, 2026-12-21: serving tune

`tune.py` starts vLLM in one GPU container under each of three settings in turn and measures
the attention cache, decode speed at 1 to 16 lanes with 35K to 40K-token prompts, four
four-turn conversations shaped like pi's (thinking replayed in later turns), and one tool call
(`results/tune.json`). vLLM ran without `--gpu-memory-utilization`, so its cache took all the
memory it measured as free.

| setting | MoE kernel | cache tokens | tok/s per lane at 1 / 4 / 8 / 12 / 16 lanes |
|---|---|---|---|
| fp8 (as served before) | Triton W8A8 | 1,310,720 | 136 / 71 / 48 / 37 / 31 |
| fp8, `--moe-backend marlin` | Marlin, FP8 weights, bf16 activations | 1,268,776 | 145 / 76 / 52 / 40 / 33 |
| W4A16 (QubridAI int4 checkpoint) | Marlin int4 | 3,107,280 | 152 / 93 / 68 / 52 / 43 |

Dropping `--gpu-memory-utilization 0.90` took the cache from 889K tokens (509 blocks) to
1.31M. Marlin is 5 to 8% faster than the Triton kernel, which logs that it has no tuned
configuration for the L40S. W4A16 is the fastest and holds 2.4 times the cache, but its answer
quality on agent work was not measured; QubridAI reports MMLU-Pro 64.8 against 67.3 for bf16.
Turns 2 to 4 of every conversation found 0.85 to 0.87 of their prompt in cache in all settings,
no request was preempted, and every setting returned a parsed tool call.

Changes to `lanes.py` (commit d96919f): FP8 with Marlin experts, the full cache, at most 8
lanes at once (8 × 131,072 tokens fit in 1.27M, so no lane can be preempted; the rest queue),
the model card's sampling (temperature 1.0, top_p 0.95) applied on the server because pi sends
none, cached-token counts in each row's usage, and a per-task thinking level (`minimal` 1,024,
`low` 2,048, `medium` 4,096, `high` 16,384 tokens per reply). Cost of the two tune runs:
about $1.30.

### Run 9, 2026-12-21: benchmark round 3

The round 2 tasks, timeouts and checks on the tuned server, two lanes per task: one with thinking
capped at 2,048 tokens per reply (`low`), one at 4,096 (`medium`). Prediction: with lanes three
times faster most lanes would finish inside their timeout, and the cap would matter less than
speed.

| task | baseline | round 2 | round 3 | turns | run s | out tok/s | cached |
|---|---|---|---|---|---|---|---|
| whole-feature | 0/3 | 0/2 | 0/2 | 71, 49 | 2401, 2401 | 41, 39 | 0.94, 0.92 |
| pure-logic | 0/5 | 0/2 | 0/2 | 49, 41 | 1801, 1801 | 42, 40 | 0.94, 0.91 |
| extract-maze | 1/1 | 0/2 | 1/2 | 52, 57 | 901, 729 | 31, 41 | 0.96, 0.96 |
| pure-logic-v2 | 0/1 | 0/2 | 1/2 | 65, 62 | 1801, 1801 | 45, 37 | 0.95, 0.95 |
| new-file-place | 0/2 | 0/2 (2/2) | 0/2 (2/2) | 34, 39 | 759, 745 | 38, 43 | 0.88, 0.95 |
| new-file-move | 1/2 | 1/2 | 2/2 | 49, 95 | 1501, 1276 | 44, 68 | 0.96, 0.97 |
| new-file-test | 0/2 | 1/2 | 1/2 | 49, 37 | 1501, 1501 | 45, 50 | 0.95, 0.94 |
| edit-shader-items | 0/2 | 1/2 | 2/2 | 36, 49 | 1501, 1501 | 24, 37 | 0.95, 0.93 |
| edit-probe-pass | 0/2 | 0/2 | 2/2 | 70, 61 | 1501, 1464 | 39, 41 | 0.95, 0.94 |
| edit-wiring | 0/2 | 0/2 | 0/2 | 53, 26 | 1501, 1501 | 53, 42 | 0.94, 0.91 |
| **total** | 2/22 | 3/20 (5/20) | 9/20 (11/20) | | | | |

Figures in brackets use the corrected new-file-place check. Turns, run seconds, output tokens per
second and cached share are per lane (`low`, `medium`). Wall 76.5 minutes for the 20 lanes, 8 at a
time; vLLM generated about 310 to 340 tokens per second in total with 8 requests running, and used 45%
of the cache.

The prediction held for the score and failed for the timeouts: 15 of 20 lanes still ran until
their timeout, and 6 of the 9 passes were lanes killed at it whose committed work passed. Lanes
took about two and a half times as many turns as in round 2 (median 49 against 18.5) but wrote 28K to 98K output tokens each. The
thinking cap made no difference (4/10 at `low`, 5/10 at `medium`, the same total output).

Both new-file-place lanes failed the check with "den count 0", as in round 2. The check requires
at least one den, and for level 1 seeds 1 and 19 no cell meets the API's den rule, which says to
return as many dens as exist; the reference solution (experiments 8277597) also fails, because it
fills up with cells that are not dead ends. The check now wants min(1 + level, qualifying dead
ends) distinct dens. A copy of the reference without its fill-up passes it (120 of 120 mazes), and
so do the bundles of all four new-file-place lanes from rounds 2 and 3. Running all ten checks on
the reference found one more mismatch that is only style: edit-probe-pass greps for
`function probeLight`, and the reference defines it as an arrow function.

After this round `start_tasks` defaults to a 3,600 s timeout (it was 1,200 s). Cost about $3.80
(the L40S container at $2.88 per hour for about 80 minutes); spend for the day $12 to $13, with
Modal's billing report lagging the last hour.

### Run 10, 2026-12-21: benchmark round 4, the int4 model

Round 3 again, with only the weights changed: QubridAI's W4A16 copy of Cascade-3 (int4 experts on
Marlin kernels) instead of FP8, and the corrected new-file-place check. Prediction: about 30%
more tokens per lane would finish more lanes inside their timeout, unless int4 hurt the code.

| task | round 3 (FP8) | round 4 (int4) | turns | run s | out tok/s | cached |
|---|---|---|---|---|---|---|
| whole-feature | 0/2 | 2/2 | 140, 88 | 2401, 2401 | 81, 49 | 0.95, 0.95 |
| pure-logic | 0/2 | 0/2 | 61, 51 | 1800, 1801 | 55, 49 | 0.95, 0.95 |
| extract-maze | 1/2 | 2/2 | 40, 40 | 661, 900 | 57, 47 | 0.96, 0.96 |
| pure-logic-v2 | 1/2 | 1/2 | 72, 39 | 1801, 1801 | 54, 56 | 0.95, 0.93 |
| new-file-place | 2/2 | 1/2 | 55, 37 | 1501, 867 | 52, 67 | 0.89, 0.95 |
| new-file-move | 2/2 | 2/2 | 55, 53 | 1500, 1501 | 56, 73 | 0.93, 0.96 |
| new-file-test | 1/2 | 2/2 | 38, 35 | 949, 1320 | 51, 55 | 0.96, 0.94 |
| edit-shader-items | 2/2 | 2/2 | 57, 75 | 1227, 1501 | 54, 53 | 0.94, 0.96 |
| edit-probe-pass | 2/2 | 1/2 | 85, 42 | 1501, 1500 | 47, 50 | 0.96, 0.94 |
| edit-wiring | 0/2 | 0/2 | 94, 28 | 1501, 1500 | 73, 33 | 0.95, 0.93 |
| **total** | 11/20 | 13/20 | | | | |

Round 3's column uses the corrected check. vLLM generated 394 to 445 tokens per second in total
with 8 lanes running (about 320 in round 3) and used about 17% of the cache. Lanes wrote 37,597 to
195,322 tokens; 8 of the 13 passes were lanes killed at their timeout. Thinking level again made
little difference (6/10 at `low`, 7/10 at `medium`). With two lanes per task the per-task changes
are noise; the total and the first passes of whole-feature are the reading. `lanes.py` now serves
the int4 model. Cost about $4 (83.5 minutes of the L40S container).

### Run 11, 2026-12-21: loading the passing lanes in a browser

Asked how the lanes could develop, test and verify before handing back, the first question was
what a pass had verified. The whole-feature check runs the test file the lane wrote. Both passing
whole-feature builds of round 4 failed to compile their display shader (`it.w === 1` in one, an
assignment to a `let` in the other). Then every passing lane of rounds 2 to 4 that edited
`game.js` was loaded, with the two unedited base refs as controls (both load clean), and every
passing new-file-test lane's test was run against the reference modules.

| round | checks' score | verified | lanes dropped |
|---|---|---|---|
| 2 | 5/20 | 3/20 | `022140b814df` (shader), `7818786f6834` (test never fails) |
| 3 | 11/20 | 8/20 | `3bf594c2691d` (undefined `rng`), `b27dac8c6e77` (buffer usage), `56d2437796ef` (shader) |
| 4 | 13/20 | 10/20 | `3200584f13aa`, `762839f0d1a4` (shaders), `8273fe28c917` (script error) |

`node --check` passed all of them: WGSL sits in template strings, and it parses these `.js` files
as scripts rather than modules. Cost: nothing on Modal.

### Run 12, 2026-12-22: the first two `ship_task` runs
The task was the whole monsters feature from `bench/lantern-monsters-slim`, two implement lanes,
with a gate of the task's check plus `load_check.mjs` in both modes. Before the first run the
reference solution passed that check and the start ref failed it (`check_ref.py`).

Run one was stopped after its test stage: the tests imported modules that exist only in the
solution. Lanes had cloned every branch. Rounds 3 and 4 had done the same; their saved logs show
which lanes read the solution's files. Rounds 1 and 2 have no saved logs.

Run two was stopped in its implement stage. The test lane had timed out after 230,658 output
tokens, <!-- @evidence[[results/ship.json#ship_runs_2026_12_22.1.test_lane_output_tokens]] -->
its source edits were discarded, and its edit to `ui_test.mjs` put into the gate a test that needs
a web server on a fixed port. It fails that way on the untouched start ref too.

Modal cost of both runs: $3.09.

### Run 13, 2026-12-22: `ship_task` on the rules module only
The task was `lantern-maze/web/monsters.js` and its test, with no wiring into the game. The test
lane timed out after 153,046 output tokens. <!-- @evidence[[results/ship.json#ship_runs_2026_12_22.2.test_lane_output_tokens]] -->
Its test asserts a build id bump, taken from the spec file and forbidden by the task, and reads
`web/build.json` from the repository root, where there is none. The run was stopped during the
implement stage. Modal spend for the day, all three runs included: $4.27. <!-- @evidence[[results/ship.json#modal_usd_2026_12_22]] -->

### Run 14, 2026-12-22: two lanes against a test the caller wrote
The task was `lantern-maze/web/monsters.js` alone, with `bench/monsters_gate.mjs` as the gate.
Before launch, on a CPU, the reference solution passed it and the start ref failed it. The lanes
ran 1,295 and 1,490 s. <!-- @evidence[[results/run14.json#lane_seconds.0]] -->
Re-run in a no-network jail, both modules passed, with 32,833 and 32,793 checks. <!-- @evidence[[results/run14.json#lanes.ddadccc838eb.checks]] -->
The server reported one pass and one fail, since that lane had also edited files it was told to
leave, and kept no bundle from either. Both modules were rebuilt from the lane logs
(`results/run14/`). The test then gained checks for random, spread-out placement and for a monster
at the player. Modal cost: $1.23. <!-- @evidence[[results/run14.json#modal_usd_run]] -->

### Run 15, 2026-12-22: small fixes and outline-and-fill on free GPUs
Two finish lines were set first: at least 7 of 10 small fixes from the repo owner's own projects, and a
`monsters.js` that with the outline costing under half the module's tokens.
The capped setup was named as the one to score for the first, before any of the ten had run.
Everything ran on Kaggle (two T4s, llama.cpp, a 4-bit copy of the model, six lanes at about 15 tokens
per second each). The code is in `kaggle/`; `ownbuild.py` holds the ten bug reports.

Ten fixes, one run per setup (tokens written):

| fix | capped at 4,096 tokens | uncapped |
|---|---|---|
| 0319e2dc | pass, 33,685 | pass, 30,010 |
| 23fd1f43 | pass, 80,053 | pass, 53,914 |
| 28517e2e | pass, 28,217 | pass, 26,424 |
| 3a1d1c01 | pass, 4,972 | pass, 3,384 |
| 5e2a071e | pass, 64,088 | pass, 33,992 |
| 5f5b3dcc | pass, 35,382 | pass, 31,175 |
| 60ec695f | fail, 45,999 | pass, 50,742 |
| 9d9f870c | pass, 17,896 | pass, 32,599 |
| a5f3837f | fail, 65,178 | pass, 47,162 |
| e44f32e4 | pass, 32,748 | pass, 20,761 |

Each task was confirmed to fail before the original fix and pass after it. Two test cases that the
report could not imply were left out. No logged command fetched the original fix.

On three public benchmark bugs, two from sympy and one from pytest, the capped setup passed 3 of 3; uncapped
failed the one of them it also ran in that job. A pylint bug ran in both setups and failed, but is not counted, because its
tests do not load here even with the real fix.

Outline-and-fill: the first job joined functions in one scope, so a repeated helper broke the module,
and its repair step ran out of tokens before answering. None of its 4 finished runs passed; the two
with thinking on ended 1 and 2 rules short. With both faults fixed, three runs took 2,314, 3,153 and
2,393 s and passed, passed and failed. The outline was 722 tokens and the small tests 462. The outline
alone meets the cost line (32% and 39%) and the two together do not (53% and 63%).

`lane_agent.py` now thinks without a cap by default. It has not run on the L40S. Cost: $0.

### Run 16, 2026-12-22: the ten fixes on the L40S
`lane_agent.py` replaced pi on the server. The ten bug reports of run 15 went out as ten lanes, eight
at a time, with no thinking cap, no check, and a limit of 1,000 s each. Each lane's bundle was then
graded against the hidden tests.

| fix | result | seconds | tokens |
|---|---|---|---|
| 28517e2e | pass | 435 | 23,970 |
| a5f3837f | pass | 650 | 64,806 |
| 9d9f870c | pass | 293 | 17,714 |
| 5f5b3dcc | pass | 534 | 32,434 |
| 60ec695f | fail | 472 | 27,845 |
| 0319e2dc | pass | 762 | 34,051 |
| 3a1d1c01 | pass | 93 | 4,876 |
| 5e2a071e | pass | 740 | 49,572 |
| e44f32e4 | pass | 503 | 31,101 |
| 23fd1f43 | pass | 832 | 61,303 |

Every lane submitted before the limit, and no logged command looked up an original fix. The GPU ran
for about 25 minutes. Two server faults showed up: parallel bundle downloads could return an error 500, and most
lanes sent the placeholder "SUMMARY" as their summary. Both were changed and deployed afterwards and
have not been exercised on the GPU. Modal cost: $1.28. <!-- @evidence[[results/l40s_fixes_2026_12_22.json#modal_usd]] -->

### Run 17, 2026-12-22: eleven bugs in an outside project, against Haiku
Eleven small bugs were found in `mahmoud/boltons`, each reproduced with a failing test. The same reports went
to pi-lanes (one lane each, uncapped thinking, 700 s limit, no check) and to headless Haiku 5.5 at low and at
medium effort, one attempt each. Hidden tests graded every patch: one for the reported example and one for the
rest of the report. "Full" means both pass, and so do the project's own 621 tests.

| agent | example | full | median s | longest s | tokens written | cost |
|---|---|---|---|---|---|---|
| pi-lanes | 10 of 11 | 9 of 11 | 140 | 700 | 220,250 | $1.44 <!-- @evidence[[results/boltons_vs_haiku_2026_12_22.json#arms.pi-lanes.usd]] --> |
| Haiku, low | 11 of 11 | 9 of 11 | 10 | 28 | 26,335 | $0.026 <!-- @evidence[[results/boltons_vs_haiku_2026_12_22.json#arms.haiku-low.usd]] --> |
| Haiku, medium | 11 of 11 | 10 of 11 | 12 | 135 | 54,485 | $0.046 <!-- @evidence[[results/boltons_vs_haiku_2026_12_22.json#arms.haiku-medium.usd]] --> |

Lane times leave out the wait for the GPU. The pi-lanes cost is an estimate: 30 minutes at $2.88 an hour, of
which 15 are the idle time before the GPU stops. Haiku's cost is the API price Claude Code reports. With no idle time and the
GPU held at the 500 tokens per second it peaked at in this run, 20,000 tokens per bug would still cost about 3 cents, roughly
eight times Haiku at medium effort.

One lane misspelled a directory name on its second command, then repeated the same failing read until it had
used all 250 steps; `lane_agent.py` has nothing that stops this. Two lanes ran out of time: one had already
written a correct fix, the other left a partial fix and a backup file. pi-lanes was the only agent to
handle one stated case, a month step past the last date.

Two things were corrected during the run. In the first Haiku batch a local Claude Code
add-on may have changed the effort level, and some commands were refused, so all 22 were run again with the add-on
off and the effort pinned; its scores were 7 (low) and 9 (medium), and
both batches are in the results file. Five commands were still refused in the second batch, and the low-effort
run on `fastomd`, a miss, reported that it could not run its tests for that reason. Two hidden checks were changed for every agent after the first grading,
because they asked for things the reports did not.

Every one of the eleven bugs already had an open pull request at `mahmoud/boltons` when the run took place, which was only
checked afterwards (#652, #630, #633, #709, #691, #842, #620, #688 and #869, #783, #722, #712). The lanes had network access;
a search of all eleven logs found no command that fetched anything. The Haiku runs had no network.

### Cost on your own hardware
An estimate, worked from the run above (`results/economics_2026_12_22.json`). An RTX 5090 drawing 575 W and writing 229 tokens per second,
a published figure for the previous Cascade model, takes 87 seconds to write the 20,023 tokens pi-lanes averaged per bug. At 18.64 cents per kWh that
is 0.26 cents of electricity, against 0.42 cents for Haiku at medium effort. A card bought at $6,499 to replace Haiku would pay for itself after about
1.5 million such bugs if power were free, and about 4 million with power counted. Prompt reading, idle power and the rest of the computer are left out.
Priced at Haiku's own rates, the tokens pi-lanes used would have cost $0.27, against $0.046 for Haiku's.

Hosting does not change the order. At OpenRouter's price for Qwen4 35B, a different open model of similar size ($0.02 per million tokens read, $0.15 written), the tokens
pi-lanes used would have cost about 2 cents per bug before any discount for cached text.

Post: https://muninn.austegard.com/blog/a-30b-open-model-against-haiku-on-small-bugs
