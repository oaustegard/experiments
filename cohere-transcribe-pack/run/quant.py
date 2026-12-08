"""Weight quantization schemes for Cohere Transcribe 2 Nano packs.

apply_scheme(model, scheme) rewrites a transformers CohereAsrV2ForConditionalGeneration in
place with the values a pack would decode to (integer codes times an fp16 scale) and returns
the bytes that pack would occupy. quantize() is the single arithmetic both this module and a
pack writer use, so a WER measured on the rewritten model is the WER of the packed weights,
up to the float error of the runtime.

Public API (a contract: another module's pack.py imports these names):
  parse_scheme(s)          -> {part: spec}, every part present, unnamed parts "f32"
  part_of(name)            -> part name for a state-dict key, "tied" for proj_out.weight,
                              None for tensors that stay fp16 in any pack
  quantize(w, spec)        -> (codes int8 like w, scales float16 (out,) or (out, in//G))
  apply_scheme(model, s)   -> {"raw", "entropy", "parts", ...} (bytes)

Scheme grammar: comma-separated `part=spec`, later entries override earlier ones.

  parts   tab        decoder token table model.decoder.embed_tokens (tied to the output
                     projection proj_out, stored once)
          sub        encoder.subsampler.linear (4096 -> 768)
          enc.attn   encoder q, k, v, o projections
          enc.ff     encoder feed_forward1 and feed_forward2: gate, up, down
          enc.conv   encoder conv.pointwise_conv1 and pointwise_conv2 (the depthwise conv
                     stays f16)
          proj       multi_modal_projector.linear (768 -> 1024)
          dec.self   decoder self-attention q, k, v, o
          dec.cross  decoder cross-attention q, k, v, o
          dec.ff     decoder mlp gate, up, down
          ctc        alignment_head.word_timestamp_head.8.weight (14965 x 768 x 1); only
                     the word-timestamp head reads it, so transcription is unaffected
          aliases    all = every part above; enc = enc.attn + enc.ff + enc.conv;
                     dec = dec.self + dec.cross + dec.ff

  specs   f32 | f16
          r<L>       one scale per row (output channel); codes in [-L, L], L <= 127
          g<G>r<L>   one scale per group of G consecutive weights within a row
          ...m       suffix: pick each scale by a clip search that minimises squared error
                     instead of using max-abs / L

  A bare scheme "f32" leaves the whole model untouched and counts 4 bytes per parameter;
  a bare "f16" is the same as all=f16. Parts a scheme does not name stay f32 (4 bytes).

Everything not named by a part (norms, biases, subsampler conv2d, depthwise conv, BatchNorm,
the word-boundary head, the rest of the alignment head) is fp16 in any pack. Rotary tables
are regenerated at load and cost 0 bytes.

Byte counts per quantized tensor:
  raw      codes bit-packed at ceil(log2(2L+1)) bits, plus 2 bytes per scale
  entropy  order-0 entropy of the codes (what gzip or brotli approach), plus scales
"""
from __future__ import annotations

import math
import re

import numpy as np

PARTS = ("tab", "sub", "enc.attn", "enc.ff", "enc.conv", "proj", "dec.self", "dec.cross", "dec.ff", "ctc")
ALIASES = {
    "all": PARTS,
    "enc": ("enc.attn", "enc.ff", "enc.conv"),
    "dec": ("dec.self", "dec.cross", "dec.ff"),
}
CLIPS = (1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4)
SPEC_RE = re.compile(r"(?:g(\d+))?r(\d+)(m?)")
MIN_SCALE = float(2.0 ** -24)  # smallest fp16 subnormal: keeps an all-zero row's scale nonzero


