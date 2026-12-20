# RESULTS: Nemotron-Labs Cascade-3 as a multi-lane agent server on one L40S

The plan is an all-day inference endpoint on one Modal L40S (48 GB, $1.99/h) that many coding
agents share at once, each in its own "lane" (one concurrent conversation). This first
benchmark asks whether vLLM can serve Cascade-3-30B-A3B there, and how fast it starts, reads
long prompts, reuses them between turns and generates.

## Answer

It can, and reading prompts is fast enough that the per-file cartridges tested in
`cascade3-cartridges/` are not needed on this GPU. vLLM 0.35 served the bf16 checkpoint
converted to FP8 at load. It read a cold 11,245-token prompt to its first output token in
0.45 s, <!-- @evidence[[results/bench.json#/agent/1/turn1_ttft_median_s]] -->
and 16 such sessions at once at 44467.3 prompt tokens per second. <!-- @evidence[[results/bench.json#/agent/16/turn1_prefill_tok_s_aggregate]] -->
On the second turn of each conversation the prefix cache served 0.826 of the prompt <!-- @evidence[[results/bench.json#/agent/16/prefix_cache_hit_rate_turn2]] -->
at 16 lanes. Generation ran at 140.1 tokens per second for one lane <!-- @evidence[[results/bench.json#/decode/1/aggregate_tok_s]] -->
and 798.7 in total across 32. <!-- @evidence[[results/bench.json#/decode/32/aggregate_tok_s]] -->
A cold start took 228.2 s <!-- @evidence[[results/bench.json#ready_s]] --> from container start to a
ready server. Tool calls came back in OpenAI format through the `qwen3_coder` parser.

What would change this: longer contexts or more lanes than the 6.15 GiB of KV cache left after
FP8 weights can hold, or answer quality after FP8 conversion, which this run did not measure.

## Findings

1. **Prefill is not the bottleneck on an L40S.** Cold turns at 1, 8 and 16 lanes read
   24,857 to 44,467 prompt tokens per second, against about 2,500 for the same model on an
   M5 Max under mlx_lm (`nemotron-cascade-3/web/`). Recomputing a 16K-token file set costs
   about half a second, so cartridges would save little here. (`results/bench.json` `agent`)
2. **Prefix caching works for this hybrid in vLLM 0.35.** Turn 2 hit 0.81 to 0.86 of its
   prompt in cache and started in 0.13 s at one lane and 1.36 s at 16. (`results/bench.json`)
3. **Generation per lane falls from 143 to 29 tokens per second between 1 and 32 lanes**
   while the total rises to 799. (`results/bench.json` `decode`)
4. **Startup is the slow part: 228 s**, of which 114.5 s is vLLM's engine initialisation
   (memory profiling, KV allocation, warmup; 18.8 s of it compilation) and most of the rest
   is reading and converting the weights. (`results/bench.json` `vllm_log_tail`)
5. **vLLM 0.35 rejects the model card's `--mamba-cache-mode align`.** The prefix-cache options
   for Mamba models are now `enable_mamba_shared_prefix_checkpoint`, `mamba_block_size` and
   related fields of `EngineArgs`; this run used the first. (Run 1, `bench.py`)

## Method

One Modal L40S, vLLM 0.35.0, the official bf16 weights converted with `--quantization fp8` at
load, context capped at 131,072 tokens, `--max-num-seqs 64`, `--max-num-batched-tokens
16384`, prefix caching with shared-prefix Mamba checkpoints, fp32 Mamba state, the
`nano_v3` reasoning parser and the `qwen3_coder` tool parser; thinking off per request.
Decode: 256 forced tokens per request at 1, 8, 16 and 32 concurrent requests. Agent turns:
1, 8 and 16 sessions, each a different file order of `requests` 2.32.3 source (8K to 16K
tokens) behind one shared system prompt; turn 1 cold, turn 2 adds a ~1K-token pytest failure;
cache hit rate from vLLM's `prefix_cache_hits_total` over `prefix_cache_queries_total`. One
tool call with a `read_file` tool. Run with `bench.py::main` through the hub's Modal relay;
about 5 minutes of L40S time.

## Log

### Run 1, 2026-12-20

vLLM 0.35.0 exited at startup: `unrecognized arguments: --mamba-cache-mode align`. Listed
`EngineArgs` fields with `bench.py::help_main` and replaced the flag.

### Run 2, 2026-12-20

Completed; the numbers above. Turn-1 cache hits at 8 and 16 lanes (0.13, 0.43) come from the
shared system prompt and sessions whose file orders begin alike.
