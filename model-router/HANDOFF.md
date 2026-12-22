# Nemotron 3.5 Decision 8B as a local stand-in for Jev: handoff

Goal: answer the effort-escalator's question ("how hard is the work this message asks for?") on a Mac, with one 4-bit
decision model that can also serve other heads or LoRAs. Results: [`RESULTS.md`](RESULTS.md), finding 13 and round 4.

| 1,076 held-out turns, 4-bit weights | same effort as Jev |
|---|---|
| always routine | 62.2% |
| untrained | 79.7% |
| four-number calibration | 84.0% |
| trained head | 86.9% |
| trained head, shared read (one pass for several questions) | 86.2% |
| LoRA | 89.4% |

## What is where

- **Code**: this directory. `nemotron_data.py` (inputs), `nemotron_job.py` (Modal: features, LoRA, adapter), `nemotron_head.py`
  (final heads), `student_fit.py` (all scoring), `results/nemotron.json` (scores).
- **Private files**: `stash/model-router/` in the private repo `oaustegard/gpu-bridge-comms`, because they derive from session
  transcripts. Its `README.md` lists every file with a checksum. It holds the model input (`turns.json`: state, Jev's
  probabilities, fold, validation flag), the readout states and logits, the LoRA's held-out predictions, the final heads and
  the final LoRA adapter.
- **Models**, from Hugging Face: `pratikgx/NVIDIA-Nemotron-3.5-Decision-8B-mlx-4bit` (the 4-bit weights scored here) and
  `nvidia/NVIDIA-Nemotron-3.5-Decision-8B-BF16` (NVIDIA's code, prompt template and tokenizer).

## Put the private files back

The private repo is 4.6 GB in full, so clone only its `stash` folder:

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/oaustegard/gpu-bridge-comms
git -C gpu-bridge-comms sparse-checkout set stash
cp -r gpu-bridge-comms/stash/model-router/data/. experiments/model-router/data/
cat experiments/model-router/data/nemotron_stash/adapter.safetensors.part* > experiments/model-router/data/nemotron_stash/adapter.safetensors
cd experiments/model-router && python3 student_fit.py --nemotron data/nemotron --pair "nemotron q4 LoRA - nemotron q4 head"
```

The last command needs numpy, scipy, torch and tokenizers, and should print 0.869 for `nemotron q4 head` and 0.894 for `nemotron q4 LoRA`.

## Next steps

1. **Check MLX against the stored numbers.** The model is bidirectional, so stock `mlx_lm` generation gives wrong answers. Use the
   `decide_example.py` in the 4-bit repo. Run 20 rows of `turns.json` and compare the four option logits with
   `data/nemotron/q4_state_sees_own_question_z.bin` (float32, 1732 x 4, trivial to hard, same row order). The scores here come from
   the same weights expanded to bf16 in PyTorch, so small differences are expected; MLX itself has not been run.
2. **Time it.** Turns average 701 tokens and reach 2,515. Jev takes about 160 ms from a cloud container.
3. **Apply the head.** Take the input of `lm_head` at the readout token (4,096 numbers) and the four option logits with their mean
   removed. The formula is in the docstring of `nemotron_head.py`. Heads are fitted to these logits, so refit if step 1 shows a real gap.
4. **Or apply the LoRA.** The adapter has `<module>.lora_A.weight` (32 x in) and `<module>.lora_B.weight` (out x 32), scale 2. MLX-LM
   stores `lora_a` as in x 32 and `lora_b` as 32 x out, so transpose both. This conversion is untested. The final adapter
   trained on every session except the validation ones (an eighth), so it has no held-out score of its own; 89.4% is the three-fold estimate.
5. **Decide whether agreement is enough.** All of this measures agreement with Jev. Whether the effort choices are as good needs
   the judges' labels (about $17 to rebuild).

Training again: `python3 nemotron_data.py` rebuilds the Modal job directory from `data/turns.jsonl` (made by `extract.py` from the
transcripts, not stashed because some records may hold credentials). With the stashed `data/nemotron_job/turns.json`, copy `nemotron_job.py`
to `data/nemotron_job/job.py` and run `modal run job.py::lora` there; three folds cost about $2.
