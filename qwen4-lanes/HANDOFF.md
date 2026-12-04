# Handoff: Qwen4-35B-A3B lane-decode sweep on the M5 Max (2026-12-04)

For the agent on Oskar's M5 Max. Measure how aggregate decode speed of
Qwen4-35B-A3B (Q4_K_M GGUF, 36.0 GB) scales with concurrent lanes in stock
llama.cpp, at 1, 8, 16, 32 and 64 lanes. Compare the result with the
bandwidth estimate below and with Inkling 2 Mini's lane numbers on the same machine.
No code changes to llama.cpp. Expect about an hour, most of it the model download.

"Lanes" are concurrent sequences decoded together in one batch. The question is
whether Qwen4 gets the multi-lane speedup Inkling got from erisinky, using an engine
that already supports Qwen4.

## Model facts the estimate rests on

From `config.json` and the GGUF tensor table, read 2026-12-04:

- 40 layers: 30 Gated DeltaNet and 10 QSA (sparse attention, reads at most 2,048
  selected tokens per query). Only the 10 QSA layers keep a per-token KV cache.
- 256 routed experts per layer, top-8, plus one shared expert. Each expert is about
  1.9 MB at Q4_K.
- A 20.5B-parameter n-gram table (`per_layer_token_embd`, 14.1 GB at Q5_0). A token
  reads 16 rows of it, so it costs RAM but almost no bandwidth.
- Bytes read per decode step at Q4_K_M: 2.13 GB of weights every token uses (attention,
  DeltaNet, shared expert, output head, hyper-connections), plus 19.5 GB × (distinct
  experts touched per layer / 256).

## Estimate to test

Distinct experts per layer with B lanes and uniform random routing:
256 × (1 − (31/32)^B). Each lane also reads and writes about 180 MB of state per
step: the DeltaNet state (63 MB, fp32) both ways, plus QSA and indexer reads.

| lanes | distinct experts / layer | bytes per step | ideal speedup over 1 lane | aggregate at 555 GB/s, 100% / 50% efficiency |
|---|---|---|---|---|
| 1 | 8 | 2.9 GB | 1.0x | 190 / 95 tok/s |
| 8 | 57 | 7.9 GB | 2.9x | 560 / 280 |
| 16 | 102 | 12.8 GB | 3.6x | 690 / 350 |
| 32 | 163 | 20.3 GB | 4.6x | 875 / 440 |
| 64 | 222 | 30.6 GB | 6.1x | 1,160 / 580 |

Inkling 2 Mini on this Mac (erisinky lane engine, 2026-12-02): 36.6 / 170 / 281 / 444
tok/s aggregate at 1 / 8 / 16 / 32 lanes, and 827 at 64 (2026-11-28 sweep, indicative
only). The erisinky lane engine runs about 45–50% of the bandwidth roofline at 32 lanes.

## Predictions (fixed before the run)

| id | prediction | probability |
|---|---|---|
| P1 | batched-bench S_TG at 32 lanes is at least 4.0x its 1-lane S_TG | 0.6 |
| P2 | batched-bench S_TG at 64 lanes is at least 400 tok/s | 0.4 |
| P3 | 1-lane decode is between 50 and 130 tok/s | 0.6 |
| P4 | the real-text run at 32 lanes is at least as fast as batched-bench at 32 (routing locality) | 0.55 |
| P5 | going from 32 to 64 lanes raises aggregate decode by 1.1x to 1.5x | 0.6 |

## Steps

Run everything from the root of `oaustegard/experiments`, and run every GPU command
under an exclusive GPU lease, so no other job contends with it:

```sh
python3 -m _lib.gpulease status          # nothing else should hold the GPU
pmset -g | grep -i powermode             # record it in RESULTS.md
mkdir -p qwen4-lanes/results
```

### 0. llama.cpp and the model

Use a llama.cpp build from `master` dated 2026-12-03 or later; Qwen4 support landed on
release day. Record the commit (`llama-cli --version`). Build with Metal (the default on
macOS). Then fetch the model once:

```sh
llama-cli -hf ggml-org/Qwen4-35B-A3B-GGUF:Q4_K_M -p "hi" -n 8 -no-cnv
```

