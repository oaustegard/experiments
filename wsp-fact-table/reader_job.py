"""Reader job for arms 2 and 3 (runs on a Kaggle T4): small base language models answer
four-option questions closed-book and with retrieved facts in the prompt.

This file is a template. arm2_build.py (ARC, facts from the released table text) and arm3.py
(FictionalQA, facts from the raw corpus and from the compiled table) fill the constants below and
write the file that gets pushed:

    python3 arm2_build.py --embedder leaf-mt --limit 200
    python3 <hub>/scripts/kaggle_job.py push wsp-fact-table-arm2-smoke arm2_job_rendered.py --accel gpu --internet

In ARC mode the job downloads ARC and the paper's released text and carries only line indices.
In payload mode (PAYLOAD_URL set) it downloads one gzipped JSON holding the questions, the lines
and the per-condition line indices.

For every model and condition it writes /kaggle/working/<model>__<condition>.npy, an
(n_questions, 4) float32 array of answer-letter logits, as soon as that condition finishes.

Scoring is the paper's for base checkpoints (baselines/arc_released.py): the plain prompt
"Question: ...\\nA. ...\\nB. ...\\nC. ...\\nD. ...\\nAnswer:", no examples, the next-token logit of each
letter taken as the larger of its "A" and " A" tokens, read at the last real token, in float32.
With facts, the facts come first, one per line, then a blank line, then the same prompt.
"""
import base64
import glob
import hashlib
import io
import json
import os
import subprocess
import sys
import time
import urllib.request

LIMIT = 0  # __LIMIT__
CONTEXTS_B64 = ""  # __CONTEXTS_B64__
QUESTIONS_SHA1 = ""  # __QUESTIONS_SHA1__
PAYLOAD_URL = ""  # __PAYLOAD_URL__
BATCH = 16  # lower it for long prompts: Qwen3.5-0.8B ran out of T4 memory at 16 on 500-character chunks
ONLY_MODELS = []  # empty = all of MODELS
ONLY_CONDITIONS = []  # empty = closed plus every condition in the contexts
TEXT_URL = ("https://raw.githubusercontent.com/effl-lab/Weight-Space-Programming/"
            "c3324efa7e8aeec9ff7b7303094799b67a20793b/bm25/text/free5-arc_blind_K0_r1.txt")
ARC_URL = "https://huggingface.co/datasets/allenai/ai2_arc/resolve/210d026faf9955653af8916fad021475a3f00453/{s}/test-00000-of-00001.parquet"
MODELS = [
    ("Qwen3-0.6B-Base", "Qwen/Qwen3-0.6B-Base"),
    ("SmolLM2-360M", "HuggingFaceTB/SmolLM2-360M"),
    ("Qwen3.5-0.8B-Base", "Qwen/Qwen3.5-0.8B-Base"),
]
OUT = "/kaggle/working" if os.path.isdir("/kaggle/working") else "arm2_out"
PLAIN = "Question: {q}\nA. {A}\nB. {B}\nC. {C}\nD. {D}\nAnswer:"


def load_questions():
    import pandas as pd

    parts = []
    for s in ("ARC-Easy", "ARC-Challenge"):
        path = f"{OUT}/{s}.parquet"
        if not os.path.exists(path):
            urllib.request.urlretrieve(ARC_URL.format(s=s), path)
        parts.append(pd.read_parquet(path))
    df = pd.concat(parts, ignore_index=True)
    df = df[df["choices"].map(lambda c: len(c["text"]) == 4)].reset_index(drop=True)
    qs = df["question"].tolist()
    opts = [list(c["text"]) for c in df["choices"]]
    digest = hashlib.sha1("\n".join(qs).encode("utf-8")).hexdigest()
    assert digest == QUESTIONS_SHA1, f"question order differs: {digest}"
    return qs, opts


def load_lines():
    with urllib.request.urlopen(TEXT_URL) as r:
        text = r.read().decode("utf-8")
    return [ln for ln in text.splitlines() if ln.strip()]


def load_data():
    """(questions, options, lines, {condition: (n, k) line indices})."""
    import gzip

    import numpy as np

    if PAYLOAD_URL:
        with urllib.request.urlopen(PAYLOAD_URL) as r:
            d = json.loads(gzip.decompress(r.read()).decode("utf-8"))
        return d["questions"], d["options"], d["lines"], {k: np.asarray(v) for k, v in d["ctx"].items()}
    qs, opts = load_questions()
    ctx = dict(np.load(io.BytesIO(base64.b64decode(CONTEXTS_B64)), allow_pickle=False))
    return qs, opts, load_lines(), ctx


