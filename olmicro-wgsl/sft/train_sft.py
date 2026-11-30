"""Supervised instruction tuning of allenai/olmicro-275m-base on smol-smoltalk.

Self-contained: pushed to Kaggle as one script kernel (scripts/kaggle_job.py push ... --accel gpu --internet).
Locally, SMOKE=1 runs a few steps on CPU with OLMICRO_DIR pointing at a checkout of the release.

ChatML template with the tokenizer's existing <|im_start|> (100264) / <|im_end|> (100265); see README.md.
Loss on assistant content + its <|im_end|> only.
"""
import os, sys, time, json, math, random, subprocess, shutil
from pathlib import Path

SMOKE = os.environ.get("SMOKE") == "1"
OUT = Path(os.environ.get("SFT_OUT", "/kaggle/working"))
MODEL_ID = "allenai/olmicro-275m-base"
DATA_ID = "HuggingFaceTB/smol-smoltalk"
MAX_LEN = int(os.environ.get("MAX_LEN", 256 if SMOKE else 1024))
TOKEN_BUDGET = int(os.environ.get("TOKEN_BUDGET", 60_000_000))      # real (non-pad) tokens, cap on data
TIME_BUDGET_S = float(os.environ.get("TIME_BUDGET_S", 5.0 * 3600))  # training wall clock; step count is fitted to it
MB_TOKENS = int(os.environ.get("MB_TOKENS", 1024 if SMOKE else 8192))   # padded tokens per micro-batch
STEP_TOKENS = int(os.environ.get("STEP_TOKENS", 4096 if SMOKE else 49152))  # padded tokens per optimizer step
LR = float(os.environ.get("LR", 3e-5)); WARMUP = int(os.environ.get("WARMUP", 3 if SMOKE else 40)); MIN_LR_FRAC = 0.1
CKPT_EVERY_S = 20 * 60
MAX_STEPS_SMOKE = int(os.environ.get("SMOKE_STEPS", 6))
SEED = 0

IM_START, IM_END, EOT, PAD = 100264, 100265, 100257, 100277

QUESTIONS = [
    "What is the capital of France?",
    "Explain in two sentences why the sky is blue.",
    "Write a Python function that returns the n-th Fibonacci number.",
    "Give me three tips for a job interview.",
    "What is 17 times 23?",
    "Summarize the plot of Romeo and Juliet in one paragraph.",
    "Translate 'Good morning, how are you?' into Spanish.",
    "What is the difference between a list and a tuple in Python?",
    "Write a short poem about autumn.",
    "Why do we need to sleep?",
]


def log(*a):
    print(*a, flush=True)


def sh(cmd, check=False):
    log("$", cmd)
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    log((r.stdout + r.stderr)[-1500:])
    if check and r.returncode:
        raise RuntimeError(cmd)
    return r.returncode


# ---------------------------------------------------------------- template
def encode_chat(tok, messages, max_len):
    """ChatML ids and labels. Each turn: <|im_start|> + tok(role+"\\n") + tok(content) + <|im_end|> + tok("\\n").
    Labels are the ids for assistant content and its <|im_end|>; everything else -100."""
    ids, lab = [], []
    nl = tok.encode("\n", add_special_tokens=False).ids
    for m in messages:
        role, content = m["role"], m["content"].strip()
        head = [IM_START] + tok.encode(role + "\n", add_special_tokens=False).ids
        body = tok.encode(content, add_special_tokens=False).ids + [IM_END]
        ids += head + body + nl
        if role == "assistant":
            lab += [-100] * len(head) + body + [-100] * len(nl)
        else:
            lab += [-100] * (len(head) + len(body) + len(nl))
        if len(ids) > max_len:
            return None
    if not any(x != -100 for x in lab):
        return None
    return ids, lab


def prompt_ids(tok, question):
    nl = tok.encode("\n", add_special_tokens=False).ids
    return ([IM_START] + tok.encode("user\n", add_special_tokens=False).ids
            + tok.encode(question, add_special_tokens=False).ids + [IM_END] + nl
            + [IM_START] + tok.encode("assistant\n", add_special_tokens=False).ids)