Run `llama-batched-bench --help` and check two things before step 1. First, whether
`-kvu` / `--kv-unified` exists. If it does, add it to every command below, because a
split cache gives each sequence a fixed share of `-c`. Second, how flash attention is
switched on (`-fa on` or `-fa`).

### 1. Synthetic sweep at short context

```sh
python3 -m _lib.gpulease run --exclusive --name qwen4-bb-short -- \
  llama-batched-bench -hf ggml-org/Qwen4-35B-A3B-GGUF:Q4_K_M \
    -c 65536 -b 2048 -ub 512 -fa on -ngl 99 \
    -npp 512 -ntg 128 -npl 1,8,16,32,64 \
  | tee qwen4-lanes/results/bb-short.txt
```

The `S_TG t/s` column is the aggregate decode rate. At 512 tokens of context, QSA
still reads every token, so this run measures weights and state traffic and not sparse
attention.

### 2. Synthetic sweep with an 8K shared prompt

```sh
python3 -m _lib.gpulease run --exclusive --name qwen4-bb-long -- \
  llama-batched-bench -hf ggml-org/Qwen4-35B-A3B-GGUF:Q4_K_M \
    -c 300000 -b 2048 -ub 512 -fa on -ngl 99 \
    -npp 8192 -ntg 128 -npl 1,8,32 -pps \
  | tee qwen4-lanes/results/bb-8k.txt
```

`-pps` prefills the prompt once and shares it across lanes. Past 2,048 tokens QSA
selects tokens instead of reading them all, and the indexer scans the whole context.
If allocation fails at 300,000 cells, lower `-c` until it loads and note the value.

### 3. Real text through llama-server

batched-bench feeds random token ids, so its expert routing is close to uniform
random. That is the estimate's assumption, but real prompts route with more locality
(Inkling touched 68 distinct experts per layer at 32 lanes, where random routing gives
112). This step sends real text, from slices of `METHODS.md`.

Terminal A (the server holds the lease for the whole run):

```sh
python3 -m _lib.gpulease run --exclusive --name qwen4-server -- \
  llama-server -hf ggml-org/Qwen4-35B-A3B-GGUF:Q4_K_M \
    --parallel 64 -c 65536 -fa on -ngl 99 --port 8080
```

Terminal B (the client does not use the GPU, so it takes no lease):

```sh
python3 qwen4-lanes/realtext_lanes.py --url http://127.0.0.1:8080 \
  --lanes 1,8,16,32,64 --n-predict 256 \
  --out qwen4-lanes/results/realtext.jsonl
```

Each lane gets a different prompt of about 350 tokens and decodes exactly 256 tokens
(`ignore_eos`). `agg_decode_tok_s` is total tokens over the slowest lane's decode time,
so it is conservative. Prompts go to `/completion` as raw text without the chat
template, so reasoning effort plays no part. Stop the server afterwards.

### 4. Optional: single stream with the MTP drafter

For reference against the 1-lane numbers. Restart the server with `--parallel 1
--spec-type draft-mtp --spec-draft-n-max 3` (the flags in the Hugging Face release
post), run `realtext_lanes.py --lanes 1`, and save to
`results/realtext-mtp.jsonl`. Skip it if the flags are rejected.

## Write-up

Write `qwen4-lanes/RESULTS.md`:

- One table per step: lanes against aggregate tok/s, per-lane tok/s and the speedup
  over 1 lane. Put the estimate's column and Inkling's numbers beside the measured
  ones.
- P1–P5, each marked held or failed, with the measured number it rests on.
- The llama.cpp commit, the power mode, the `-c`/`-kvu`/`-fa` flags actually used, and
  peak memory (Activity Monitor or `vmmap` on the server).
- If 1-lane decode comes in under 30 tok/s, stop after step 1 and say so. That would
  point at immature Qwen4 Metal kernels (Gated DeltaNet or QSA), and the lane numbers
  would then measure those kernels instead of the model.

Commit `results/` and `RESULTS.md` straight to `main` and push. Update the
`qwen4-lanes` row in the root `README.md` index with the headline numbers.
