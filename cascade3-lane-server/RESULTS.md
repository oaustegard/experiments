# RESULTS: Nemotron-Labs Cascade-3 as a multi-lane agent server on one L40S

The plan is an all-day inference endpoint on one Modal L40S (48 GB, $1.99/h) that many coding
agents share at once, each in its own "lane" (one concurrent conversation). This first
benchmark asks whether vLLM can serve Cascade-3-30B-A3B there, and how fast it starts, reads
long prompts, reuses them between turns and generates.

## Answer

It can, and reading prompts is fast enough that per-file cartridges (a file's model state
computed once and pasted in later, tested in `cascade3-cartridges/`) are not needed on this GPU. vLLM 0.35 served the bf16 checkpoint
converted to FP8 at load. It read a cold 11,245-token prompt to its first output token in
0.45 s, <!-- @evidence[[results/bench.json#/agent/1/turn1_ttft_median_s]] -->
and 16 sessions of 8K to 16K tokens at once at 44,467.3 prompt tokens per second. <!-- @evidence[[results/bench.json#/agent/16/turn1_prefill_tok_s_aggregate]] -->
On the second turn of each conversation the prefix cache served 0.826 of the prompt <!-- @evidence[[results/bench.json#/agent/16/prefix_cache_hit_rate_turn2]] -->
at 16 lanes. Generation ran at 140.1 tokens per second for one lane <!-- @evidence[[results/bench.json#/decode/1/aggregate_tok_s]] -->
and 798.7 in total across 32. <!-- @evidence[[results/bench.json#/decode/32/aggregate_tok_s]] -->
A cold start took 228.2 s <!-- @evidence[[results/bench.json#ready_s]] --> from container start to a
ready server. A tool call came back in OpenAI format through the `qwen3_coder` tool-call parser, which the model
card specifies for this model.

What would change this: longer contexts or more lanes than the 6.15 GiB of attention cache left
after the FP8 weights can hold (vLLM reported 509 cache blocks; this run did not find the limit), or answer quality after FP8 conversion, which this run did not measure.

## Findings

1. **The pi MCP server runs coding-agent lanes that take a git ref and return a git bundle.**
   `lanes.py` serves MCP tools that start pi coding-agent sessions in fresh clones of a
   repository and ref the caller names, commit each result, and serve it as a thin git bundle
   (only the lane's commit) at `/bundle/<job_id>`. The caller reads a short row per lane
   (result, SHA, diffstat, summary, a ready `fetch` command) and gets the work as branch
   `lanes/<job_id>` with one command, so it never types code or patches, and the server holds
   no credential that can write to GitHub.
   Five lanes cost the caller 451 characters of tool arguments. <!-- @evidence[[results/branches_test_3.json#caller_sent_chars]] -->
   An optional check command, run by the harness, sets pass or fail: two fix attempts passed
   and two controls that changed only a comment failed; a fetched bundle of 684 bytes applied
   cleanly to a fresh clone. (`results/branches_test_3.json`, run 5)
2. **Prefill is not the bottleneck on an L40S.** Cold turns at 1, 8 and 16 lanes read
   24,857 to 44,467 prompt tokens per second, against about 2,500 for the same model on an
   M5 Max (128 GB) under mlx_lm 0.32.2 on 2026-12-19 (`nemotron-cascade-3/web/`). Recomputing a 16K-token file set costs
   about half a second, so cartridges would save little here. (`results/bench.json` `agent`)
3. **Prefix caching works for this Mamba-attention hybrid in vLLM 0.35.** Turn 2 found 0.81 to
   0.86 of its prompt in cache. Its first token came after 0.13 s at one lane and 1.36 s at 16,
   against 0.45 s and 3.76 s (slowest session) for the cold turn 1. (`results/bench.json`)
4. **Generation per lane falls from 143 to 29 tokens per second between 1 and 32 lanes**
   while the total rises to 799. (Per-lane speed excludes the wait for the first token, so
   at one lane it is slightly above the 140.1 total.) (`results/bench.json` `decode`)
5. **Startup is the slow part: 228 s**, of which 114.5 s is vLLM's engine initialisation
   (memory profiling, KV allocation, warmup; 18.8 s of it compilation) and most of the rest
   is reading and converting the weights. (`results/bench.json` `vllm_log_tail`)


## Method

One Modal L40S, vLLM 0.35.0, the official bf16 weights converted to FP8 as they load
(`--quantization fp8`). The full serving command is `serve_cmd()` in `bench.py`: context
capped at 131,072 tokens, at most 64 concurrent sequences and 16,384 batched tokens, prefix
caching with `--enable-prefix-caching --enable-mamba-shared-prefix-checkpoint` (vLLM 0.35
no longer accepts the model card's `--mamba-cache-mode align`), Mamba state in fp32, the
model card's `nano_v3` reasoning parser and `qwen3_coder` tool-call parser. Thinking was
turned off per request with `chat_template_kwargs: {"enable_thinking": false}`.

Decode: 256 tokens per request with `ignore_eos`, at 1, 8, 16 and 32 concurrent requests.
Agent turns: 1, 8 and 16 sessions, each a different file order of the Python library
`requests` 2.32.3 (8K to 16K tokens) behind one shared system prompt, up to 128 generated
tokens per turn; turn 1 cold, turn 2 adds a ~1K-token pytest failure to the conversation. The
cache hit rate is the change in vLLM's `prefix_cache_hits_total` over the change in
`prefix_cache_queries_total`, read before and after each turn. The tool-call check gave the
model one `read_file` tool and asked about a file; it passed if the reply was a parsed call
with a path argument. Run with `bench.py::main` through claude-workspace's
`scripts/modal_relay.py`; about 5 minutes of L40S time, about $0.25.

## Log

### Run 1, 2026-12-20

vLLM 0.35.0 exited at startup: `unrecognized arguments: --mamba-cache-mode align`. Listed
`EngineArgs` fields with `bench.py::help_main` and replaced the flag.

### Run 2, 2026-12-20

Completed; the numbers above. Turn-1 cache hits at 8 and 16 lanes (0.13, 0.43) come from the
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