# ---------------------------------------------------------------- data
def build_data(tok, model_dir):
    import pyarrow.parquet as pq
    from huggingface_hub import hf_hub_download
    shards = [0] if SMOKE else [0, 1, 2, 3]
    convs = []
    for s in shards:
        p = hf_hub_download(DATA_ID, f"data/train-0000{s}-of-00004.parquet", repo_type="dataset")
        convs += pq.read_table(p, columns=["messages"]).column("messages").to_pylist()
        log(f"shard {s}: {len(convs)} conversations so far")
    rng = random.Random(SEED)
    rng.shuffle(convs)
    if SMOKE:
        convs = convs[:600]
    exs, total, dropped = [], 0, 0
    for c in convs:
        e = encode_chat(tok, c, MAX_LEN)
        if e is None:
            dropped += 1
            continue
        exs.append(e)
        total += len(e[0])
        if total >= TOKEN_BUDGET:
            break
    ntrain = sum(sum(1 for x in l if x != -100) for _, l in exs)
    log(f"kept {len(exs)} conversations, {total} tokens ({ntrain} trained), dropped {dropped} (> {MAX_LEN} tokens or no assistant)")
    return exs, total, ntrain


def make_batches(exs, rng):
    """Length-bucketed micro-batches under MB_TOKENS padded tokens, grouped in lists of micro-batches per optimizer step."""
    idx = list(range(len(exs)))
    rng.shuffle(idx)
    mbs = []
    CH = 512
    for i in range(0, len(idx), CH):
        chunk = sorted(idx[i:i + CH], key=lambda j: len(exs[j][0]))
        cur, mx = [], 0
        for j in chunk:
            L = len(exs[j][0])
            if cur and max(mx, L) * (len(cur) + 1) > MB_TOKENS:
                mbs.append(cur); cur, mx = [], 0
            cur.append(j); mx = max(mx, L)
        if cur:
            mbs.append(cur)
    rng.shuffle(mbs)
    steps, cur, t = [], [], 0
    for mb in mbs:
        cur.append(mb); t += max(len(exs[j][0]) for j in mb) * len(mb)
        if t >= STEP_TOKENS:
            steps.append(cur); cur, t = [], 0
    if cur:
        steps.append(cur)
    return steps


def collate(exs, mb, dev):
    import torch
    L = max(len(exs[j][0]) for j in mb)
    ids = torch.full((len(mb), L), PAD, dtype=torch.long)
    lab = torch.full((len(mb), L), -100, dtype=torch.long)
    att = torch.zeros((len(mb), L), dtype=torch.long)
    for r, j in enumerate(mb):
        a, b = exs[j]
        ids[r, :len(a)] = torch.tensor(a); lab[r, :len(b)] = torch.tensor(b); att[r, :len(a)] = 1
    return ids.to(dev), lab.to(dev), att.to(dev)


# ---------------------------------------------------------------- model helpers
def lm_loss_sum(model, ids, lab, att, amp_dtype, dev):
    """Sum of token NLL over labelled positions (hidden states -> lm_head only where labelled, saves logits memory)."""
    import torch
    import torch.nn.functional as F
    with torch.autocast(device_type="cuda", dtype=amp_dtype, enabled=amp_dtype is not None and dev == "cuda"):
        h = model.model(input_ids=ids, attention_mask=att, use_cache=False).last_hidden_state
        tgt = lab[:, 1:]
        sel = tgt != -100
        hs = h[:, :-1][sel]
        logits = model.lm_head(hs)
    return F.cross_entropy(logits.float(), tgt[sel], reduction="sum"), int(sel.sum())


@__import__("torch").no_grad()
def greedy_answers(model, tok, dev, amp_dtype, max_new=int(os.environ.get("GEN_NEW", 96))):
    import torch
    model.eval()
    outs = []
    for q in QUESTIONS:
        ids = prompt_ids(tok, q)
        gen = []
        for _ in range(max_new):
            x = torch.tensor([ids + gen], device=dev)
            with torch.autocast(device_type="cuda", dtype=amp_dtype, enabled=amp_dtype is not None and dev == "cuda"):
                lg = model(input_ids=x, use_cache=False).logits[0, -1]
            nxt = int(lg.argmax())
            if nxt in (IM_END, EOT):
                break
            gen.append(nxt)
        outs.append({"question": q, "answer": tok.decode(gen, skip_special_tokens=False)})
        log(f"  Q: {q}\n  A: {outs[-1]['answer'][:300]!r}")
    model.train()
    return outs


