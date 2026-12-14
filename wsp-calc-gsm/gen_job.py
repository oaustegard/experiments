"""wsp-calc-gsm step 0: base-model chain-of-thought generations on GSM8K test, as a Kaggle T4 x2 job.

No graft, no calculator: this only records what the unmodified model writes. analyze.py does the rest.

Push (from the hub checkout; needs --internet for pip, the model and the dataset):

    scripts/kaggle_job.py push wsp-calc-gsm-step0 gen_job.py --accel gpu --internet

The parent installs the runtime, then starts one worker process per GPU. Each worker takes the
problems whose index is congruent to its number, generates greedily, and appends one JSON line per
problem to /kaggle/working/generations_w<k>.jsonl after every batch, so a failed or killed run keeps
what it finished (pull --failed). The worker's stdout is the parent's, so `kaggle_job.py logs` shows
progress. /kaggle/working/meta.json records the model actually used, versions and worker exit codes.

Model: Qwen/Qwen3.5-4B. ibm-granite/granite-4.2-3b only if Qwen cannot be loaded or fails a sanity
generation here; the choice is made once by worker 0 and written to model_choice.json for worker 1.
"""
# ---- CONFIG (the smoke run rewrites N_PROBLEMS) ----
N_PROBLEMS = 1319          # GSM8K test has 1,319 problems; a smaller number takes the first N
MODELS = ["Qwen/Qwen3.5-4B", "ibm-granite/granite-4.2-3b"]
DTYPES = ["float16", "bfloat16"]   # T4 has no native bf16; fp16 first, bf16 if fp16 output is broken
MAX_NEW = 2048             # the 48-problem smoke run cut 2 answers off at 768
BATCH = 16                 # halved on CUDA out-of-memory, down to 1
DEADLINE_S = 10.5 * 3600   # stop cleanly inside Kaggle's 12 h session limit
PROMPT = ("Solve the following math problem step by step. "
          "End your response with a line of the form \"Final answer: <number>\".\n\n{question}")
# ---- end CONFIG ----

import json
import os
import subprocess
import sys
import time
import traceback

T0 = time.time()
OUT = "/kaggle/working" if os.path.isdir("/kaggle/working") else os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
CHOICE = os.path.join(OUT, "model_choice.json")


def log(*a):
    print(f"[{time.time() - T0:7.0f}s]", *a, flush=True)


def gold_of(answer):
    """GSM8K reference answers end in '#### <number>'."""
    return answer.split("####")[-1].strip().replace(",", "")


def load(repo, dtype_name):
    import torch
    import transformers
    from transformers import AutoModelForCausalLM, AutoTokenizer

    tok = AutoTokenizer.from_pretrained(repo)
    tok.padding_side = "left"
    if tok.pad_token_id is None:
        tok.pad_token = tok.eos_token
    dtype = getattr(torch, dtype_name)
    model, errs = None, []
    for cls_name in ("AutoModelForCausalLM", "AutoModelForImageTextToText", "AutoModelForMultimodalLM"):
        cls = getattr(transformers, cls_name, None)
        if cls is None:
            continue
        try:
            model = cls.from_pretrained(repo, torch_dtype=dtype)
            log(f"loaded {repo} with {cls_name} as {dtype_name}")
            break
        except Exception as e:  # noqa: BLE001  - the next class is the fallback
            errs.append(f"{cls_name}: {type(e).__name__}: {str(e)[:300]}")
    if model is None:
        raise RuntimeError("no model class loaded " + repo + ": " + " | ".join(errs))
    return tok, model.to("cuda").eval()


def chat(tok, user):
    msgs = [{"role": "user", "content": user}]
    try:
        return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True, enable_thinking=False)
    except Exception:  # noqa: BLE001  - a template that rejects the flag
        return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)


def generate(tok, model, prompts, max_new):
    import torch

    enc = tok(prompts, return_tensors="pt", padding=True, add_special_tokens=False).to("cuda")
    with torch.no_grad():
        out = model.generate(**enc, max_new_tokens=max_new, do_sample=False, use_cache=True,
                             pad_token_id=tok.pad_token_id)
    new = out[:, enc["input_ids"].shape[1]:]
    res = []
    for row in new:
        ids = row.tolist()
        n = len(ids)
        while n and ids[n - 1] == tok.pad_token_id:
            n -= 1
        ended = any(t in ids[:n] for t in tok.all_special_ids) or n < len(ids)
        res.append({"generation": tok.decode(ids[:n], skip_special_tokens=True).strip(),
                    "n_new_tokens": n, "hit_max": (n >= max_new and not ended)})
    return res


def choose_model():
    """Worker 0: first (model, dtype) that loads and answers a trivial question. None if nothing does."""
    tried = []
    for repo in MODELS:
        for dt in DTYPES:
            try:
                tok, model = load(repo, dt)
                r = generate(tok, model, [chat(tok, "What is 17 + 25? Reply with the number only.")], 32)[0]
                log(f"sanity {repo} {dt}: {r['generation']!r}")
                if "42" in r["generation"]:
                    return repo, dt, tok, model, tried
                tried.append(f"{repo} {dt}: sanity output {r['generation'][:80]!r}")
            except Exception as e:  # noqa: BLE001
                traceback.print_exc()
                tried.append(f"{repo} {dt}: {type(e).__name__}: {str(e)[:300]}")
            model = tok = None
            import gc
            import torch
            gc.collect()
            torch.cuda.empty_cache()
    return None, None, None, None, tried


