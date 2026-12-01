"""Which packed weight format should allenai/olmicro-275m-base ship in the browser? Builds weight variants
on CPU and scores each against the release weights (bf16 on disk, run in fp32).

  python3 olmicro-wgsl/run/quant.py selftest        # rotation, bucketize and GPTQ sanity checks
  python3 olmicro-wgsl/run/quant.py data            # tokenized calibration / eval sets (out/data.json)
  python3 olmicro-wgsl/run/quant.py hess            # per-input Hessians from the fp32 model, one pass (out/hess/)
  python3 olmicro-wgsl/run/quant.py gptq            # rotated GPTQ per matrix (out/gq/B<block>/b<bits>/)
  python3 olmicro-wgsl/run/quant.py eval [V ..]     # score variants (default: all) into results/quant.json
                                                    # and results/quant_gen.json
  python3 olmicro-wgsl/run/quant.py export VARIANT  # out/olmicro-VARIANT.safetensors + -deq.safetensors

Every stage checkpoints per unit (a matrix, a variant) and skips finished units.

Formats (the layer matrices are the 8 DeltaNet and 2 attention layers' q/k/v/gate/o projections and the
MLP gate/up/down; a_proj / b_proj (640 -> 8), norms, conv taps, A_log and dt_bias stay fp16, lossless
from bf16):
  rtn8   symmetric int8, one fp16 scale per output row
  rtn4   asymmetric 4-bit, block 32 along K, fp16 scale + 4-bit zero point (MatMulNBits grid)
  int8   same as rtn8 (used for embed_tokens / lm_head)
  gqB    GPTQ in a randomized-Hadamard basis onto Lloyd-Max levels for N(0,1), fp16 scale per 32 weights.
         The rotation is block-diagonal along K: H diag(s) / sqrt(R) in R-wide blocks, s = +-1 from
         np.random.default_rng(0).choice([-1, 1], R). R = 128 for every matrix (128 divides all K: 640,
         1024, 2048, 5120); `r256m` uses 256 where K % 256 == 0 and 128 for K = 640.
Scores on 8 x 512 tokens of WikiText-2 test (EOS first): KL(ref || variant) per token over the ref top 256,
top-1 agreement with ref, perplexity. Sizes in MB (1e6 B) count codes + scales (+ zero points) of every
quantized matrix and 2 B per weight for anything held at the release precision.
"""
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

torch.set_num_threads(4)
ROOT = Path(__file__).resolve().parent.parent
# SFT knobs (all default to the base-model behaviour): OLMICRO_WORK / OLMICRO_RES redirect the intermediates
# (data, Hessians, GPTQ codes, scores), OLMICRO_PREFIX prefixes the exported files in out/, CAL_CHAT=1 calibrates and
# scores on ChatML-formatted smol-smoltalk instead of WikiText (use with OLMICRO_DIR=<sft final dir>).
OUT = Path(os.environ["OLMICRO_WORK"]) if os.environ.get("OLMICRO_WORK") else ROOT / "out"
RES = Path(os.environ["OLMICRO_RES"]) if os.environ.get("OLMICRO_RES") else ROOT / "results"
PREFIX = os.environ.get("OLMICRO_PREFIX", "")
CAL_CHAT = bool(os.environ.get("CAL_CHAT"))
MODEL = Path(os.environ.get("OLMICRO_DIR", "/home/user/olmicro-dl"))
CAL_SEQS, EVAL_SEQS, SEQ = int(os.environ.get("CAL_SEQS", 48)), 8, 512
EOS = 100257
SCALE_BLOCK = 32
ROT_DEFAULT = 128
PROMPTS = ["The capital of France is", "def fibonacci(n):", "Once upon a time", "Water boils at"]
if CAL_CHAT:
    PROMPTS = ["What is the capital of France?", "Write a Python function that returns the nth Fibonacci number.",
               "Tell me a short story about a robot.", "Why does water boil at a lower temperature on a mountain?"]
GEN_TOKENS = 40
# Phase-2 settings, fixed after reading the head-only and embed-only rows (see NOTES.md); the variants
# that depend on them refuse to run while they are None.
HEAD_BEST = "gq4"
EMBED_BEST = "int8"

# ---------- variants: (layers, lm_head, embed_tokens) ----------
# layers: ref | rtn8 | rtn4 | gq4 | gq4r256m | gq3 ; head: ref | gq4 | rtn4 | int8 ; embed: ref | rtn4 | int8 | lm4
# lm4 = the gq4 layout with no GPTQ (H = I): rotated 128-wide Lloyd-Max levels, fp16 scale per 32, plain rounding


