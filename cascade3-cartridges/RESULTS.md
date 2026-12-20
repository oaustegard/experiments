# RESULTS: per-file KV cartridges for Nemotron-Labs Cascade-3

A cartridge is the model state a file leaves behind, computed once and stored, so that a later
prompt containing the file can paste that state in instead of reading the file again (the
prefill). [Inkling 2 Mini's `.ikv` cartridges](https://eriskii.net/research/inkling-ikv) do this
for a transformer whose attention layers use no position encoding, so a file's attention keys
and values (its KV) are the same wherever the file sits. Nemotron-Labs Cascade-3-30B-A3B is a
hybrid of 23 Mamba2 layers, 23 mixture-of-experts layers and 6 attention layers, and its
attention also uses no position encoding. The Mamba2 layers carry a fixed-size running state
instead of a KV cache. This experiment asks whether cartridges work on that model, in two forms:
a full cartridge (the file's attention KV plus its effect on the Mamba state) and an
attention-only cartridge (the KV alone, with the Mamba state left as if the file were absent).

## Answer

Full cartridges work with a visible loss; attention-only cartridges lose most of the detail.
On 54 automatically graded questions about four sets of source files (a function's parameters,
which file defines a name, a constant's value), the model answered
37 of 54 after reading the files normally, <!-- @evidence[[results/summary.json#correct.true]] -->
28 of 54 from full cartridges, <!-- @evidence[[results/summary.json#correct.compose]] -->
16 of 54 from attention-only cartridges <!-- @evidence[[results/summary.json#correct.attnonly]] -->
and 7 of 54 with no files. <!-- @evidence[[results/summary.json#correct.none]] -->
The bf16 arithmetic alone moves results a little: prefilling the same tokens in different
chunks, which is exact in real arithmetic,
flipped the grade of 4 of the 54 answers. <!-- @evidence[[results/summary.json#grade_flips_true_vs_chunked]] -->
Measured as the median KL divergence from a normal read over the answer tokens, and against what
chunking alone causes, full cartridges sit 16.4 times higher <!-- @evidence[[results/summary.json#kl_ratio_to_noise.compose]] -->
and attention-only cartridges 88.2 times higher. <!-- @evidence[[results/summary.json#kl_ratio_to_noise.attnonly]] -->
Attention-only cartridges listed a function's parameters correctly 2 times in 32, against 11 for
full cartridges and 15 after a normal read.

What would change this: repairing the first three tokens of each pasted file, whose
convolution saw the wrong neighbours (finding 3), or an evaluation set larger than 54
questions, each answered once per arm.

## Findings

1. **Full cartridges lose about a quarter of the accuracy.** 28 of 54 against 37 of 54 for
   a normal read and 39 of 54 for the noise-floor arm (the same tokens read in other chunks);
   median answer-token KL 0.0771 <!-- @evidence[[results/summary.json#kl_answer_median.compose]] -->
   against 0.0047 for the noise floor. <!-- @evidence[[results/summary.json#kl_answer_median.true_chunked]] -->
   (`results/summary.json`)
2. **Attention-only cartridges keep which file says what, and lose what it says.** "Which
   file defines X": 8 of 12, beside 7 for full cartridges. Parameter lists: 2 of 32, beside 11.
   Constants: 6 of 10, beside 10. On the 120-token summary of each context the two were close
   (median-token KL 0.30 to 0.81 for full, 0.40 to 0.93 for attention-only). The detail the
   attention layers retrieve seems to depend on Mamba state that has read the file.
   (`results/summary.json` `by_type`, `summary_kl`)
3. **The error compounds with each pasted file.** Relative error of the full cartridges'
   Mamba state against a normal read's: 0.19 for the two-file context, 0.19 and 0.26 for the two
   three-file contexts, 0.44 for the ten-file context; the noise-floor arm stays at 0.016 to
   0.025. Each file is compiled without the files before it, so its deeper layers see
   different inputs, and the first three tokens of each file pass through Mamba's
   four-token convolution next to the header's last tokens instead of the previous file's.
   (`results/summary.json` `state_relerr`)
4. **The model did not answer these from memory.** With no files it got 7 of 54, and 0 of 14
   on code written in the week of the test. That code followed the same order: 7 of 14 after a normal
   read, 4 from full cartridges, 3 from attention-only. (`results/summary.json` `accuracy_by_context`)
5. **A cartridge costs 46.7 to 92.0 MB: 46 MB of Mamba state plus the file's attention KV.**
   Attention KV is 6.0 KB per token; <!-- @evidence[[results/summary.json#kv_kb_per_token]] -->
   the Mamba state adds a fixed 46.0 MB per file in fp32, <!-- @evidence[[results/summary.json#mamba_mb_per_file]] --> so
   small files cost far more as cartridges than as text. (`results/summary.json`)
6. **Cascade-3's plain-PyTorch Mamba path gives most heads the wrong parameters.** In each
   Mamba layer the 64 heads share, in 8 groups, the B and C vectors that write tokens into the
   state and read it out. The CUDA kernels
   the model was trained with give each group 8 consecutive heads; the remote code's PyTorch
   fallback cycles through the groups instead (`.repeat` where `.repeat_interleave` belongs), so
   56 of 64 heads read the wrong group.
   On `requests/sessions.py` that path scores 11.484 nats per token, <!-- @evidence[[results/summary.json#sanity.nll_nvidia_grouping]] -->
   against 2.088 with the kernels' grouping. <!-- @evidence[[results/summary.json#sanity.nll_correct_grouping]] -->
   NVIDIA fixed the same line in Nemotron-3-Nano-30B's repo on 2025-12-15
   ([commit 4a31ff1](https://huggingface.co/nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B-BF16/commit/4a31ff1b4fdffee9cba50ce7844ac6708e1a485f));
   Cascade-3 shipped the old file. Read from their source, vLLM, SGLang, MLX and llama.cpp use
   the kernels' grouping. (`results/summary.json` `sanity`, from `results/sanity.json`)

## Method

**Model.** `nvidia/Nemotron-Labs-Cascade-3-30B-A3B`, official bf16 weights, on one Modal
A100-80GB. NVIDIA ships the model's code as `modeling_nemotron_h.py`, which transformers loads
with `trust_remote_code`; that code cannot resume a multi-token prefill from a saved Mamba state.
The experiment therefore runs the model through `cart.py` (the driver), a plain-PyTorch forward
pass that calls the model's own layers and keeps each layer's state explicit. It uses the CUDA
kernels' head-to-group mapping (finding 6). The remote code imports one symbol from mamba_ssm;
`stubs/` supplies it in PyTorch so the code imports without the CUDA package.
`test_cart.py` checks the driver on CPU against a tiny random model built from the same remote
code: the chunked scan against a step-by-step recurrence, resumed against one-shot prefill, and,
with the driver switched to the remote code's grouping, the driver against the remote code's
own forward (all within 4e-6). On the real weights, the driver differs from the remote code
with the grouping fix applied by a mean KL of 0.0163, <!-- @evidence[[results/summary.json#sanity.driver_vs_patched_nvidia_mean_kl]] -->
which is bf16 rounding between two implementations, about three times the chunking noise floor.

**Contexts.** A fixed header (system prompt and one user line), then source files as fenced
blocks, then a question. Four contexts: ten small files of the `requests` 2.32.3 library (8,506
tokens), two large `requests` files (12,833), three mixed `requests` files (13,011), and three files written 2026-12-15 to 2026-12-20
(10,178): `modal-relay/server.py`, `modal-relay/test_server.py` and this experiment's
`cart.py`.

**Arms.**
- `true` (a normal read): the files prefilled one after another after the header.
- `true_chunked`: the same tokens prefilled in 2,048-token chunks that ignore file boundaries.
  This is exact in real arithmetic, so its distance from `true` is the bf16 noise floor.
- `compose` (full cartridge): each file compiled once after the header; pasted by
  concatenating the header's attention KV (once) and each file's and composing the Mamba state per head. A Mamba2 head's state is
  affine in its starting state over a file: h_end = exp(Σ dt·A)·h_start + S_file, where A is
  the head's fixed decay rate, dt the per-token step size the file produced, and S_file the
  state the file leaves when started from zero. Pasting applies that per file in order; the
  conv state (the last three inputs of Mamba's four-token convolution) comes from the last
  file. The first file's state is exact by construction.
- `attnonly`: the same attention KV; Mamba and conv state left as after the header.
- `none`: the header alone.

**Metrics.** 54 questions generated from each file's AST and graded automatically: a
function's parameter list (32), which file defines a name (12), a module constant's value
(10), 13 or 14 per context. Grading: a parameter list must match the source's names in
order; a which-file answer must name only the right file; a constant must equal the source
literal after stripping quotes. Greedy decoding with thinking off, one answer per arm. Per question, the KL from `true` to each arm over
`true`'s answer tokens, teacher-forced; the same over a 120-token summary of each context;
and the relative norm error of each arm's Mamba state against `true`'s.

**Cost.** Three runs (see Log) and a sanity run, $1.88 on Modal's billing report;
the final run took 701 s <!-- @evidence[[results/summary.json#run_seconds]] --> including model load.

**Reproduce.** From this directory, through claude-workspace's Modal relay:
`modal_relay.py --dir . --out results/ -- run --detach job.py::main` for the arms,
`-- run job.py::sanity_main` for the grouping check (it patches the downloaded remote code
in the weights Volume), then `python3 summarize.py`. The CPU check: `test_cart.py` with
`NEMH_PKG` set to a directory that contains the remote code as package `nemh`.

## Log

### Run 1, 2026-12-20

All four arms except the noise floor. Same accuracy and KL as the final run for every shared
arm (greedy decoding, same inputs). The two sanity checks failed on a stale file key; a
separate sanity run (`job.py::sanity_main`) patched the remote code's grouping and produced
`results/sanity.json`.
The resumed-versus-one-shot KL at one position, 0.0281, <!-- @evidence[[results/summary.json#sanity.oneshot_vs_resumed_kl_last]] -->
was within 3x of the full cartridge's answer KL, so the next run added a noise-floor arm. Results in
`results/results_run1.json`.

### Run 2, 2026-12-20

Added the noise floor as one prefill pass over all files. Ran out of memory on the A100-80GB
at the 12,833-token context, after finishing the first context.

### Run 3, 2026-12-20

Noise floor as 2,048-token chunks. Completed in 701 s. The noise floor scored 39 of 54 against
37 for `true`; the grades of 4 answers flipped between the two, and
9 of 54 answers differed in wording. <!-- @evidence[[results/summary.json#answers_differ_true_vs_chunked]] -->
Two predictions were written before the runs. That cartridges would fit Cascade-3 better than
expected: true for full cartridges, with a 24% accuracy loss. That attention-only cartridges
would keep exact lookup and lose gist: wrong, they kept which-file answers and lost parameter
lists and constants.