def worker(k, n_workers):
    import torch
    from datasets import load_dataset

    tag = f"w{k}"
    log(tag, "cuda", torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else "-")
    if k == 0:
        repo, dt, tok, model, tried = choose_model()
        json.dump({"model": repo, "dtype": dt, "tried_and_rejected": tried}, open(CHOICE, "w"), indent=1)
        if repo is None:
            log(tag, "no model usable:", tried)
            return 2
    else:
        while not os.path.exists(CHOICE):  # written by worker 0 once its model answers
            if time.time() - T0 > 3600:
                log(tag, "no model_choice.json after an hour")
                return 2
            time.sleep(10)
        ch = json.load(open(CHOICE))
        if ch["model"] is None:
            return 2
        repo, dt = ch["model"], ch["dtype"]
        tok, model = load(repo, dt)

    ds = load_dataset("openai/gsm8k", "main", split="test")
    items = [(i, r["question"], r["answer"]) for i, r in enumerate(ds)][:N_PROBLEMS]
    mine = [it for it in items if it[0] % n_workers == k]
    prompts = {i: chat(tok, PROMPT.format(question=q)) for i, q, _ in mine}
    order = sorted(mine, key=lambda it: len(prompts[it[0]]))
    path = os.path.join(OUT, f"generations_{tag}.jsonl")
    log(tag, f"{len(mine)} problems -> {path}; example prompt:\n{prompts[order[0][0]]}")
    bs, s, done, toks = BATCH, 0, 0, 0
    t_gen = time.time()
    with open(path, "w", encoding="utf-8") as f:
        while s < len(order):
            if time.time() - T0 > DEADLINE_S:
                log(tag, f"deadline reached at {done}/{len(order)}")
                return 3
            batch = order[s:s + bs]
            try:
                res = generate(tok, model, [prompts[i] for i, _, _ in batch], MAX_NEW)
            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
                if bs == 1:
                    raise
                bs = max(1, bs // 2)
                log(tag, f"out of memory, batch size now {bs}")
                continue
            for (i, q, a), r in zip(batch, res):
                f.write(json.dumps({"idx": i, "question": q, "gold": gold_of(a), "reference": a,
                                    "model": repo, "dtype": dt, **r}, ensure_ascii=False) + "\n")
                toks += r["n_new_tokens"]
            f.flush()
            os.fsync(f.fileno())
            s += len(batch)
            done += len(batch)
            if done == len(batch):
                log(tag, "first generation:\n" + res[0]["generation"])
            el = time.time() - t_gen
            log(tag, f"{done}/{len(order)} problems, {toks} tokens, {toks / el:.0f} tok/s, "
                     f"eta {el / done * (len(order) - done) / 60:.0f} min")
    log(tag, "finished")
    return 0


def main():
    os.makedirs(OUT, exist_ok=True)
    if len(sys.argv) == 3:
        try:
            return worker(int(sys.argv[1]), int(sys.argv[2]))
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            if sys.argv[1] == "0" and not os.path.exists(CHOICE):
                json.dump({"model": None, "dtype": None, "tried_and_rejected": ["worker 0 crashed"]}, open(CHOICE, "w"))
            return 1
    if os.path.exists(CHOICE):
        os.remove(CHOICE)
    pip = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-U", "transformers", "accelerate",
                          "flash-linear-attention"], capture_output=True, text=True)
    log("pip exit", pip.returncode, pip.stderr[-1500:])
    subprocess.run(["nvidia-smi", "--query-gpu=index,name,memory.total", "--format=csv"], check=False)
    import torch
    n_gpu = max(1, torch.cuda.device_count())
    procs = []
    for k in range(n_gpu):
        env = dict(os.environ, CUDA_VISIBLE_DEVICES=str(k), TOKENIZERS_PARALLELISM="false")
        procs.append(subprocess.Popen([sys.executable, os.path.abspath(__file__), str(k), str(n_gpu)], env=env))
    codes = [p.wait() for p in procs]
    for k, c in enumerate(codes):
        log(f"worker {k} exit code {c}")
    rows = 0
    for k in range(n_gpu):
        p = os.path.join(OUT, f"generations_w{k}.jsonl")
        if os.path.exists(p):
            rows += sum(1 for _ in open(p, encoding="utf-8"))
    vers = {}
    for m in ("torch", "transformers", "fla"):
        try:
            vers[m] = getattr(__import__(m), "__version__", "?")
        except Exception as e:  # noqa: BLE001
            vers[m] = f"missing: {e}"
    choice = json.load(open(CHOICE)) if os.path.exists(CHOICE) else None
    meta = {"n_requested": N_PROBLEMS, "n_generated": rows, "choice": choice, "worker_exit_codes": codes,
            "n_gpu": n_gpu, "max_new_tokens": MAX_NEW, "batch": BATCH, "prompt": PROMPT, "decoding": "greedy",
            "versions": vers, "pip_exit": pip.returncode, "seconds": round(time.time() - T0)}
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
    log("meta", json.dumps(meta))
    return 0 if all(c == 0 for c in codes) and rows >= min(N_PROBLEMS, 1319) else 1


if __name__ == "__main__":
    sys.exit(main())