def prompts(cond, qs, opts, lines, ctx):
    out = []
    for i, (q, o) in enumerate(zip(qs, opts)):
        body = PLAIN.format(q=q.strip(), A=o[0], B=o[1], C=o[2], D=o[3])
        if cond != "closed":
            facts = [lines[j] for j in ctx[cond][i] if j >= 0]
            body = "\n".join(facts) + "\n\n" + body
        out.append(body)
    return out


def worker(name, repo):
    import numpy as np
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    qs, opts, lines, ctx = load_data()
    conditions = [c for c in ["closed"] + list(ctx) if not ONLY_CONDITIONS or c in ONLY_CONDITIONS]
    n = LIMIT or len(qs)
    qs, opts = qs[:n], opts[:n]
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"[{name}] device {dev}, {n} questions, {len(lines)} lines", flush=True)
    tok = AutoTokenizer.from_pretrained(repo)
    try:
        model = AutoModelForCausalLM.from_pretrained(repo, torch_dtype=torch.float32)
    except Exception as e:  # Qwen3.5 base checkpoints are registered as image-text-to-text
        print(f"[{name}] AutoModelForCausalLM failed ({type(e).__name__}: {str(e)[:200]}); trying AutoModelForImageTextToText", flush=True)
        from transformers import AutoModelForImageTextToText

        model = AutoModelForImageTextToText.from_pretrained(repo, torch_dtype=torch.float32)
    model = model.to(dev).eval()
    groups = []
    for letter in "ABCD":
        ids = {t[0] for t in (tok.encode(s, add_special_tokens=False) for s in (letter, " " + letter)) if len(t) == 1}
        assert ids, letter
        groups.append(sorted(ids))
    pad = tok.pad_token_id if tok.pad_token_id is not None else (tok.eos_token_id or 0)
    meta = {"model": repo, "letter_tokens": {l: tok.convert_ids_to_tokens(g) for l, g in zip("ABCD", groups)},
            "n": n, "device": dev, "conditions": {}}
    for cond in conditions:
        t0 = time.time()
        texts = prompts(cond, qs, opts, lines, ctx)
        ids = [tok(t, add_special_tokens=True)["input_ids"] for t in texts]
        order = sorted(range(n), key=lambda i: len(ids[i]))
        logits = np.zeros((n, 4), dtype=np.float32)
        bs = BATCH
        with torch.no_grad():
            for s in range(0, n, bs):
                idx = order[s:s + bs]
                lens = torch.tensor([len(ids[i]) for i in idx], device=dev)
                x = torch.full((len(idx), int(lens.max())), pad, dtype=torch.long, device=dev)
                for r, i in enumerate(idx):
                    x[r, :len(ids[i])] = torch.tensor(ids[i], device=dev)
                mask = (torch.arange(x.shape[1], device=dev)[None, :] < lens[:, None]).long()
                out = model(input_ids=x, attention_mask=mask).logits[torch.arange(len(idx), device=dev), lens - 1].float()
                for k, g in enumerate(groups):
                    logits[idx, k] = out[:, g].max(1).values.cpu().numpy()
                if (s // bs) % 40 == 0:
                    print(f"[{name}] {cond} {s}/{n}", flush=True)
        np.save(f"{OUT}/{name}__{cond}.npy", logits)
        meta["conditions"][cond] = {"seconds": round(time.time() - t0, 1),
                                    "mean_prompt_tokens": float(np.mean([len(x) for x in ids])),
                                    "example_prompt": texts[0]}
        print(f"[{name}] {cond} done in {time.time() - t0:.0f}s, mean tokens {np.mean([len(x) for x in ids]):.0f}", flush=True)
        json.dump(meta, open(f"{OUT}/{name}__meta.json", "w"), indent=1)


def main():
    os.makedirs(OUT, exist_ok=True)
    if len(sys.argv) == 3:
        return worker(sys.argv[1], sys.argv[2])
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-U", "transformers", "accelerate"], check=False)
    subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv"], check=False)
    status = {}
    for name, repo in MODELS:
        if ONLY_MODELS and name not in ONLY_MODELS:
            continue
        t0 = time.time()
        p = subprocess.run([sys.executable, os.path.abspath(__file__), name, repo])
        status[name] = {"returncode": p.returncode, "seconds": round(time.time() - t0, 1)}
        print(f"== {name}: exit {p.returncode} in {time.time() - t0:.0f}s", flush=True)
        json.dump(status, open(f"{OUT}/status.json", "w"), indent=1)
    print("files:", sorted(os.path.basename(f) for f in glob.glob(f"{OUT}/*")), flush=True)


if __name__ == "__main__":
    main()
