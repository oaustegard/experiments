"""NumPy reference of Cohere Transcribe 2 Nano: the spec the WGSL engine follows.

    m = load(pack_dir)                  # a pack written by pack.py: the weights the browser reads
    m = from_checkpoint(snapshot_dir)   # the fp32 checkpoint, through transformers' state dict
    out = m.transcribe(pcm16k, language="en" | None, mode="verbatim")
    # out: {"text", "ids": [per chunk], "chunks": [(start, end) samples], "words": [{"text", "timestamp"}]}

    python3 run/ref.py --check [--pack DIR]   # token identity against HF generate (fp32, dither 0)

The forward pass (features, subsampler, 24 conformer blocks, projector, decoder with a KV cache,
greedy decode, CTC forced alignment) is NumPy float32. torch is imported only by from_checkpoint and
--check; the two tokenizers are read with the `tokenizers` package. Only the frames the attention
mask keeps are computed: masked frames never reach a kept frame (keys masked, conv inputs zeroed),
so this equals transformers' padded pass.
"""
from __future__ import annotations

import json
import math
import os
import sys
import unicodedata
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # threaded OpenBLAS is 6x slower than one thread on small hosts
import numpy as np  # noqa: E402

try:
    from threadpoolctl import threadpool_limits
    threadpool_limits(1, "blas")
except Exception:  # noqa: BLE001
    pass

HERE = Path(__file__).resolve().parent
SNAPSHOT = ("/root/.cache/huggingface/hub/models--CohereLabs--cohere-transcribe-2.0-nano/"
            "snapshots/5c711e69110b7a9759876fe2e1ad4d831ab7bdc8")

SR, N_FFT, WIN, HOP, N_MELS = 16000, 512, 400, 160, 128
PREEMPH, LOG_GUARD, NORM_EPS = 0.97, 2.0 ** -24, 1e-5
MAX_CLIP_S, OVERLAP_S, ENERGY_WINDOW = 35.0, 5.0, 1600
LANGUAGES = ("ar", "de", "el", "en", "es", "fr", "it", "ja", "ko", "nl", "pl", "pt", "vi", "zh")
NO_SPACE = ("ja", "zh")
BN_EPS = 1e-5
f32 = np.float32


# ---------------------------------------------------------------- features

