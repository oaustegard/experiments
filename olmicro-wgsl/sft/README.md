# Olmicro SFT (instruction tuning for the page)

Full fine-tune of `allenai/olmicro-275m-base` on `HuggingFaceTB/smol-smoltalk` (Apache-2.0, 460k train
conversations built for sub-1B models), so the quantized result can answer chat prompts on the page.
Script: `train_sft.py`, pushed as one Kaggle script kernel (T4, internet on for the model, data and pip).
I did not blend tulu-3-sft-mixture: it is ODC-By (attribution terms) and 939k rows would not fit the time budget anyway.

## Chat template (the page must reproduce this exactly)

ChatML with the tokenizer's existing special tokens, so no embedding resize: `<|im_start|>` = 100264,
`<|im_end|>` = 100265. The tokenizer adds no BOS/EOS; encode every piece with `add_special_tokens=false`.

Per message, ids are concatenated from four separately tokenized pieces:

    [100264] + tok(role + "\n") + tok(content.strip()) + [100265] + tok("\n")

`role` is `system`, `user` or `assistant`; there is no default system prompt (smol-smoltalk has system messages
on about 3% of rows; use none unless wanted). No BOS and no `<|endoftext|>` is placed at the start.

Generation prompt for one user question q (ends after the assistant header, nothing after the `\n`):

    [100264] + tok("user\n") + tok(q) + [100265] + tok("\n") + [100264] + tok("assistant\n")

Multi-turn: concatenate the full turns (each with its trailing `\n`) then the generation prompt.
Stop when the model emits 100265 (`<|im_end|>`); 100257 (`<|endoftext|>`) is also treated as a stop.
Loss is on assistant `tok(content)` plus its `<|im_end|>` only (header, user/system turns and the trailing `\n` masked).

## Training design

- Data: shuffled all four train shards, tokenized, kept conversations of at most 1,024 tokens, stopped at a 60M-token budget
  (~120-140k conversations); one epoch, a second epoch only if the time budget allows (cap 2).
- Full fine-tune, fp32 master weights; fp16 autocast + GradScaler on T4 (no bf16 below sm80); gradient checkpointing; single GPU.
- AdamW (0.9, 0.95), wd 0.01 on matrices, peak lr 3e-5, 40 warmup steps, cosine to 10%, clip 1.0, ~49k padded tokens per step
  (length-bucketed micro-batches of at most 8,192 padded tokens, no packing: DeltaNet state would leak across conversations).
- The step count is fitted to a 5 h training budget after 30 measured steps (cosine runs over the fitted count).
- DeltaNet path: tries `pip install flash-linear-attention==0.5.2`, runs a real forward/backward probe in a subprocess,
  keeps fla only if it passes, else uninstalls it and uses the torch chunked path. The log line `DELTANET PATH:` says which.
- Checkpoint (fp32 safetensors + code + tokenizer) to `/kaggle/working/ckpt` every 20 min; only the final run
  returns files to `pull`, so `ckpt` appears only if the kernel dies after the last save and is deleted on success.
- Outputs: `final/` (model.safetensors fp32, config, modeling files, tokenizer) and `eval_log.json` (loss curve, tok/s,
  greedy answers to 10 fixed questions before and after, config).

## Fetch

    python3 /home/user/claude-workspace/scripts/kaggle_job.py status olmicro-sft-v1
    python3 /home/user/claude-workspace/scripts/kaggle_job.py logs olmicro-sft-v1 --tail 40
    python3 /home/user/claude-workspace/scripts/kaggle_job.py pull olmicro-sft-v1 /home/user/olmicro-sft-out/

(`pip install kagglesdk requests` first.) Local smoke test: `SMOKE=1 GEN_NEW=6 MAX_LEN=128 OLMICRO_DIR=<release dir> SFT_OUT=<dir> python3 train_sft.py`.