# part -> patterns over a transformers state-dict key (first) and the key the checkpoint file
# itself uses (second, NeMo-style), so a writer reading either gets the same answer
_PART_PATTERNS = (
    ("tab", r"model\.decoder\.embed_tokens\.weight|transf_decoder\._decoder\.embedding\.token_embedding\.weight"),
    ("sub", r"model\.encoder\.subsampler\.linear\.weight|encoder\.pre_encode\.out\.weight"),
    ("proj", r"model\.multi_modal_projector\.linear\.weight|transf_decoder\._decoder\.encoder_bridge\.weight"),
    ("ctc", r"alignment_head\.word_timestamp_head\.8\.weight|aux_ctc\.heads\.8\.net\.1\.weight"),
    ("enc.attn", r"model\.encoder\.layers\.\d+\.self_attn\.[qkvo]_proj\.weight"
                 r"|encoder\.layers\.\d+\.self_attn\.linear_(?:q|k|v|out)\.weight"),
    ("enc.ff", r"(?:model\.)?encoder\.layers\.\d+\.feed_forward[12]\.(?:gate|up|down)_proj\.weight"),
    ("enc.conv", r"(?:model\.)?encoder\.layers\.\d+\.conv\.pointwise_conv[12]\.weight"),
    ("dec.self", r"model\.decoder\.layers\.\d+\.self_attn\.[qkvo]_proj\.weight"
                 r"|transf_decoder\._decoder\.layers\.\d+\.self_attention\.[qkvo]_proj\.weight"),
    ("dec.cross", r"model\.decoder\.layers\.\d+\.encoder_attn\.[qkvo]_proj\.weight"
                  r"|transf_decoder\._decoder\.layers\.\d+\.cross_attention\.[qkvo]_proj\.weight"),
    ("dec.ff", r"model\.decoder\.layers\.\d+\.mlp\.(?:gate|up|down)_proj\.weight"
               r"|transf_decoder\._decoder\.layers\.\d+\.ffn\.(?:gate|up|down)_proj\.weight"),
)
_PART_RES = tuple((p, re.compile(rx)) for p, rx in _PART_PATTERNS)


def part_of(name: str) -> str | None:
    """Map a weight name to its part; "tied" for proj_out.weight; None if it stays fp16.

    Accepts the names of a loaded transformers model (model.state_dict() keys) and, equally,
    the names inside the checkpoint's model.safetensors (encoder.layers.N.self_attn.linear_q,
    transf_decoder._decoder..., aux_ctc.heads.8.net.1), so a reader of either never gets a
    silent None for a matrix.
    """
    if name == "proj_out.weight":
        return "tied"
    for part, rx in _PART_RES:
        if rx.fullmatch(name):
            return part
    return None


def _check_spec(spec: str) -> str:
    if spec in ("f32", "f16"):
        return spec
    m = SPEC_RE.fullmatch(spec)
    if not m:
        raise ValueError(f"bad spec {spec!r}: want f32 | f16 | r<L> | g<G>r<L>, optional trailing m")
    if m[1] is not None and int(m[1]) < 1:
        raise ValueError(f"bad group size in {spec!r}")
    if not 1 <= int(m[2]) <= 127:
        raise ValueError(f"code range L must be in 1..127 for int8 codes, got {spec!r}")
    return spec


def parse_scheme(s: str) -> dict:
    """Return {part: spec} for every part. Unnamed parts are "f32"; later items override."""
    spec = {p: "f32" for p in PARTS}
    if s == "f32":
        return spec
    if s == "f16":
        return {p: "f16" for p in PARTS}
    for item in s.split(","):
        part, _, sp = item.strip().partition("=")
        if not sp:
            raise ValueError(f"bad scheme item {item!r}: want part=spec")
        _check_spec(sp)
        targets = ALIASES.get(part, (part,))
        for p in targets:
            if p not in spec:
                raise ValueError(f"unknown part {p!r}")
            spec[p] = sp
    return spec


def _f16(x: np.ndarray) -> np.ndarray:
    return x.astype(np.float16).astype(np.float32)