def save_model(model, model_dir, path, tok):
    path = Path(path); tmp = Path(str(path) + ".tmp")
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    from safetensors.torch import save_file
    sd = {k: v.detach().float().cpu().contiguous() for k, v in model.state_dict().items()}
    save_file(sd, str(tmp / "model.safetensors"), metadata={"format": "pt"})
    for f in ["config.json", "configuration_olmicro.py", "modeling_olmicro.py", "tokenizer.json", "tokenizer_config.json"]:
        shutil.copy(Path(model_dir) / f, tmp / f)
    if path.exists():
        shutil.rmtree(path)
    tmp.rename(path)


FLA_PROBE = r'''
import sys, time, torch
from transformers import AutoModelForCausalLM
d = sys.argv[1]
m = AutoModelForCausalLM.from_pretrained(d, trust_remote_code=True, dtype=torch.float32).cuda()
print("fla path:", m.model.layers[0].linear_attn.chunk_gated_delta_rule.__module__ if hasattr(m.model.layers[0], "linear_attn") else "?")
x = torch.randint(0, 100000, (4, 512)).cuda()
for dt in (torch.float16,):
    t = time.time()
    with torch.autocast("cuda", dtype=dt):
        out = m(input_ids=x, labels=x)
    out.loss.backward()
    torch.cuda.synchronize()
    ok = all(torch.isfinite(p.grad).all() for p in m.parameters() if p.grad is not None)
    print("probe", dt, "loss", out.loss.item(), "finite grads", ok, "sec", time.time() - t)
    assert ok and torch.isfinite(out.loss)
'''


