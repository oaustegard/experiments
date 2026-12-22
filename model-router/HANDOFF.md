# Nemotron 3.5 Decision 8B in place of Jev: handoff

Jev is a hosted decision model. The effort-escalator, a Claude Code hook, asks it how hard each message's work is (trivial, routine,
moderate or hard) and sets the turn's reasoning effort from the median rating: trivial and routine run at low, moderate at high, hard
at xhigh. The goal is to answer that question on a Mac with one 4-bit model that can also serve other heads or LoRAs.

These scores come from the 4-bit MLX weights expanded to bf16 and run with NVIDIA's PyTorch code on a cloud GPU. **MLX itself has not
been run, and nothing has been timed on a Mac.** "Same effort" means agreement with Jev on 1,076 turns from sessions the scored model
was not trained on (three folds, split by session). Details: [`RESULTS.md`](RESULTS.md), finding 13 and round 4.

| 4-bit weights | same effort as Jev |
|---|---|
| answering "routine" every time | 62.2% |
| untrained | 79.7% |
| calibrated: one temperature and three option offsets on the option logits | 84.0% |
| trained head on the final hidden state | 86.9% |
| trained head, shared read: the message is encoded once and several questions can use it | 86.2% |
| LoRA | 89.4% |

Start with the head: it leaves the model unchanged, so many heads can share it. Use the LoRA if the extra 2.5 points matter.

## Get the files

- **Code** is in this directory: `nemotron_data.py` (inputs), `nemotron_job.py` (feature and LoRA job for Modal, a paid cloud GPU
  service), `nemotron_head.py` (final heads), `student_fit.py` (scoring).
- **Private files** derive from session transcripts, so they are in the private repo `oaustegard/gpu-bridge-comms`, folder
  `stash/model-router/`. You need access to it. Its README lists the contents.
- **Models** are on Hugging Face: `pratikgx/NVIDIA-Nemotron-3.5-Decision-8B-mlx-4bit` (4.8 GB, the weights scored above) and, for
  training, `nvidia/NVIDIA-Nemotron-3.5-Decision-8B-BF16` (17 GB).

The private repo is 4.6 GB in full; these commands fetch only the stash. Run them in one folder:

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/oaustegard/experiments
git -C experiments sparse-checkout set model-router _lib
git clone --depth 1 --filter=blob:none --sparse https://github.com/oaustegard/gpu-bridge-comms
git -C gpu-bridge-comms sparse-checkout set stash
(cd gpu-bridge-comms/stash/model-router && shasum -a 256 -c SHA256SUMS)
mkdir -p experiments/model-router/data && cp -r gpu-bridge-comms/stash/model-router/data/. experiments/model-router/data/
cd experiments/model-router && cat data/nemotron_stash/adapter.safetensors.part* > data/nemotron_stash/adapter.safetensors
python3 student_fit.py --nemotron data/nemotron --pair "nemotron q4 LoRA - nemotron q4 head"
```

The last command needs numpy, scipy, torch and tokenizers. It should print effort 0.869 for `nemotron q4 head` and 0.894 for `nemotron q4 LoRA`.

## Next steps

1. **Check MLX against the stored logits.** The model reads in both directions, so stock `mlx_lm` generation gives wrong answers; use
   `decide_example.py` from the 4-bit repo (`pip install mlx-lm "transformers>=5.23"`). `data/nemotron_job/turns.json` holds `turns`
   and `spec`. For a row `t`, the request is `{"state": t["state"], "questions": {"effort": {"type": "choice", **spec}}}`. Compare
   the probabilities with the softmax of the same row of `data/nemotron/q4_state_sees_own_question_z.bin` (float32, 1732 x 4,
   trivial to hard). If more than a few of 50 rows pick a different rating, refit the head on MLX's own outputs.
2. **Time it.** Turns average 701 tokens and reach 2,515. A Jev call takes about 160 ms from a cloud container.
3. **Apply the head.** The files are `data/nemotron_stash/head_state_sees_own_question.npz` and, for the shared read,
   `head_state_sees_no_questions.npz`. The input is what `lm_head` receives at the last token (4,096 numbers) plus the four option
   logits with their mean removed; the formula is in the docstring of `nemotron_head.py`. `calib` in the same files is the calibration.
4. **Apply the LoRA.** The adapter has `<module>.lora_A.weight` (32 x in) and `<module>.lora_B.weight` (out x 32), scale 2. MLX-LM
   stores `lora_a` as in x 32 and `lora_b` as 32 x out, so transpose both. This conversion is untested. The final adapter trained on
   seven eighths of all sessions, test folds included, so it has no held-out score; 89.4% is the estimate from the three folds.
5. **Decide whether agreement is enough.** Nothing here shows that the chosen efforts are as good as Jev's. That needs hindsight labels
   from two judge models (RESULTS round 1), about $17 to rebuild.

To train again, copy `nemotron_job.py` to `data/nemotron_job/job.py` and run `modal run job.py::lora` in that folder; three folds cost about $2.