def _grouped(w: np.ndarray, group: int | None):
    """View w (out, in) as (out * groups, G) float32 rows, zero-padding the last group."""
    out, cols = w.shape
    if group is None:
        return np.ascontiguousarray(w, dtype=np.float32), 1, cols
    pad = (-cols) % group
    x = np.asarray(w, dtype=np.float32)
    if pad:
        x = np.pad(x, ((0, 0), (0, pad)))
    return np.ascontiguousarray(x.reshape(out * ((cols + pad) // group), group)), (cols + pad) // group, cols


def quantize(w: np.ndarray, spec: str):
    """Quantize w (out, in) float32 to (codes int8 same shape, scales float16).

    spec: r<L> (scales shape (out,)) or g<G>r<L> (scales shape (out, in//G); a last partial
    group, if in is not a multiple of G, still gets its own scale). scale is
    fp16(max|row or group| / L), or the clip-searched value with a trailing m;
    code = clip(round(w / scale), -L, L), computed in float32 from the fp16 scale.
    """
    m = SPEC_RE.fullmatch(spec)
    if not m:
        raise ValueError(f"quantize needs an integer spec (r<L> or g<G>r<L>, optional m), got {spec!r}")
    _check_spec(spec)
    group = int(m[1]) if m[1] else None
    L = int(m[2])
    search = bool(m[3])
    w = np.asarray(w)
    if w.ndim != 2:
        raise ValueError(f"quantize wants a 2-D (out, in) array, got shape {w.shape}")
    out, cols = w.shape
    g, ngroups, _ = _grouped(w, group)
    amax = np.abs(g).max(axis=1, keepdims=True)

    def run(clip):
        s = np.maximum(_f16(amax * np.float32(clip) / np.float32(L)), np.float32(MIN_SCALE))
        c = np.clip(np.round(g / s), -L, L)
        return s, c

    if search:
        best_err = np.full(g.shape[0], np.inf, dtype=np.float32)
        scale = np.empty_like(amax)
        codes = np.empty_like(g)
        for clip in CLIPS:
            s, c = run(clip)
            err = ((c * s - g) ** 2).sum(axis=1)
            better = err < best_err
            best_err = np.where(better, err, best_err)
            scale[better] = s[better]
            codes[better] = c[better]
    else:
        scale, codes = run(1.0)
    codes = codes.reshape(out, ngroups * (group or cols))[:, :cols].astype(np.int8)
    scales = scale.reshape(out, ngroups).astype(np.float16)
    if group is None:
        scales = scales.reshape(out)
    return np.ascontiguousarray(codes), np.ascontiguousarray(scales)


def dequantize(codes: np.ndarray, scales: np.ndarray, group: int | None = None) -> np.ndarray:
    """codes * scale in float32, broadcasting per-row or per-group scales.

    group is needed only when in is not a multiple of G (it is otherwise in // scales.shape[1]).
    """
    out, cols = codes.shape
    s = scales.astype(np.float32)
    if s.ndim == 1:
        return codes.astype(np.float32) * s[:, None]
    group = group or cols // s.shape[1]
    full = np.repeat(s, group, axis=1)[:, :cols]
    return codes.astype(np.float32) * full


def _entropy_bits(codes: np.ndarray, L: int) -> float:
    counts = np.bincount((codes.astype(np.int64) + L).ravel(), minlength=2 * L + 1)
    p = counts[counts > 0] / counts.sum()
    return float(-(p * np.log2(p)).sum())


def _tensor_info(w: np.ndarray, spec: str):
    """(dequantized float32 weight shaped like w, info) for one tensor under spec."""
    n = w.size
    if spec == "f32":
        return w.astype(np.float32), {"raw": 4 * n, "entropy": 4 * n}
    if spec == "f16":
        return _f16(w), {"raw": 2 * n, "entropy": 2 * n}
    L = int(SPEC_RE.fullmatch(spec)[2])
    w2 = w.reshape(w.shape[0], -1).astype(np.float32)
    codes, scales = quantize(w2, spec)
    mg = SPEC_RE.fullmatch(spec)[1]
    deq = dequantize(codes, scales, int(mg) if mg else None)
    bits = math.ceil(math.log2(2 * L + 1))
    ent = _entropy_bits(codes, L)
    sb = 2 * scales.size
    return deq.reshape(w.shape), {
        "raw": math.ceil(bits * n / 8) + sb,
        "entropy": math.ceil(ent * n / 8) + sb,
        "bits": bits,
        "entropy_bits": round(ent, 3),
        "rel_err": float(np.linalg.norm(deq - w2) / max(np.linalg.norm(w2), 1e-30)),
    }


def apply_scheme(model, scheme: str) -> dict:
    """Rewrite model's weights in place with what a pack of `scheme` decodes to.

    Returns {"scheme", "raw", "entropy", "parts": {part: {params, raw, entropy,
    rel_err_mean}}} with byte counts. "other" is the fp16 remainder; BatchNorm running
    statistics count as fp16 too. The tied output projection is stored (and counted) once,
    with the table.
    """
    import torch

    spec = parse_scheme(scheme)
    bare_f32 = scheme == "f32"
    parts: dict = {}

    def add(part, params, raw, ent, rel=None):
        d = parts.setdefault(part, {"params": 0, "raw": 0, "entropy": 0, "rel_err": []})
        d["params"] += params
        d["raw"] += raw
        d["entropy"] += ent
        if rel is not None:
            d["rel_err"].append(rel)

    with torch.no_grad():
        seen = set()
        for name, p in model.named_parameters():
            if id(p) in seen:
                continue
            seen.add(id(p))
            part = part_of(name)
            n = p.numel()
            if part == "tied":  # reached only if the tie was broken; count it with the table
                part = "tab"
            if part is None:
                if bare_f32:
                    add("other", n, 4 * n, 4 * n)
                else:
                    p.copy_(p.to(torch.float16).to(p.dtype))
                    add("other", n, 2 * n, 2 * n)
                continue
            w = p.detach().cpu().float().numpy()
            deq, info = _tensor_info(w, spec[part])
            p.copy_(torch.from_numpy(np.ascontiguousarray(deq)).to(device=p.device, dtype=p.dtype))
            add(part, n, info["raw"], info["entropy"], info.get("rel_err"))
        for name, b in model.named_buffers():  # BatchNorm statistics ship as fp16
            if name.endswith(("running_mean", "running_var")):
                n = b.numel()
                if not bare_f32:
                    b.copy_(b.to(torch.float16).to(b.dtype))
                add("other", n, (4 if bare_f32 else 2) * n, (4 if bare_f32 else 2) * n)
    for d in parts.values():
        r = d.pop("rel_err")
        if r:
            d["rel_err_mean"] = round(float(np.mean(r)), 5)
    return {
        "scheme": scheme,
        "raw": sum(d["raw"] for d in parts.values()),
        "entropy": sum(d["entropy"] for d in parts.values()),
        "parts": parts,
    }


if __name__ == "__main__":
    import sys

    import torch
    from transformers import AutoModelForSpeechSeq2Seq

    mid = sys.argv[1]
    for sch in sys.argv[2:]:
        mdl = AutoModelForSpeechSeq2Seq.from_pretrained(mid, dtype=torch.float32)
        r = apply_scheme(mdl, sch)
        print(f"{sch}: raw {r['raw'] / 1e6:.1f} MB, entropy {r['entropy'] / 1e6:.1f} MB", flush=True)
        for k, d in r["parts"].items():
            print(f"   {k:10s} {d['params'] / 1e6:8.2f}M  raw {d['raw'] / 1e6:8.2f}  ent {d['entropy'] / 1e6:8.2f}  "
                  f"rel {d.get('rel_err_mean', '')}")