def main():
    import torch
    t0 = time.time()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    log("torch", torch.__version__, "device", dev, "gpus", torch.cuda.device_count())
    if dev == "cuda":
        log(torch.cuda.get_device_name(0), "capability", torch.cuda.get_device_capability(0))
    OUT.mkdir(parents=True, exist_ok=True)

    model_dir = os.environ.get("OLMICRO_DIR")
    if not model_dir:
        sh("pip install -q 'transformers>=5.12,<5.16' 2>&1 | tail -3")
        from huggingface_hub import snapshot_download
        model_dir = snapshot_download(MODEL_ID)
    log("model dir", model_dir)

    fla_path = "torch chunked (no fla)"
    if dev == "cuda":
        rc = sh("pip install -q flash-linear-attention==0.5.2 2>&1 | tail -3")
        if rc == 0:
            Path("/tmp/fla_probe.py").write_text(FLA_PROBE)
            rc = sh(f"{sys.executable} /tmp/fla_probe.py {model_dir}")
        if rc == 0:
            fla_path = "fla Triton kernels"
        else:
            log("fla probe FAILED, uninstalling and using the torch path")
            sh("pip uninstall -y flash-linear-attention")
    log("DELTANET PATH:", fla_path)

    from transformers import AutoModelForCausalLM
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(str(Path(model_dir) / "tokenizer.json"))
    cap = torch.cuda.get_device_capability(0) if dev == "cuda" else (0, 0)
    amp = None
    if dev == "cuda":
        amp = torch.bfloat16 if cap[0] >= 8 else torch.float16
    log("autocast dtype", amp, "(fp32 master weights)")
    scaler = torch.amp.GradScaler("cuda", enabled=(amp == torch.float16))

    torch.manual_seed(SEED)
    model = AutoModelForCausalLM.from_pretrained(model_dir, trust_remote_code=True, dtype=torch.float32).to(dev)
    model.config.use_cache = False
    if dev == "cuda":
        model.gradient_checkpointing_enable()
    model.train()
    log("params", sum(p.numel() for p in model.parameters()))

    exs, total_tokens, trained_tokens = build_data(tok, model_dir)
    rng = random.Random(SEED)
    steps = make_batches(exs, rng)
    log(f"{len(steps)} optimizer steps per epoch, ~{STEP_TOKENS} padded tokens each")

    log("== greedy answers BEFORE ==")
    before = greedy_answers(model, tok, dev, amp)

    decay, no_decay = [], []
    for n, p in model.named_parameters():
        (no_decay if p.ndim < 2 or "norm" in n or n.endswith("A_log") or n.endswith("dt_bias") else decay).append(p)
    opt = torch.optim.AdamW([{"params": decay, "weight_decay": 0.01}, {"params": no_decay, "weight_decay": 0.0}],
                            lr=LR, betas=(0.9, 0.95), eps=1e-8, fused=(dev == "cuda"))

    total_steps = len(steps)       # one epoch; refitted to the time budget after calibration
    calibrated = False
    curve, ev_log = [], {"before": before}
    last_ckpt = time.time()
    tstart = time.time(); real_tok_seen = 0; step = 0
    if SMOKE:
        total_steps = min(total_steps, MAX_STEPS_SMOKE)

    def lr_at(s):
        if s < WARMUP:
            return LR * (s + 1) / WARMUP
        pr = min(1.0, (s - WARMUP) / max(1, total_steps - WARMUP))
        return LR * (MIN_LR_FRAC + (1 - MIN_LR_FRAC) * 0.5 * (1 + math.cos(math.pi * pr)))

    epoch = 0
    while step < total_steps:
        for batch in steps:
            if step >= total_steps:
                break
            n_lab = sum(sum(1 for x in exs[j][1] if x != -100) for mb in batch for j in mb)
            for g in opt.param_groups:
                g["lr"] = lr_at(step)
            loss_acc = 0.0
            for mb in batch:
                ids, lab, att = collate(exs, mb, dev)
                ls, n = lm_loss_sum(model, ids, lab, att, amp, dev)
                scaler.scale(ls / n_lab).backward()
                loss_acc += ls.item()
                real_tok_seen += int(att.sum())
            scaler.unscale_(opt)
            gn = float(torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0))
            scaler.step(opt); scaler.update(); opt.zero_grad(set_to_none=True)
            step += 1
            el = time.time() - tstart
            curve.append({"step": step, "loss": loss_acc / n_lab, "lr": lr_at(step - 1), "grad_norm": gn,
                          "tokens": real_tok_seen, "elapsed_s": el})
            if step % 5 == 0 or step <= 3 or SMOKE:
                log(f"step {step}/{total_steps} loss {loss_acc / n_lab:.4f} gn {gn:.2f} lr {lr_at(step - 1):.2e} "
                    f"tok/s {real_tok_seen / el:.0f} elapsed {el / 60:.1f}m")
            if not calibrated and step == 30 and not SMOKE:
                calibrated = True
                sps = el / step
                fit = int(TIME_BUDGET_S / sps)
                new_total = min(fit, 2 * len(steps))   # at most two epochs
                log(f"CALIBRATION {sps:.2f}s/step, {real_tok_seen / el:.0f} tok/s; epoch = {len(steps)} steps; "
                    f"time budget fits {fit}; total_steps {total_steps} -> {new_total}")
                total_steps = new_total
            if time.time() - last_ckpt > CKPT_EVERY_S:
                save_model(model, model_dir, OUT / "ckpt", tok)
                json.dump({"step": step, "curve": curve}, open(OUT / "ckpt_curve.json", "w"))
                last_ckpt = time.time()
                log(f"checkpoint saved at step {step}")
        epoch += 1
        steps = make_batches(exs, random.Random(SEED + epoch))

    log(f"training done: {step} steps, {real_tok_seen} tokens, {(time.time() - tstart) / 60:.1f} min, "
        f"{real_tok_seen / (time.time() - tstart):.0f} tok/s, path={fla_path}")
    save_model(model, model_dir, OUT / "final", tok)
    log("== greedy answers AFTER ==")
    after = greedy_answers(model, tok, dev, amp)
    ev_log.update({"after": after, "curve": curve, "deltanet_path": fla_path,
                   "data": {"source": DATA_ID, "conversations": len(exs), "tokens": total_tokens, "trained_tokens": trained_tokens,
                            "max_len": MAX_LEN},
                   "config": {"lr": LR, "warmup": WARMUP, "steps": step, "step_tokens": STEP_TOKENS, "amp": str(amp),
                              "device": torch.cuda.get_device_name(0) if dev == "cuda" else "cpu"},
                   "total_s": time.time() - t0})
    json.dump(ev_log, open(OUT / "eval_log.json", "w"), indent=1)
    shutil.rmtree(OUT / "ckpt", ignore_errors=True)   # final supersedes it; keeps the pull small
    log("ALL DONE", OUT)


if __name__ == "__main__":
    main()