def mel_filters() -> np.ndarray:
    """transformers.audio_utils.mel_filter_bank(257, 128, 0, 8000, 16000, slaney, slaney, float32), [128, 257]."""
    def hz2mel(f):
        f = np.asarray(f, np.float64)
        m = 3.0 * f / 200.0
        log = f >= 1000.0
        m[log] = 15.0 + np.log(f[log] / 1000.0) * (27.0 / np.log(6.4))
        return m

    def mel2hz(m):
        m = np.asarray(m, np.float64)
        f = 200.0 * m / 3.0
        log = m >= 15.0
        f[log] = 1000.0 * np.exp((np.log(6.4) / 27.0) * (m[log] - 15.0))
        return f

    lo, hi = hz2mel([0.0])[0], hz2mel([SR / 2])[0]
    pts = mel2hz(np.linspace(lo, hi, N_MELS + 2))
    fft = np.linspace(0, SR // 2, N_FFT // 2 + 1)
    diff = np.diff(pts)
    slopes = pts[None, :] - fft[:, None]
    fb = np.maximum(0.0, np.minimum(-slopes[:, :-2] / diff[:-1], slopes[:, 2:] / diff[1:])).astype(f32)
    fb *= (2.0 / (pts[2:] - pts[:-2]))[None, :]
    return np.ascontiguousarray(fb.T)


_FB = None


def features(pcm) -> np.ndarray:
    """CohereAsrFeatureExtractor with dither 0 for one clip: [L, 128] float32, L = len // 160 (the frames the
    attention mask keeps; transformers returns one more frame, zeroed)."""
    global _FB
    if _FB is None:
        _FB = mel_filters().astype(np.float64)
    x = np.asarray(pcm, f32)
    n = len(x)
    L = n // HOP
    y = np.empty(n, f32)
    y[0] = x[0]
    y[1:] = x[1:] - f32(PREEMPH) * x[:-1]
    win = np.zeros(N_FFT)
    win[(N_FFT - WIN) // 2: (N_FFT + WIN) // 2] = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(WIN) / (WIN - 1))
    pad = np.zeros(n + N_FFT)
    pad[N_FFT // 2: N_FFT // 2 + n] = y
    idx = np.arange(L)[:, None] * HOP + np.arange(N_FFT)[None, :]
    spec = np.fft.rfft(pad[idx] * win[None, :], axis=1)
    power = spec.real ** 2 + spec.imag ** 2
    mel = np.log(power @ _FB.T + LOG_GUARD)
    mean = mel.sum(0) / L
    std = np.sqrt(((mel - mean) ** 2).sum(0) / (L - 1))
    return ((mel - mean) / (std + NORM_EPS)).astype(f32)


def split_chunks(pcm) -> list[tuple[int, int]]:
    """The feature extractor's energy-based split: [(start, end)] in samples."""
    n = len(pcm)
    if n / SR <= MAX_CLIP_S - OVERLAP_S:
        return [(0, n)]
    size, ctx = int(round(MAX_CLIP_S * SR)), int(round(OVERLAP_S * SR))
    if n <= size:
        return [(0, n)]
    x = np.asarray(pcm, f32)
    out, idx = [], 0
    while idx < n:
        if idx + size >= n:
            out.append((idx, n))
            break
        a, b = max(idx, idx + size - ctx), min(idx + size, n)
        seg = x[a:b]
        if len(seg) <= ENERGY_WINDOW:
            cut = (a + b) // 2
        else:
            best, cut = math.inf, a
            for i in range(0, len(seg) - ENERGY_WINDOW, ENERGY_WINDOW):
                w = seg[i: i + ENERGY_WINDOW]
                e = float(np.sqrt(np.mean(w * w, dtype=f32)))
                if e < best:
                    best, cut = e, a + i
        cut = max(idx + 1, min(cut, n))
        out.append((idx, cut))
        idx = cut
    return [(s, e) for s, e in out if e > s]


# ---------------------------------------------------------------- weights

def tree_from_state_dict(sd: dict, cfg: dict, round16: bool = False) -> dict:
    """The model's weights as the tree a pack stores, from transformers' state dict (name -> float32 array).

    A matrix leaf is {"name": state-dict key, "w": [N, K], "b": [N] or None}. Conv weights are flattened to
    [out, k...]; the conv module's BatchNorm (running statistics) is folded into its depthwise conv.
    round16: round everything that is not a matrix leaf to fp16 first, as a pack stores it (and as
    quant.apply_scheme rewrites the model), so the folded values are those of the packed weights.
    """
    def a(k):
        v = np.asarray(sd[k], f32)
        return v.astype(np.float16).astype(f32) if round16 else v

    def M(k, bias=True):
        w = np.asarray(sd[k + ".weight"], f32)
        b = a(k + ".bias") if bias and (k + ".bias") in sd else None
        return {"name": k + ".weight", "w": np.ascontiguousarray(w.reshape(w.shape[0], -1)), "b": b}

    def small(k):
        w = a(k + ".weight")
        return {"w": np.ascontiguousarray(w.reshape(w.shape[0], -1)), "b": a(k + ".bias")}

    S = "model.encoder.subsampler."
    t = {"sub": {"c0": small(S + "layers.0"), "dw1": small(S + "layers.2"), "pw1": small(S + "layers.3"),
                 "dw2": small(S + "layers.5"), "pw2": small(S + "layers.6"), "out": M(S + "linear")}}
    enc = []
    for i in range(cfg["encoder_config"]["num_hidden_layers"]):
        p = f"model.encoder.layers.{i}."
        g = a(p + "conv.norm.weight").astype(np.float64) / np.sqrt(a(p + "conv.norm.running_var").astype(np.float64) + BN_EPS)
        dw = a(p + "conv.depthwise_conv.weight").astype(np.float64).reshape(-1, cfg["encoder_config"]["conv_kernel_size"])
        db = (a(p + "conv.depthwise_conv.bias").astype(np.float64) - a(p + "conv.norm.running_mean")) * g + a(p + "conv.norm.bias")
        B = {"n_ff1": a(p + "norm_feed_forward1.weight"), "n_att": a(p + "norm_self_att.weight"),
             "n_conv": a(p + "norm_conv.weight"), "n_ff2": a(p + "norm_feed_forward2.weight"),
             "qn": a(p + "self_attn.q_norm.weight"), "kn": a(p + "self_attn.k_norm.weight"),
             "dw": {"w32": (dw * g[:, None]).astype(f32), "b32": db.astype(f32)}}
        for n in ("q", "k", "v", "o"):
            B[n] = M(p + f"self_attn.{n}_proj")
        for f in ("ff1", "ff2"):
            for n in ("gate", "up", "down"):
                B[f"{f}_{n}"] = M(p + f"feed_forward{f[2]}.{n}_proj")
        B["pw1"], B["pw2"] = M(p + "conv.pointwise_conv1"), M(p + "conv.pointwise_conv2")
        enc.append(B)
    t["enc"] = enc
    t["out_norm"] = a("model.encoder.out_norm.weight")
    t["proj"] = M("model.multi_modal_projector.linear")
    t["tab"] = M("model.decoder.embed_tokens")
    dec = []
    for i in range(cfg["decoder_config"]["num_hidden_layers"]):
        p = f"model.decoder.layers.{i}."
        B = {"n1": a(p + "input_layernorm.weight"), "n2": a(p + "post_attention_layernorm.weight"),
             "n3": a(p + "final_layernorm.weight")}
        for s, mod in (("s", "self_attn"), ("c", "encoder_attn")):
            for n in ("q", "k", "v", "o"):
                B[s + n] = M(p + f"{mod}.{n}_proj")
            B[s + "qn"], B[s + "kn"] = a(p + f"{mod}.q_norm.weight"), a(p + f"{mod}.k_norm.weight")
        for n in ("gate", "up", "down"):
            B[n] = M(p + f"mlp.{n}_proj")
        dec.append(B)
    t["dec"] = dec
    t["dec_norm"] = a("model.decoder.norm.weight")
    layer = cfg["alignment_head_config"]["word_timestamp_layer"]
    t["ctc"] = M(f"alignment_head.word_timestamp_head.{layer}")
    return t


def dims_of(cfg: dict) -> dict:
    e, d, h = cfg["encoder_config"], cfg["decoder_config"], cfg["alignment_head_config"]
    return {"n_mels": e["num_mel_bins"], "enc_d": e["hidden_size"], "enc_layers": e["num_hidden_layers"],
            "enc_heads": e["num_attention_heads"], "enc_ff": e["intermediate_size"], "enc_kernel": e["conv_kernel_size"],
            "sub_channels": e["subsampling_conv_channels"], "enc_eps": e["rms_norm_eps"],
            "enc_theta": e["rope_parameters"]["rope_theta"],
            "dec_d": d["hidden_size"], "dec_layers": d["num_hidden_layers"], "dec_heads": d["num_attention_heads"],
            "dec_kv_heads": d["num_key_value_heads"], "dec_head_dim": d["head_dim"], "dec_ff": d["intermediate_size"],
            "dec_eps": d["rms_norm_eps"], "dec_theta": d["rope_parameters"]["rope_theta"], "vocab": d["vocab_size"],
            "ctc_layer": h["word_timestamp_layer"], "ctc_vocab": h["vocab_size"]}


def from_checkpoint(snapshot: str = SNAPSHOT) -> "Model":
    """The fp32 checkpoint (bf16 on disk) as transformers loads it."""
    import torch
    from transformers import CohereAsrV2ForConditionalGeneration

    model = CohereAsrV2ForConditionalGeneration.from_pretrained(snapshot, dtype=torch.float32).eval()
    sd = {k: v.detach().float().numpy() for k, v in model.state_dict().items()}
    cfg = json.loads((Path(snapshot) / "config.json").read_text())
    gen = generation_of(snapshot)
    return Model(tree_from_state_dict(sd, cfg), dims_of(cfg), gen, snapshot)


def generation_of(tok_dir) -> dict:
    """Prompt ids and limits, from the tokenizer and generation config."""
    tok_dir = Path(tok_dir)
    vocab = json.loads((tok_dir / "tokenizer.json").read_text())["model"]["vocab"]
    g = json.loads((tok_dir / "generation_config.json").read_text())
    return {"start": g["decoder_start_token_id"], "eos": g["eos_token_id"], "max_length": g["max_length"],
            "prefix": [vocab["<|startofcontext|>"], vocab["<|startoftranscript|>"], vocab["<|pnc|>"]],
            "modes": {m: vocab[f"<|{m}|>"] for m in ("verbatim", "clean")},
            "languages": {l: vocab[f"<|{l}|>"] for l in LANGUAGES}, "unklang": vocab["<|unklang|>"]}


def unnibble(q, K):
    """A "nib4" matrix (pack.py): uint8 [rows, K8 / 2] -> int8 codes [rows, K]."""
    c = np.empty((q.shape[0], q.shape[1] * 2), np.int8)
    c[:, 0::2] = q & 15
    c[:, 1::2] = q >> 4
    return ((c ^ 8) - 8)[:, :K]


def load(pack_dir) -> "Model":
    """Read a pack (pack.py): every leaf decoded to float32 (codes times scale)."""
    pack_dir = Path(pack_dir)
    m = json.loads((pack_dir / "manifest.json").read_text())
    if m["format"] != "cohere-transcribe-pack/1":
        raise ValueError(f"unknown format {m['format']!r}")
    data = np.memmap(pack_dir / "weights.bin", dtype=np.uint8, mode="r")

    def t(r):
        dt = np.dtype(r["dtype"])
        return np.frombuffer(data, dtype=dt, count=r["length"] // dt.itemsize, offset=r["offset"]).reshape(r["dims"])

    def matrix(r):
        if "q" in r:
            q, s = t(r["q"]), t(r["s"]).astype(f32)
            q = (unnibble(q, r["K"]) if r.get("fmt") == "nib4" else q).astype(f32)
            w = q * s[:, None] if s.ndim == 1 else q * np.repeat(s, r["group"], axis=1)[:, : q.shape[1]]
        else:
            w = t(r["f16"] if "f16" in r else r["f32"]).astype(f32)
        return {"w": np.ascontiguousarray(w[: r["N"]]), "b": t(r["b"]).astype(f32)[: r["N"]] if "b" in r else None}

    def walk(r):
        if isinstance(r, list):
            return [walk(x) for x in r]
        if "offset" in r:
            return t(r).astype(f32)
        if "K" in r and "N" in r:
            return matrix(r)
        return {k: walk(v) for k, v in r.items()}

    return Model(walk(m["weights"]), m["dims"], m["generation"], pack_dir)


# ---------------------------------------------------------------- forward

def rms(x, w, eps):
    v = np.mean(x * x, axis=-1, keepdims=True, dtype=f32)
    return (x * (f32(1.0) / np.sqrt(v + f32(eps)))) * w


def silu(x):
    with np.errstate(over="ignore"):
        return x / (f32(1.0) + np.exp(-x))


def sigmoid(x):
    with np.errstate(over="ignore"):
        return f32(1.0) / (f32(1.0) + np.exp(-x))


def softmax(x):
    e = np.exp(x - x.max(-1, keepdims=True))
    return e / e.sum(-1, keepdims=True)


def rope_table(theta, hd, n):
    """cos, sin [n, hd / 2] as transformers forms them: float32 inverse frequencies and angles."""
    inv = (f32(1.0) / np.power(f32(theta), np.arange(0, hd, 2, dtype=f32) / f32(hd))).astype(f32)
    ang = (np.arange(n, dtype=f32)[:, None] * inv[None, :]).astype(f32)
    return np.cos(ang).astype(f32), np.sin(ang).astype(f32)


def rope(x, cos, sin):
    """x [..., hd] rotated (rotate_half convention); cos, sin broadcast over [..., hd / 2]."""
    h = x.shape[-1] // 2
    a, b = x[..., :h], x[..., h:]
    return np.concatenate([a * cos - b * sin, b * cos + a * sin], axis=-1)


def mm(x, m):
    y = x @ m["w"].T
    return y if m["b"] is None else y + m["b"]


class Model:
    def __init__(self, tree, dims, gen, tok_dir):
        self.t, self.dims, self.gen, self.tok_dir = tree, dims, gen, Path(tok_dir)
        self._tok = self._atok = None

    # ---- encoder
    def subsample(self, feat):
        """[L, 128] features -> [ceil(L / 8), 768]."""
        s = self.t["sub"]
        C = self.dims["sub_channels"]

        def taps(x, T, F):  # x [C?, T', F'] padded by 1 -> the 9 stride-2 taps, [9, ..., T, F]
            return np.stack([x[..., i: i + 2 * T: 2, j: j + 2 * F: 2] for i in range(3) for j in range(3)])

        def out_len(n):
            return (n - 1) // 2 + 1

        L, F = feat.shape
        T1, F1 = out_len(L), out_len(F)
        x = np.einsum("ck,ktf->ctf", s["c0"]["w"], taps(np.pad(feat, 1), T1, F1)) + s["c0"]["b"][:, None, None]
        x = silu(x.astype(f32))
        for dw, pw in (("dw1", "pw1"), ("dw2", "pw2")):
            T2, F2 = out_len(x.shape[1]), out_len(x.shape[2])
            tp = taps(np.pad(x, ((0, 0), (1, 1), (1, 1))), T2, F2)                 # [9, C, T2, F2]
            x = np.einsum("ck,kctf->ctf", s[dw]["w"], tp) + s[dw]["b"][:, None, None]
            x = np.einsum("oc,ctf->otf", s[pw]["w"], x) + s[pw]["b"][:, None, None]
            x = silu(x.astype(f32))
        x = x.transpose(1, 0, 2).reshape(x.shape[1], C * x.shape[2])              # [T, c * 16 + f]
        return mm(x, s["out"]).astype(f32)

    def encode(self, feat, layers=False):
        """features [L, 128] -> (encoder output [T, 768] after out_norm, block `ctc_layer` output [T, 768]).
        layers=True also returns every block's output."""
        d = self.dims
        H, D, eps, K = d["enc_heads"], d["enc_d"], d["enc_eps"], d["enc_kernel"]
        hd = D // H
        x = self.subsample(feat)
        T = x.shape[0]
        cos, sin = rope_table(d["enc_theta"], hd, T)
        cos, sin = cos[:, None, :], sin[:, None, :]
        ctc_in, outs = None, []

        def ff(y, B, f):
            return mm(silu(mm(y, B[f + "_gate"])) * mm(y, B[f + "_up"]), B[f + "_down"])

        for i, B in enumerate(self.t["enc"]):
            x = x + f32(0.5) * ff(rms(x, B["n_ff1"], eps), B, "ff1")
            y = rms(x, B["n_att"], eps)
            q = rope(rms(mm(y, B["q"]).reshape(T, H, hd), B["qn"], eps), cos, sin).transpose(1, 0, 2)
            k = rope(rms(mm(y, B["k"]).reshape(T, H, hd), B["kn"], eps), cos, sin).transpose(1, 0, 2)
            v = mm(y, B["v"]).reshape(T, H, hd).transpose(1, 0, 2)
            a = softmax((q @ k.transpose(0, 2, 1)) * f32(hd ** -0.5)) @ v
            x = x + mm(a.transpose(1, 0, 2).reshape(T, D), B["o"])
            y = mm(rms(x, B["n_conv"], eps), B["pw1"])
            g = np.pad(y[:, :D] * sigmoid(y[:, D:]), ((K // 2, K // 2), (0, 0)))
            c = sum(g[j: j + T] * B["dw"]["w32"][:, j] for j in range(K)) + B["dw"]["b32"]
            x = x + mm(silu(c.astype(f32)), B["pw2"])
            x = (x + f32(0.5) * ff(rms(x, B["n_ff2"], eps), B, "ff2")).astype(f32)
            if i == d["ctc_layer"]:
                ctc_in = x
            if layers:
                outs.append(x)
        enc = rms(x, self.t["out_norm"], eps).astype(f32)
        return (enc, ctc_in, outs) if layers else (enc, ctc_in)

    # ---- decoder
    def prompt(self, language=None, mode="verbatim"):
        g = self.gen
        lang = g["unklang"] if language in (None, "auto") else g["languages"][language]
        return [g["start"], *g["prefix"], g["modes"][mode], lang]

    def decode(self, enc, prompt, max_length=None):
        """Greedy decode with a KV cache. Returns (ids, logits): the generated ids (the end-of-text token
        included when it stopped there) and the logits of every generated step, [n, vocab]."""
        d, t = self.dims, self.t
        H, HK, hd, D, eps = d["dec_heads"], d["dec_kv_heads"], d["dec_head_dim"], d["dec_d"], d["dec_eps"]
        max_length = max_length or self.gen["max_length"]
        scale = f32(hd ** -0.5)
        mem = mm(enc, t["proj"]).astype(f32)
        Te = mem.shape[0]
        cross = [(rms(mm(mem, B["ck"]).reshape(Te, H, hd), B["ckn"], eps).transpose(1, 0, 2),
                  mm(mem, B["cv"]).reshape(Te, H, hd).transpose(1, 0, 2)) for B in t["dec"]]
        cos, sin = rope_table(d["dec_theta"], hd, max_length)
        kc = [np.zeros((HK, max_length, hd), f32) for _ in t["dec"]]
        vc = [np.zeros((HK, max_length, hd), f32) for _ in t["dec"]]
        rep = H // HK

        def step(tok, pos):
            x = t["tab"]["w"][tok]
            for i, B in enumerate(t["dec"]):
                y = rms(x, B["n1"], eps)
                q = rope(rms(mm(y, B["sq"]).reshape(H, hd), B["sqn"], eps), cos[pos], sin[pos])
                kc[i][:, pos] = rope(rms(mm(y, B["sk"]).reshape(HK, hd), B["skn"], eps), cos[pos], sin[pos])
                vc[i][:, pos] = mm(y, B["sv"]).reshape(HK, hd)
                kk, vv = np.repeat(kc[i][:, : pos + 1], rep, axis=0), np.repeat(vc[i][:, : pos + 1], rep, axis=0)
                a = softmax(np.einsum("hd,hjd->hj", q, kk) * scale)
                x = x + mm(np.einsum("hj,hjd->hd", a, vv).reshape(D), B["so"])
                q = rms(mm(rms(x, B["n2"], eps), B["cq"]).reshape(H, hd), B["cqn"], eps)
                a = softmax(np.einsum("hd,hjd->hj", q, cross[i][0]) * scale)
                x = x + mm(np.einsum("hj,hjd->hd", a, cross[i][1]).reshape(D), B["co"])
                y = rms(x, B["n3"], eps)
                x = (x + mm(silu(mm(y, B["gate"])) * mm(y, B["up"]), B["down"])).astype(f32)
            return rms(x, t["dec_norm"], eps) @ t["tab"]["w"].T

        lg = None
        for pos, tok in enumerate(prompt):
            lg = step(tok, pos)
        ids, logits, pos = [], [], len(prompt)
        while pos < max_length:
            logits.append(lg)
            tok = int(np.argmax(lg))
            ids.append(tok)
            if tok == self.gen["eos"]:
                break
            pos += 1
            if pos >= max_length:
                break
            lg = step(tok, pos - 1)
        return ids, np.stack(logits)

    # ---- tokenizers and word timestamps (processing_cohere_asr_v2.align_word_timestamps, CTC head only)
    @property
    def tok(self):
        if self._tok is None:
            from tokenizers import Tokenizer
            self._tok = Tokenizer.from_file(str(self.tok_dir / "tokenizer.json"))
            f = self.tok_dir / "alignment_tokenizer.json"
            self._atok = Tokenizer.from_file(str(f if f.exists() else self.tok_dir / "alignment_tokenizer" / "tokenizer.json"))
        return self._tok

    def text(self, ids):
        return self.tok.decode([i for i in ids], skip_special_tokens=True).strip()

    def ctc_log_probs(self, ctc_in):
        z = mm(ctc_in, self.t["ctc"]).astype(f32)
        z = z - z.max(-1, keepdims=True)
        return z - np.log(np.exp(z).sum(-1, keepdims=True))

    def alignment_targets(self, text, language):
        """[(word, [labels])], the words of `text` with their CTC labels (none for punctuation), and the blank id."""
        tok = self.tok
        return alignment_targets(tok, self._atok, text, language), self._atok.token_to_id("▁")

    def align(self, text, language, log_probs, n_mel):
        """Word times of one chunk: [(word, start_s, end_s)] for words with labels, or None when the frames are
        too few for the labels. log_probs [T, classes]; n_mel = the chunk's valid spectrogram frames."""
        words, blank = self.alignment_targets(text, language)
        labels = [x for _, ls in words for x in ls]
        if not labels:
            return []
        repeats = sum(a == b for a, b in zip(labels, labels[1:]))
        T = -(-n_mel // 8)
        split = next((p for p in (1, 2) if T * p >= len(labels) + repeats), None)
        if split is None:
            return None
        lp = log_probs[:T]
        if split > 1:
            lp = np.repeat(lp, split, axis=0)
        path = forced_align(lp, labels, blank)
        step = 8 // split
        spans = [(s * step, e * step) for s, e in merge_spans(path, blank)]
        it, out = iter(spans), []
        for word, ls in words:
            sp = [next(it) for _ in ls]
            if sp:
                out.append((word, sp[0][0] * 0.01, min(sp[-1][1], n_mel) * 0.01))
        return out

    # ---- whole pipeline
    def transcribe(self, pcm, language=None, mode="verbatim", timestamps=True):
        pcm = np.asarray(pcm, f32)
        chunks = split_chunks(pcm)
        ids, texts, words = [], [], []
        for s, e in chunks:
            feat = features(pcm[s:e])
            enc, ctc_in = self.encode(feat)
            out, _ = self.decode(enc, self.prompt(language, mode))
            ids.append(out)
            txt = self.text(out)
            texts.append(txt)
            if timestamps:
                al = self.align(txt, None if language in (None, "auto") else language, self.ctc_log_probs(ctc_in), feat.shape[0])
                for w, a, b in al or []:
                    words.append({"text": w, "timestamp": (round(s / SR + a, 2), round(s / SR + b, 2))})
        kept = [t for t in texts if t.strip()]
        lang = None if language in (None, "auto") else language
        no_space = lang in NO_SPACE or (lang is None and is_cjk_script("".join(kept)))
        return {"text": ("" if no_space else " ").join(kept), "ids": ids, "chunks": chunks, "texts": texts, "words": words}


# ---------------------------------------------------------------- CTC forced alignment

def alignment_targets(tok, atok, text, language):
    """CohereAsrV2Processor._map_to_ctc_labels: [(word, [labels])]. Words are split at spaces on the decoder
    tokenizer's normalized text; Chinese and Japanese (or, with language None, text mostly in their scripts)
    are timed token by token. tok / atok: tokenizers.Tokenizer of the decoder and of the alignment head."""
    from tokenizers import pre_tokenizers

    blank = atok.token_to_id("▁")
    if language in NO_SPACE or (language is None and is_cjk_script(text)):
        pieces = tok.encode(text, add_special_tokens=False).tokens
    else:
        sp = pre_tokenizers.Metaspace(replacement="▁", prepend_scheme="never", split=True)
        pieces = [w for w, _ in sp.pre_tokenize_str(tok.normalizer.normalize_str(text))]
    words = []
    for p in pieces:
        word = tok.decoder.decode([p])
        lab = atok.encode(unicodedata.normalize("NFKC", word).casefold(), add_special_tokens=False).ids
        words.append((word, [x for x in lab if x != blank]))
    return words


def forced_align(log_probs, labels, blank):
    """torchaudio.functional.forced_align for one sequence: the label of every frame, [T] ints.
    Same recurrence and tie-breaks as torchaudio's C++ (stay, then advance one, then skip a blank)."""
    lp = np.asarray(log_probs, f32)
    T, L = lp.shape[0], len(labels)
    S = 2 * L + 1
    R = sum(labels[i] == labels[i - 1] for i in range(1, L))
    if T < L + R:
        raise ValueError("too few frames for the labels")
    ext = [blank if i % 2 == 0 else labels[i // 2] for i in range(S)]
    NEG = f32(-np.inf)
    prev = np.full(S, NEG, f32)
    back = np.full((T, S), -1, np.int8)
    start = 0 if T - (L + R) > 0 else 1
    end = 1 if S == 1 else 2
    for i in range(start, end):
        prev[i] = lp[0, ext[i]]
    for t in range(1, T):
        if T - t <= L + R:
            if start % 2 == 1 and labels[start // 2] != labels[start // 2 + 1]:
                start += 1
            start += 1
        if t <= L + R:
            if end % 2 == 0 and end < 2 * L and labels[end // 2 - 1] != labels[end // 2]:
                end += 1
            end += 1
        cur = np.full(S, NEG, f32)
        lo = start
        if start == 0:
            cur[0] = prev[0] + lp[t, blank]
            back[t, 0] = 0
            lo = 1
        for i in range(lo, end):
            x0, x1, x2 = prev[i], prev[i - 1], NEG
            if i % 2 != 0 and i != 1 and labels[i // 2] != labels[i // 2 - 1]:
                x2 = prev[i - 2]
            if x2 > x1 and x2 > x0:
                r, back[t, i] = x2, 2
            elif x1 > x0 and x1 > x2:
                r, back[t, i] = x1, 1
            else:
                r, back[t, i] = x0, 0
            cur[i] = r + lp[t, ext[i]]
        prev = cur
    i = S - 1 if prev[S - 1] > prev[S - 2] else S - 2
    path = [0] * T
    for t in range(T - 1, -1, -1):
        path[t] = ext[i]
        i -= int(back[t, i])
    return path


def merge_spans(path, blank):
    """torchaudio.functional.merge_tokens: (start, end) of every run of one non-blank label."""
    out, s = [], 0
    for t in range(1, len(path) + 1):
        if t == len(path) or path[t] != path[s]:
            if path[s] != blank:
                out.append((s, t))
            s = t
    return out


def is_cjk_char(ch):
    c = ord(ch)
    return ((0x4E00 <= c <= 0x9FFF) or (0x3400 <= c <= 0x4DBF) or (0x20000 <= c <= 0x2A6DF) or (0x2A700 <= c <= 0x2B73F)
            or (0x2B740 <= c <= 0x2B81F) or (0x2B820 <= c <= 0x2CEAF) or (0xF900 <= c <= 0xFAFF) or (0x2F800 <= c <= 0x2FA1F)
            or (0x3040 <= c <= 0x30FF) or (0x31F0 <= c <= 0x31FF) or (0xFF66 <= c <= 0xFF9F))


def is_cjk_script(text):
    letters = [ch for ch in text if unicodedata.category(ch).startswith("L")]
    return 2 * sum(is_cjk_char(ch) for ch in letters) > len(letters)


# ---------------------------------------------------------------- check against transformers

def check(pack=None, clips=None, verbose=True):
    """ref.py tokens against HF generate (fp32, dither 0) on the test clips, language given and auto.
    With `pack`, HF runs on the pack's weights (quant.apply_scheme of the pack's scheme) instead."""
    import glob
    import soundfile as sf
    import torch
    from transformers import AutoProcessor, CohereAsrV2ForConditionalGeneration

    proc = AutoProcessor.from_pretrained(SNAPSHOT)
    proc.feature_extractor.dither = 0.0
    hf = CohereAsrV2ForConditionalGeneration.from_pretrained(SNAPSHOT, dtype=torch.float32).eval()
    if pack:
        sys.path.insert(0, str(HERE))
        import quant
        scheme = json.loads((Path(pack) / "manifest.json").read_text())["scheme"]
        quant.apply_scheme(hf, scheme)
        m = load(pack)
        what = f"pack {Path(pack).name} ({scheme})"
    else:
        sd = {k: v.detach().float().numpy() for k, v in hf.state_dict().items()}
        cfg = json.loads((Path(SNAPSHOT) / "config.json").read_text())
        m = Model(tree_from_state_dict(sd, cfg), dims_of(cfg), generation_of(SNAPSHOT), SNAPSHOT)
        what = "fp32 checkpoint"
    files = clips or sorted(glob.glob(SNAPSHOT + "/tests/audio/*.wav"))
    ok = n = 0
    worst = {"feat": 0.0, "enc": 0.0, "logit": 0.0, "ctc": 0.0, "ts": 0.0}
    for f in files:
        pcm, sr = sf.read(f, dtype="float32")
        assert sr == SR
        name = Path(f).name.split("__")[0]
        for lang in (name[:2], None):
            inp = proc.apply_transcription_request(pcm, language=lang)
            with torch.no_grad():
                out = hf.generate(**inp, return_word_timestamp_logits=True)
                eo = hf.model.encoder(inp["input_features"], attention_mask=inp["attention_mask"])
            seq = out.sequences[0].tolist()
            feat = features(pcm)
            L = feat.shape[0]
            enc, ctc_in = m.encode(feat)
            prompt = m.prompt(lang)
            ids, logits = m.decode(enc, prompt)
            same = prompt + ids == seq
            ok += same
            n += 1
            T = enc.shape[0]
            worst["feat"] = max(worst["feat"], float(np.abs(feat - inp["input_features"][0, :L].numpy()).max()))
            worst["enc"] = max(worst["enc"], float(np.abs(enc - eo.last_hidden_state[0, :T].numpy()).max()))
            with torch.no_grad():
                hl = hf(input_features=inp["input_features"], attention_mask=inp["attention_mask"],
                        decoder_input_ids=torch.tensor([seq[:-1]])).logits[0, len(prompt) - 1:].numpy()
            k = min(len(hl), len(logits))
            worst["logit"] = max(worst["logit"], float(np.abs(hl[:k] - logits[:k]).max()))
            lp = m.ctc_log_probs(ctc_in)
            hlp = out.alignment_logits.word_timestamp_logits[0, :T].float().log_softmax(-1).numpy()
            worst["ctc"] = max(worst["ctc"], float(np.abs(lp - hlp).max()))
            txt = proc.decode(out.sequences, skip_special_tokens=True)[0]
            hts = proc.align_word_timestamps([txt], out.alignment_logits, inp["attention_mask"], language=lang)[0]["chunks"]
            mine = m.align(m.text(ids), lang, lp, L)
            ts_same = len(mine) == len(hts) and all(w == h["text"] for (w, _, _), h in zip(mine, hts))
            dts = max((max(abs(a - h["timestamp"][0]), abs(b - h["timestamp"][1])) for (_, a, b), h in zip(mine, hts)), default=0.0) if ts_same else float("inf")
            worst["ts"] = max(worst["ts"], dts)
            if verbose:
                print(f"{name} lang={lang}: {'ok  ' if same else 'DIFF'} {len(ids)} tokens, {len(hts)} words, "
                      f"max word-time diff {dts * 1000:.0f} ms | {m.text(ids)[:70]}", flush=True)
            if not same:
                j = next((i for i, (a, b) in enumerate(zip(prompt + ids, seq)) if a != b), min(len(ids) + 6, len(seq)))
                print(f"   first difference at {j}: ref {(prompt + ids)[j:j + 4]} hf {seq[j:j + 4]}")
    print(f"{what}: tokens identical to HF generate {ok}/{n}; max |diff| features {worst['feat']:.3g}, encoder "
          f"{worst['enc']:.3g}, logits {worst['logit']:.3g}, CTC log-probs {worst['ctc']:.3g}; word times {worst['ts'] * 1000:.0f} ms")
    return ok == n and worst["ts"] <= 0.0801


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--pack")
    ap.add_argument("audio", nargs="*")
    a = ap.parse_args()
    if a.check:
        sys.exit(0 if check(a.pack, a.audio or None) else 1)
    import soundfile as sf

    mdl = load(a.pack) if a.pack else from_checkpoint()
    for f in a.audio:
        pcm, _ = sf.read(f, dtype="float32")
        r = mdl.transcribe(pcm)
        print(f, r["text"], r["words"][:5])