def _variants():
    v = {"ref": ("ref", "ref", "ref"),
         "rtn8": ("rtn8", "ref", "ref"),
         "gq4": ("gq4", "ref", "ref"),
         "gq4_r256m": ("gq4r256m", "ref", "ref"),
         "gq3": ("gq3", "ref", "ref"),
         "rtn4": ("rtn4", "ref", "ref"),
         "head_gq4": ("ref", "gq4", "ref"), "head_rtn4": ("ref", "rtn4", "ref"), "head_int8": ("ref", "int8", "ref"),
         "embed_rtn4": ("ref", "ref", "rtn4"), "embed_int8": ("ref", "ref", "int8"),
         "embed_lm4": ("ref", "ref", "lm4"),
         "gq4+head_gq4": ("gq4", "gq4", "ref"), "gq4+head_rtn4": ("gq4", "rtn4", "ref"),
         "gq4+head_int8": ("gq4", "int8", "ref"),
         "gq4+head_gq4+embed_lm4": ("gq4", "gq4", "lm4")}
    if HEAD_BEST:
        v[f"gq3+head_{HEAD_BEST}"] = ("gq3", HEAD_BEST, "ref")
        if EMBED_BEST:
            v[f"gq4+head_{HEAD_BEST}+embed_{EMBED_BEST}"] = ("gq4", HEAD_BEST, EMBED_BEST)
            v[f"gq3+head_{HEAD_BEST}+embed_{EMBED_BEST}"] = ("gq3", HEAD_BEST, EMBED_BEST)
            v[f"gq4+head_int8+embed_{EMBED_BEST}"] = ("gq4", "int8", EMBED_BEST)
    return v


VARIANTS = _variants()


# ---------- quantizers ----------

def hadamard(n):
    H = torch.ones(1, 1, dtype=torch.float64)
    while H.shape[0] < n:
        H = torch.cat([torch.cat([H, H], 1), torch.cat([H, -H], 1)], 0)
    return H


def signs(R, seed=0):
    return torch.from_numpy(np.random.default_rng(seed).choice([-1.0, 1.0], R))


def rotation(R, seed=0):
    """H diag(s) / sqrt(R): Sylvester Hadamard (natural order), signs on the columns. Orthogonal.
    On activations: x' = R x = FWHT(s * x) / sqrt(R), per R-wide block of K."""
    return hadamard(R) * signs(R, seed) / R ** 0.5


def rot_w(W, R, inverse=False):
    """W [out, K] times Rot^T (into the rotated basis), or times Rot (back out) with inverse."""
    Rm = rotation(R).to(W.dtype)
    out, K = W.shape
    Wb = W.reshape(out, K // R, R)
    return (Wb @ (Rm if inverse else Rm.T)).reshape(out, K)


def rot_h(H, R):
    """Rot H Rot^T for the block-diagonal Rot, block by block."""
    Rm = rotation(R).to(H.dtype)
    K = H.shape[0]
    nb = K // R
    Hb = H.reshape(nb, R, nb, R)
    Hb = torch.einsum("ab,ibjc->iajc", Rm, Hb)
    return torch.einsum("iajc,dc->iajd", Hb, Rm).reshape(K, K)


_LLOYD = {}


def lloyd_max(bits, iters=300):
    if bits in _LLOYD:
        return _LLOYD[bits]
    from math import erf, exp, pi, sqrt
    pdf = lambda x: exp(-x * x / 2) / sqrt(2 * pi)  # noqa: E731
    cdf = lambda x: 0.5 * (1 + erf(x / sqrt(2)))  # noqa: E731
    lv = np.linspace(-2, 2, 2 ** bits)
    for _ in range(iters):
        e = np.concatenate([[-np.inf], (lv[1:] + lv[:-1]) / 2, [np.inf]])
        lv = np.array([(pdf(a) - pdf(b)) / max(cdf(b) - cdf(a), 1e-12) for a, b in zip(e[:-1], e[1:])])
    _LLOYD[bits] = torch.tensor(lv, dtype=torch.float64)
    return _LLOYD[bits]


def nearest(x, lv):
    """Index of the nearest Lloyd-Max level (bucketize on the midpoints; same as argmin |x - lv| off ties)."""
    mids = (lv[1:] + lv[:-1]) / 2
    return torch.bucketize(x.contiguous(), mids)


def gq(w, H, bits, R, damp=0.01, chunk=16384):
    """GPTQ in the R-wide randomized-Hadamard basis onto Lloyd-Max levels with an fp16 scale per block of 32
    (lfm-wgsl/run/quant3.py's recipe). Rows are independent given H, so they run in chunks.
    Returns (codes uint8 [out, K], scales fp16 [out, K/32])."""
    N, K = w.shape
    W_all = rot_w(w.double(), R)
    H = rot_h(H.double(), R)
    dead = torch.diag(H) == 0
    H[dead, dead] = 1
    H += damp * torch.mean(torch.diag(H)) * torch.eye(K, dtype=H.dtype)
    Hinv = torch.linalg.cholesky(torch.cholesky_inverse(torch.linalg.cholesky(H)), upper=True)
    lv = lloyd_max(bits)
    codes = torch.zeros(N, K, dtype=torch.uint8)
    scales = torch.zeros(N, K // SCALE_BLOCK, dtype=torch.float16)
    for r0 in range(0, N, chunk):
        W = W_all[r0:r0 + chunk].clone()
        n = W.shape[0]
        for c0 in range(0, K, SCALE_BLOCK):
            c1 = c0 + SCALE_BLOCK
            Wb = W[:, c0:c1]
            rmsb = Wb.pow(2).mean(1, keepdim=True).sqrt().clamp(min=1e-12)
            best_s, best_e = None, None
            for f in np.linspace(0.6, 1.6, 21):
                sc = (rmsb * f).half().double()
                e = (lv[nearest(Wb / sc, lv)] * sc - Wb).pow(2).sum(1, keepdim=True)
                best_s = sc if best_s is None else torch.where(e < best_e, sc, best_s)
                best_e = e if best_e is None else torch.minimum(e, best_e)
            scales[r0:r0 + n, c0 // SCALE_BLOCK] = best_s[:, 0].half()
            Err = torch.zeros_like(Wb)
            for j in range(SCALE_BLOCK):
                col = Wb[:, j:j + 1]
                idx = nearest(col / best_s, lv)
                codes[r0:r0 + n, c0 + j] = idx[:, 0].to(torch.uint8)
                e = (col - lv[idx] * best_s) / Hinv[c0 + j, c0 + j]
                Wb[:, j:] -= e @ Hinv[c0 + j:c0 + j + 1, c0 + j:c1]
                Err[:, j] = e[:, 0]
            W[:, c1:] -= Err @ Hinv[c0:c1, c1:]
    return codes, scales


def deq_gq(codes, scales, bits, R):
    lv = lloyd_max(bits)
    N, K = codes.shape
    Wr = lv[codes.long()].reshape(N, K // SCALE_BLOCK, SCALE_BLOCK) * scales.double()[..., None]
    return rot_w(Wr.reshape(N, K), R, inverse=True).float()


def q_int8(w):
    """Symmetric int8, one fp16 scale per output row. Returns (codes int8 [N, K], scales fp16 [N])."""
    w = w.float()
    amax = w.abs().amax(1)
    s = (amax / 127).half()
    s = torch.where(s == 0, torch.ones_like(s), s)
    q = torch.round(w / s.float()[:, None]).clamp(-127, 127).to(torch.int8)
    return q, s


def deq_int8(q, s):
    return q.float() * s.float()[:, None]


def q_rtn4(w):
    """Asymmetric 4-bit, block 32, fp16 scale and 4-bit zero point. Returns (codes uint8 [N, K],
    scales fp16 [N, K/32], zeros uint8 [N, K/32])."""
    N, K = w.shape
    W = w.float().reshape(N, K // SCALE_BLOCK, SCALE_BLOCK)
    lo, hi = W.min(-1, keepdim=True).values, W.max(-1, keepdim=True).values
    s = ((hi - lo) / 15).half()
    s = torch.where(s == 0, torch.ones_like(s), s)
    sf = s.float()
    z = torch.round(-lo / sf).clamp(0, 15)
    q = torch.clamp(torch.round(W / sf) + z, 0, 15)
    return q.reshape(N, K).to(torch.uint8), s[..., 0], z[..., 0].to(torch.uint8)


def deq_rtn4(q, s, z):
    N, K = q.shape
    W = (q.float().reshape(N, K // SCALE_BLOCK, SCALE_BLOCK) - z.float()[..., None]) * s.float()[..., None]
    return W.reshape(N, K)


# ---------- model plumbing ----------

def load_model():
    from transformers import AutoModelForCausalLM
    m = AutoModelForCausalLM.from_pretrained(str(MODEL), trust_remote_code=True, dtype=torch.float32).eval()
    return m


def release_state():
    from safetensors.torch import load_file
    return {k: v.float() for k, v in load_file(str(MODEL / "model.safetensors")).items()}


def layer_matrix_names(sd):
    """The quantized layer matrices: every 2-D weight inside model.layers except a_proj / b_proj and conv taps."""
    out = []
    for k, v in sd.items():
        if k.startswith("model.layers.") and v.ndim == 2 and not (".a_proj." in k or ".b_proj." in k):
            out.append(k)
    return out


def hess_tag(name):
    if name == "lm_head.weight":
        return "head_in"
    i = int(name.split(".")[2])
    leaf = name.split(".")[-2]
    if leaf in ("q_proj", "k_proj", "v_proj", "g_proj", "attn_gate") and ".mlp." not in name:
        return f"L{i}.attn_in"
    if leaf == "o_proj":
        return f"L{i}.o_in"
    if leaf in ("gate_proj", "up_proj"):
        return f"L{i}.mlp_in"
    if leaf == "down_proj":
        return f"L{i}.down_in"
    raise ValueError(name)


def block_for(K, mode):
    return 256 if (mode == "256m" and K % 256 == 0) else ROT_DEFAULT


# ---------- data ----------

def stage_data_chat():
    """ChatML calibration/eval sequences: smol-smoltalk conversations (sft/README.md template) concatenated up to SEQ
    tokens per sequence (a sequence starts at a conversation boundary; the last conversation is cut). Calibration from
    train shard 3 rows 0.., eval from the test split, so the eval rows are held out from calibration."""
    import pandas as pd
    from huggingface_hub import hf_hub_download
    from tokenizers import Tokenizer
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from chatml import prompt_ids
    OUT.mkdir(parents=True, exist_ok=True)
    tok = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
    out = {}
    for split, n, f in (("train", CAL_SEQS, "data/train-00003-of-00004.parquet"), ("test", EVAL_SEQS, "data/test-00000-of-00001.parquet")):
        df = pd.read_parquet(hf_hub_download("HuggingFaceTB/smol-smoltalk", f, repo_type="dataset"))
        seqs, cur = [], []
        for msgs in df.messages:
            ids = prompt_ids(tok, [{"role": m["role"], "content": m["content"]} for m in msgs], gen=False)
            if len(ids) > SEQ:
                continue
            if len(cur) + len(ids) > SEQ:
                seqs.append(cur + ids[:SEQ - len(cur)])
                cur = []
                if len(seqs) == n:
                    break
            cur = cur + ids
        assert len(seqs) == n and all(len(x) == SEQ for x in seqs)
        out[split] = seqs
        print(split, "ChatML:", n, "sequences of", SEQ, "from", f)
    out["prompts"] = [prompt_ids(tok, [{"role": "user", "content": p}]) for p in PROMPTS]
    (OUT / "data.json").write_text(json.dumps(out))


def stage_data():
    if CAL_CHAT:
        return stage_data_chat()
    import pandas as pd
    from tokenizers import Tokenizer
    OUT.mkdir(parents=True, exist_ok=True)
    tok = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
    out = {}
    for split, n in (("train", CAL_SEQS), ("test", EVAL_SEQS)):
        p = ROOT / "data" / "wikitext-2-raw-v1" / f"{split}-00000-of-00001.parquet"
        if not p.exists():
            from huggingface_hub import hf_hub_download
            hf_hub_download("Salesforce/wikitext", f"wikitext-2-raw-v1/{split}-00000-of-00001.parquet",
                            repo_type="dataset", local_dir=str(ROOT / "data"))
        text = "".join(pd.read_parquet(p).text)
        ids = tok.encode(text, add_special_tokens=False).ids
        step = len(ids) // n
        out[split] = [[EOS] + ids[i * step:i * step + SEQ - 1] for i in range(n)]
        print(split, len(ids), "tokens ->", n, "sequences of", SEQ)
    out["prompts"] = [tok.encode(p, add_special_tokens=False).ids for p in PROMPTS]
    (OUT / "data.json").write_text(json.dumps(out))


def load_data():
    return json.loads((OUT / "data.json").read_text())


# ---------- Hessians ----------

def stage_hess():
    d = OUT / "hess"
    d.mkdir(parents=True, exist_ok=True)
    sd = release_state()
    tags = sorted({hess_tag(n) for n in layer_matrix_names(sd)} | {"head_in"})
    if all((d / f"{t}.pt").exists() for t in tags):
        print("hessians done")
        return
    m = load_model()
    data = load_data()["train"]
    primary = {}
    for n, mod in m.named_modules():
        if isinstance(mod, nn.Linear) and (n + ".weight") in sd:
            nm = n + ".weight"
            try:
                tag = hess_tag(nm)
            except ValueError:
                continue
            leaf = n.split(".")[-1]
            if leaf in ("q_proj", "o_proj", "gate_proj", "down_proj", "lm_head"):
                primary[n] = tag
    Hs, cnt = {}, {}

    def make(tag):
        def hook(mod, args):
            x = args[0].reshape(-1, args[0].shape[-1]).float()
            Hs[tag] = Hs.get(tag, 0) + (x.T @ x).double()
            cnt[tag] = cnt.get(tag, 0) + x.shape[0]
        return hook
    handles = [dict(m.named_modules())[n].register_forward_pre_hook(make(t)) for n, t in primary.items()]
    t0 = time.time()
    with torch.no_grad():
        for i, s in enumerate(data):
            m(torch.tensor([s]))
            if i % 8 == 0:
                print(f"hess seq {i}/{len(data)} {time.time() - t0:.0f} s", flush=True)
    for h in handles:
        h.remove()
    assert set(Hs) == set(tags), (set(Hs) ^ set(tags))
    for t in tags:
        torch.save(Hs[t] / cnt[t], d / f"{t}.pt")
    print(f"hessians: {len(tags)} tags, {cnt['L0.attn_in']} tokens, {time.time() - t0:.0f} s")


# ---------- GPTQ over matrices ----------

def gq_path(B, bits, name):
    return OUT / "gq" / f"B{B}" / f"b{bits}" / f"{name}.pt"


def gq_jobs(sd):
    """(name, R, bits): R = 128 for every matrix at 4 and 3 bits, plus R = 256 at 4 bits where K % 256 == 0,
    plus the lm_head at R = 128, 4 bits."""
    jobs = {}
    for n in layer_matrix_names(sd):
        i = int(n.split(".")[2])
        K = sd[n].shape[1]
        jobs.setdefault(i, []).append((n, 128, 4))
        jobs[i].append((n, 128, 3))
        if K % 256 == 0:
            jobs[i].append((n, 256, 4))
    jobs[len(jobs)] = [("lm_head.weight", 128, 4)]
    return jobs


def stage_gptq():
    sd = release_state()
    hdir = OUT / "hess"
    t_all = time.time()
    for i, jobs in gq_jobs(sd).items():
        t0 = time.time()
        did = 0
        Hcache = {}
        for n, R, bits in jobs:
            p = gq_path(R, bits, n)
            if p.exists():
                continue
            p.parent.mkdir(parents=True, exist_ok=True)
            tag = hess_tag(n)
            H = Hcache.setdefault(tag, torch.load(hdir / f"{tag}.pt"))
            t1 = time.time()
            codes, scales = gq(sd[n], H, bits, R)
            Wq = deq_gq(codes, scales, bits, R)
            E = sd[n].double() - Wq.double()
            rel = float(((E @ H) * E).sum() / ((sd[n].double() @ H) * sd[n].double()).sum())
            torch.save({"codes": codes, "scales": scales, "rel_err": rel, "seconds": time.time() - t1}, p)
            did += 1
            print(f"  {n} R={R} b={bits} rel_err {rel:.4f} {time.time() - t1:.1f} s", flush=True)
        if did:
            print(f"unit {i}: {time.time() - t0:.0f} s ({did} jobs)", flush=True)
    print(f"gptq total {time.time() - t_all:.0f} s")


# ---------- variants -> weights ----------

def quantize_tensor(kind, name, w, mode="128"):
    """Quantize one matrix. Returns (packed components dict, dequantized fp32 tensor)."""
    if kind == "ref":
        return None, w
    if kind in ("rtn8", "int8"):
        q, s = q_int8(w)
        return {"codes": q, "scales": s}, deq_int8(q, s)
    if kind == "rtn4":
        q, s, z = q_rtn4(w)
        return {"codes": q, "scales": s, "zeros": z}, deq_rtn4(q, s, z)
    if kind == "lm4":
        p = OUT / "gq" / "B128" / "b4" / f"{name}.lm4.pt"
        if p.exists():
            d = torch.load(p)
        else:
            p.parent.mkdir(parents=True, exist_ok=True)
            codes, scales = gq(w, torch.eye(w.shape[1], dtype=torch.float64), 4, 128)
            d = {"codes": codes, "scales": scales}
            torch.save(d, p)
        return ({"codes": d["codes"], "scales": d["scales"], "bits": 4, "block": 128},
                deq_gq(d["codes"], d["scales"], 4, 128))
    if kind.startswith("gq"):
        bits = int(kind[2])
        m = "256m" if kind.endswith("r256m") else "128"
        R = block_for(w.shape[1], m)
        p = gq_path(R, bits, name)
        if not p.exists():
            raise FileNotFoundError(f"{p}: run the gptq stage first")
        d = torch.load(p)
        return ({"codes": d["codes"], "scales": d["scales"], "bits": bits, "block": R},
                deq_gq(d["codes"], d["scales"], bits, R))
    raise ValueError(kind)


def variant_tensors(spec, sd, mode="128"):
    """name -> (components, fp32 deq) for every replaced tensor of a variant."""
    layers, head, emb = spec
    out = {}
    if layers != "ref":
        for n in layer_matrix_names(sd):
            out[n] = quantize_tensor(layers, n, sd[n])
    if head != "ref":
        out["lm_head.weight"] = quantize_tensor(head, "lm_head.weight", sd["lm_head.weight"])
    if emb != "ref":
        out["model.embed_tokens.weight"] = quantize_tensor(emb, "model.embed_tokens.weight",
                                                          sd["model.embed_tokens.weight"])
    return out


def matrix_bytes(kind, N, K):
    if kind == "ref":
        return 2 * N * K
    if kind in ("rtn8", "int8"):
        return N * K + 2 * N
    if kind == "rtn4":
        return N * K // 2 + 2 * N * (K // 32) + N * ((K // 32 + 1) // 2)
    bits = 4 if kind == "lm4" else int(kind[2])
    return N * K * bits // 8 + 2 * N * (K // 32)


def variant_size(spec, sd):
    layers, head, emb = spec
    lay = sum(matrix_bytes(layers, *sd[n].shape) for n in layer_matrix_names(sd))
    lay_w = sum(sd[n].numel() for n in layer_matrix_names(sd))
    hd = matrix_bytes(head, *sd["lm_head.weight"].shape)
    em = matrix_bytes(emb, *sd["model.embed_tokens.weight"].shape)
    big = set(layer_matrix_names(sd)) | {"lm_head.weight", "model.embed_tokens.weight"}
    other = sum(2 * v.numel() for k, v in sd.items() if k not in big)
    return {"mb": round((lay + hd + em + other) / 1e6, 2), "mb_layers": round(lay / 1e6, 2),
            "mb_lm_head": round(hd / 1e6, 2), "mb_embed": round(em / 1e6, 2), "mb_other": round(other / 1e6, 2),
            "bits_per_layer_weight": round(8 * lay / lay_w, 3)}


# ---------- scoring ----------

def topk_ref(m, seqs, k=256):
    out = []
    with torch.no_grad():
        for s in seqs:
            lp = F.log_softmax(m(torch.tensor([s])).logits[0].float(), -1)
            v, idx = lp.topk(k, -1)
            out.append((idx, v))
    return out


def score(m, seqs, ref):
    kl, agree, nll, n = 0.0, 0, 0.0, 0
    with torch.no_grad():
        for s, (idx, lpr) in zip(seqs, ref):
            lp = F.log_softmax(m(torch.tensor([s])).logits[0].float(), -1)[:-1]
            tgt = torch.tensor(s[1:])
            idx, lpr = idx[:-1], lpr[:-1]
            kl += (lpr.exp() * (lpr - lp.gather(-1, idx))).sum().item()
            agree += (lp.argmax(-1) == idx[:, 0]).sum().item()
            nll -= lp.gather(-1, tgt[:, None]).sum().item()
            n += lp.shape[0]
    return {"kl": kl / n, "top1": agree / n, "ppl": float(np.exp(nll / n)), "tokens": n}


def generate(m, tok, prompts_ids):
    out = []
    with torch.no_grad():
        for ids in prompts_ids:
            g = m.generate(torch.tensor([ids]), max_new_tokens=GEN_TOKENS, do_sample=False)
            out.append(g[0, len(ids):].tolist())
    return out


def set_weights(m, repl):
    params = dict(m.named_parameters())
    with torch.no_grad():
        for n, (_, w) in repl.items():
            params[n].copy_(w)


def stage_eval(names):
    from tokenizers import Tokenizer
    RES.mkdir(parents=True, exist_ok=True)
    qp, gp = RES / "quant.json", RES / "quant_gen.json"
    res = json.loads(qp.read_text()) if qp.exists() else {}
    gen = json.loads(gp.read_text()) if gp.exists() else {}
    data = load_data()
    tok = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
    sd = release_state()
    m = load_model()
    refp = OUT / "ref_topk.pt"
    if refp.exists():
        ref = torch.load(refp)
    else:
        ref = topk_ref(m, data["test"])
        torch.save(ref, refp)
    for v in names:
        if v not in VARIANTS:
            raise SystemExit(f"{v}: not a variant (HEAD_BEST / EMBED_BEST unset?). Known: {list(VARIANTS)}")
        if v in res and v in gen:
            continue
        t0 = time.time()
        spec = VARIANTS[v]
        repl = variant_tensors(spec, sd)
        t_q = time.time() - t0
        set_weights(m, repl)
        rec = {"layers": spec[0], "lm_head": spec[1], "embed": spec[2], **variant_size(spec, sd)}
        rec["text"] = score(m, data["test"], ref)
        toks = generate(m, tok, data["prompts"])
        gen[v] = {"prompts": PROMPTS, "token_ids": toks, "continuations": [tok.decode(t) for t in toks]}
        rec["seconds"] = round(time.time() - t0)
        res[v] = rec
        print(v, json.dumps({k: rec[k] for k in ("mb", "text") if k in rec}),
              f"{rec['seconds']} s (build {t_q:.0f} s)", flush=True)
        qp.write_text(json.dumps(res, indent=1))
        gp.write_text(json.dumps(gen, indent=1))
        set_weights(m, {n: (None, sd[n]) for n in repl})   # back to the release
    # tokens of each greedy continuation that agree with the ref's before the first difference
    if "ref" in gen:
        for v, rec in res.items():
            if v in gen:
                rec["gen_match_ref"] = [next((i for i, (a, b) in enumerate(zip(x, y)) if a != b), min(len(x), len(y)))
                                        for x, y in zip(gen[v]["token_ids"], gen["ref"]["token_ids"])]
        qp.write_text(json.dumps(res, indent=1))


# ---------- export ----------

def pack_nibbles(codes):
    c = codes.to(torch.uint8)
    return (c[:, 0::2] | (c[:, 1::2] << 4)).contiguous()


def stage_export(v):
    from safetensors.torch import load_file, save_file
    from tokenizers import Tokenizer
    spec = VARIANTS[v]
    sd = release_state()
    repl = variant_tensors(spec, sd)
    packed, deq = {}, {}
    meta = {"variant": v, "layers": spec[0], "lm_head": spec[1], "embed": spec[2],
            "model": "olmicro-275m-sft (full fine-tune of allenai/olmicro-275m-base)" if CAL_CHAT else "allenai/olmicro-275m-base"}
    fmt = {}
    for n, (comp, w) in repl.items():
        deq[n] = w.contiguous()
        kind = spec[0] if n in layer_matrix_names(sd) else (spec[1] if n == "lm_head.weight" else spec[2])
        if kind.startswith("gq") or kind == "lm4":
            bits = comp["bits"]
            assert bits == 4, "packing is written for 4-bit codes"
            R = comp["block"]
            packed[f"{n}.codes"] = pack_nibbles(comp["codes"])
            packed[f"{n}.scales"] = comp["scales"].contiguous()
            packed[f"{n}.signs"] = signs(R).float()
            fmt[n] = {"fmt": "gq4" if kind != "lm4" else "lm4", "block": R, "shape": list(w.shape)}
        elif kind == "rtn4":
            packed[f"{n}.codes"] = pack_nibbles(comp["codes"])
            packed[f"{n}.scales"] = comp["scales"].contiguous()
            z = comp["zeros"]
            if z.shape[1] % 2:
                z = torch.cat([z, torch.zeros(z.shape[0], 1, dtype=torch.uint8)], 1)
            packed[f"{n}.zeros"] = pack_nibbles(z)
            fmt[n] = {"fmt": "rtn4g32", "shape": list(w.shape)}
        else:
            packed[f"{n}.codes"] = comp["codes"].contiguous()
            packed[f"{n}.scales"] = comp["scales"].contiguous()
            fmt[n] = {"fmt": "int8row", "shape": list(w.shape)}
    lossy = []
    for k, t in sd.items():
        if k in repl:
            continue
        deq[k] = t.contiguous()
        h = t.half()
        if torch.equal(h.float(), t):
            packed[k] = h.contiguous()
        else:
            packed[k] = t.contiguous()   # fp32: not exactly representable in fp16
            lossy.append(k)
    packed["quant.lloyd4"] = lloyd_max(4).float().contiguous()
    meta["formats"] = json.dumps(fmt)
    meta["fp32_tensors"] = json.dumps(lossy)
    meta["layout"] = ("gq4: codes uint8 [N,K/2] (code k in byte k/2, low nibble = even k; as little-endian u32 words "
                      "code k sits at bits 4*(k%8) of word k/8), scales fp16 [N,K/32] row-major, signs f32 [block] "
                      "(+-1, np.random.default_rng(0).choice([-1,1],block)); weight = Rot^T-basis: "
                      "W[n,k] = sum_j Rot[j,k%block] * lloyd4[code]*scale (block-diagonal Rot = H diag(s)/sqrt(block)); "
                      "activations are rotated x'=FWHT(s*x)/sqrt(block) per block. "
                      "rtn4g32: codes as gq4, scales fp16 [N,K/32], zeros uint8 packed nibbles [N,ceil(K/64)], "
                      "w=(code-zero)*scale. int8row: codes int8 [N,K], scales fp16 [N], w=code*scale.")
    (ROOT / "out").mkdir(exist_ok=True)
    tag = v.replace("+", "-")
    pp, dp = ROOT / "out" / f"{PREFIX}olmicro-{tag}.safetensors", ROOT / "out" / f"{PREFIX}olmicro-{tag}-deq.safetensors"
    save_file(packed, str(pp), metadata=meta)
    save_file(deq, str(dp), metadata={"variant": v, "note": "dequantized fp32, release tensor names"})
    print("wrote", pp, pp.stat().st_size, dp, dp.stat().st_size)
    verify_export(v, pp, dp, sd)


def fwht_blocks(x, R, s):
    """What the WGSL kernel does: signs, in-place butterfly per R-wide block, / sqrt(R). x [K]."""
    x = (x * s.repeat(len(x) // R)).reshape(-1, R).clone()
    h = 1
    while h < R:
        x = x.reshape(x.shape[0], R // (2 * h), 2, h)
        a, b = x[:, :, 0], x[:, :, 1]
        x = torch.stack([a + b, a - b], 2)
        h *= 2
    return x.reshape(-1) / R ** 0.5


def verify_export(v, pp, dp, sd):
    """(1) packed file -> independent unpack/dequant == deq file; (2) block-FWHT on activations times the
    dequantized rotated-basis weights == deq weights times activations; (3) the deq file scores like the
    in-process variant."""
    from safetensors.torch import load_file
    from tokenizers import Tokenizer
    P, D = load_file(str(pp)), load_file(str(dp))
    lv = P["quant.lloyd4"].double()
    worst, worst_rot = 0.0, 0.0
    for n in [k[:-6] for k in P if k.endswith(".codes")]:
        c = P[f"{n}.codes"]
        N = c.shape[0]
        if f"{n}.signs" in P:
            nib = torch.stack([c & 15, c >> 4], 2).reshape(N, -1).long()
            K = nib.shape[1]
            R = P[f"{n}.signs"].shape[0]
            Wr = (lv[nib].reshape(N, K // 32, 32) * P[f"{n}.scales"].double()[..., None]).reshape(N, K)
            Wd = rot_w(Wr, R, inverse=True)
            err = (Wd - D[n].double()).abs().max().item()
            worst = max(worst, err / D[n].abs().max().item())
            x = torch.randn(K, dtype=torch.float64)
            y_rot = Wr @ fwht_blocks(x, R, P[f"{n}.signs"].double())
            y_deq = D[n].double() @ x
            worst_rot = max(worst_rot, ((y_rot - y_deq).abs().max() / y_deq.abs().max()).item())
        elif f"{n}.zeros" in P:
            nib = torch.stack([c & 15, c >> 4], 2).reshape(N, -1).long()
            zz = P[f"{n}.zeros"]
            z = torch.stack([zz & 15, zz >> 4], 2).reshape(N, -1)[:, :nib.shape[1] // 32].double()
            K = nib.shape[1]
            Wd = ((nib.double().reshape(N, K // 32, 32) - z[..., None]) * P[f"{n}.scales"].double()[..., None]).reshape(N, K)
            worst = max(worst, (Wd - D[n].double()).abs().max().item() / D[n].abs().max().item())
        else:
            Wd = c.double() * P[f"{n}.scales"].double()[:, None]
            worst = max(worst, (Wd - D[n].double()).abs().max().item() / D[n].abs().max().item())
    print(f"verify: packed -> dequant vs deq file, worst rel err {worst:.2e}; block-FWHT path vs deq matmul "
          f"worst rel err {worst_rot:.2e}")
    assert worst < 1e-6 and worst_rot < 1e-6   # the deq file is fp32: ~6e-8 rounding
    assert set(D) == set(sd), "deq file tensor names differ from the release"
    m = load_model()
    info = m.load_state_dict(D, strict=False)
    print("load deq:", info)
    data = load_data()
    ref = torch.load(OUT / "ref_topk.pt")
    s = score(m, data["test"], ref)
    rec = json.loads((RES / "quant.json").read_text()).get(v)
    print("deq file score", json.dumps(s))
    if rec:
        print("results/quant.json  ", json.dumps(rec["text"]))
        assert abs(rec["text"]["kl"] - s["kl"]) < 1e-5 and abs(rec["text"]["ppl"] - s["ppl"]) < 1e-3


# ---------- selftest ----------

def stage_selftest():
    for R in (128, 256):
        Rm = rotation(R)
        assert (Rm @ Rm.T - torch.eye(R, dtype=torch.float64)).abs().max() < 1e-12, R
        x = torch.randn(R * 3, dtype=torch.float64)
        ref = torch.cat([Rm @ x[i * R:(i + 1) * R] for i in range(3)])
        assert (fwht_blocks(x, R, signs(R)) - ref).abs().max() < 1e-12, R
    lv = lloyd_max(4)
    x = torch.randn(1000, 32, dtype=torch.float64) * 1.3
    assert (nearest(x, lv) == (x.unsqueeze(-1) - lv).abs().argmin(-1)).all()
    torch.manual_seed(0)
    N, K = 256, 640
    X = torch.randn(4096, K, dtype=torch.float64) * (torch.rand(K, dtype=torch.float64) + 0.2)
    X[:, :16] *= 6
    H = X.T @ X / len(X)
    w = torch.randn(N, K) * 0.05
    for bits in (4, 3):
        codes, scales = gq(w, H, bits, 128)
        Wq = deq_gq(codes, scales, bits, 128)
        # round-to-nearest in the same basis, same scales, no error feedback
        Wr = rot_w(w.double(), 128).reshape(N, K // 32, 32)
        sc = scales.double()[..., None]
        near = (lv_ := lloyd_max(bits))[nearest(Wr / sc, lv_)] * sc
        Wn = rot_w(near.reshape(N, K), 128, inverse=True).float()
        e_g = (((w - Wq).double() @ H) * (w - Wq).double()).sum().item()
        e_n = (((w - Wn).double() @ H) * (w - Wn).double()).sum().item()
        print(f"{bits}-bit: GPTQ output error {e_g:.4f} vs nearest-in-same-basis {e_n:.4f}")
        assert e_g < e_n
    q, s = q_int8(w)
    assert (deq_int8(q, s) - w).abs().max() < s.float().max()
    q, s, z = q_rtn4(w)
    assert (deq_rtn4(q, s, z) - w).abs().max() < 1.1 * s.float().max()
    print("selftest ok")


if __name__ == "__main__":
    stage = sys.argv[1]
    if stage == "selftest":
        stage_selftest()
    elif stage == "data":
        stage_data()
    elif stage == "hess":
        stage_hess()
    elif stage == "gptq":
        stage_gptq()
    elif stage == "eval":
        stage_eval(sys.argv[2:] or list(VARIANTS))
    elif stage == "export":
        stage_export(sys.argv[2])
    else:
        raise SystemExit(__doc__)
