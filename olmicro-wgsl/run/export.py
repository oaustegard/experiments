"""Export Olmicro (allenai/olmicro-275m-base) as one streamable file plus web/manifest.json for web/olmicro.js.

  python3 olmicro-wgsl/run/export.py                       # RTN from the release weights -> out/olmicro-rtn.bin
  python3 olmicro-wgsl/run/export.py --packed out/olmicro-<variant>.safetensors   # the sweep's packed file
                                                           # (run/quant.py export) -> out/olmicro-<variant>.bin
  --out PATH.bin --manifest PATH.json   write somewhere else (the SFT pack: web/manifest-sft.json)

The file is the engine's GPU buffers back to back, each 256-byte aligned, so the page streams it and writes
every chunk straight into the buffer that owns those bytes (manifest `buffers`: name, file offset, size).

Formats (the same byte layouts run/quant.py exports, so the sweep's codes drop in unchanged):
  gq4      codes uint8 [N, K/2] (code k in byte k/2, low nibble = even k; as little-endian u32 words, code k
           sits at bits 4 (k % 8) of word k / 8), then fp16 scales [N, K/32]. Weight in the rotated basis:
           W' [n, k] = LEVELS[code] * scale; the matrix acts on activations rotated per R-wide block of K,
           x' = FWHT(signs_R * x) / sqrt(R) (Sylvester order, signs_R = np.random.default_rng(0).choice([-1, 1], R)),
           so W = W' Rot per block with Rot = H diag(signs_R) / sqrt(R). R is per matrix (`block`).
  rtn4g32  codes as gq4 (plain 0..15), fp16 scales [N, K/32], zero points uint8 [N, ceil(K/64)] (two per byte,
           low nibble first); w = (code - zero) * scale.
  int8row  int8 codes [N, K], fp16 scales [N]; w = code * scale.
Every section starts on a 4-byte boundary; offsets in the manifest are in u32 words from the buffer start.

Buffers:
  embed      embed_tokens (rtn4g32 by default; gathered one row per token)
  L{i}.small f32: input, post-attention, ffn, post-ffn norms (640 each), then
               DeltaNet: conv taps q | k | v [4096 x 4] (c * 4 + j, j = 3 the current token), A_log [8],
               dt_bias [8], o_norm [256], a_proj [8 x 640] | b_proj [8 x 640]
               attention: q_norm [128], k_norm [128]
  L{i}.qkvg  DeltaNet q | k | v | g_proj (6144 rows); attention q | k | v | attn_gate (4096 rows), gq4
  L{i}.out   o_proj, gq4
  L{i}.gu    mlp gate | up (10240 rows), gq4
  L{i}.down  mlp down, gq4
  final      model.norm (640) then embed_norm (640), f32
  head       lm_head (gq4 by default)

Default (no --packed): plain round-to-nearest onto the 4-bit Lloyd-Max levels in the rotated basis, block 128,
scale = max |w'| / max |level| per 32 (fp16), for the layer matrices and lm_head; embed_tokens rtn4g32.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "out"
sys.path.insert(0, str(Path(__file__).resolve().parent))
from olmicro import DL, config, load_weights  # noqa: E402

ALIGN = 256
BLOCK = 128


# ---- the quantizer pieces, the same math as run/quant.py (copied: that file is another agent's and in flux) ----
def hadamard(n):
    H = torch.ones(1, 1, dtype=torch.float64)
    while H.shape[0] < n:
        H = torch.cat([torch.cat([H, H], 1), torch.cat([H, -H], 1)], 0)
    return H


def signs(R, seed=0):
    return torch.from_numpy(np.random.default_rng(seed).choice([-1.0, 1.0], R))


def rotation(R):
    return hadamard(R) * signs(R) / R ** 0.5


def lloyd_max(bits=4, iters=300):
    from math import erf, exp, pi, sqrt
    pdf = lambda x: exp(-x * x / 2) / sqrt(2 * pi)  # noqa: E731
    cdf = lambda x: 0.5 * (1 + erf(x / sqrt(2)))  # noqa: E731
    lv = np.linspace(-2, 2, 2 ** bits)
    for _ in range(iters):
        e = np.concatenate([[-np.inf], (lv[1:] + lv[:-1]) / 2, [np.inf]])
        lv = np.array([(pdf(a) - pdf(b)) / max(cdf(b) - cdf(a), 1e-12) for a, b in zip(e[:-1], e[1:])])
    return torch.tensor(lv, dtype=torch.float64)


def pack_nibbles(c):
    c = c.to(torch.uint8)
    return (c[:, 0::2] | (c[:, 1::2] << 4)).contiguous()


def rtn_gq4(w, lv, R=BLOCK):
    """Round-to-nearest onto the Lloyd-Max grid in the rotated basis. Returns packed codes, fp16 scales."""
    N, K = w.shape
    Wr = (w.double().reshape(N, K // R, R) @ rotation(R).T).reshape(N, K // 32, 32)
    s = (Wr.abs().amax(-1) / lv.abs().max()).half()
    s = torch.where(s == 0, torch.ones_like(s), s)
    x = Wr / s.double()[..., None]
    codes = torch.bucketize(x.contiguous(), (lv[1:] + lv[:-1]) / 2).reshape(N, K)
    return pack_nibbles(codes), s


def rtn4g32(w):
    """MatMulNBits-grid 4-bit, block 32, fp16 scale and 4-bit zero point (run/quant.py q_rtn4), packed."""
    N, K = w.shape
    W = w.float().reshape(N, K // 32, 32)
    lo, hi = W.min(-1, keepdim=True).values, W.max(-1, keepdim=True).values
    s = ((hi - lo) / 15).half()
    s = torch.where(s == 0, torch.ones_like(s), s)
    sf = s.float()
    z = torch.round(-lo / sf).clamp(0, 15)
    q = torch.clamp(torch.round(W / sf) + z, 0, 15).reshape(N, K).to(torch.uint8)
    z = z[..., 0].to(torch.uint8)
    if z.shape[1] % 2:
        z = torch.cat([z, torch.zeros(z.shape[0], 1, dtype=torch.uint8)], 1)
    return pack_nibbles(q), s[..., 0].contiguous(), pack_nibbles(z)


def int8row(w):
    """Symmetric int8, one fp16 scale per row (run/quant.py q_int8)."""
    w = w.float()
    s = (w.abs().amax(1) / 127).half()
    s = torch.where(s == 0, torch.ones_like(s), s)
    return torch.round(w / s.float()[:, None]).clamp(-127, 127).to(torch.int8), s


def nb(t):
    return t.contiguous().numpy().tobytes()


def pad4(b):
    return b + b"\0" * ((-len(b)) % 4)


class Source:
    """Packed components per tensor name: either quantized here from the release, or read from the sweep's file."""

    def __init__(self, packed=None, r256=False):
        self.r256 = r256
        self.W = load_weights()
        self.lv = lloyd_max(4)
        self.P, self.fmt, self.notes = None, {}, []
        if packed:
            from safetensors import safe_open
            from safetensors.torch import load_file
            self.P = load_file(str(packed))
            with safe_open(str(packed), "pt") as f:
                meta = f.metadata()
            self.fmt = json.loads(meta["formats"])
            self.variant = meta.get("variant", Path(packed).stem)
            lv = self.P["quant.lloyd4"].double()
            assert torch.allclose(lv, self.lv.float().double(), atol=1e-6), "Lloyd-Max levels differ from the sweep's"
            self.lv = lv
        else:
            self.variant = "rtn"

    def small(self, name):
        if self.P is not None and name in self.P:
            return self.P[name].float()
        return self.W[name]

    def gq4(self, name):
        if self.P is not None and self.fmt.get(name, {}).get("fmt") == "gq4":
            R = self.fmt[name]["block"]
            assert torch.equal(self.P[name + ".signs"].double(), signs(R)), f"{name}: signs are not rng(0)'s"
            return self.P[name + ".codes"], self.P[name + ".scales"], R
        if self.P is not None:
            self.notes.append(f"{name}: not gq4 in the packed file ({self.fmt.get(name)}), RTN gq4 here")
        R = 256 if self.r256 and self.W[name].shape[1] % 256 == 0 else BLOCK
        c, s = rtn_gq4(self.W[name], self.lv, R)
        return c, s, R

    def table(self, name, default):
        """embed / head: (fmt, sections, extra) in whatever supported format the source holds."""
        f = self.fmt.get(name, {}).get("fmt") if self.P is not None else None
        if f == "gq4":
            c, s, R = self.gq4(name)
            return "gq4", [nb(c), nb(s)], {"block": R}
        if f == "rtn4g32":
            return "rtn4g32", [nb(self.P[name + ".codes"]), nb(self.P[name + ".scales"]), nb(self.P[name + ".zeros"])], {}
        if f == "int8row":
            return "int8row", [nb(self.P[name + ".codes"].view(torch.uint8)), nb(self.P[name + ".scales"])], {}
        if self.P is not None:
            self.notes.append(f"{name}: format {f} not packed in the sweep's file, {default} here")
        if default == "gq4":
            c, s, R = self.gq4(name)
            return "gq4", [nb(c), nb(s)], {"block": R}
        if default == "int8row":
            c, s = int8row(self.W[name])
            return "int8row", [nb(c.view(torch.uint8)), nb(s)], {}
        c, s, z = rtn4g32(self.W[name])
        return "rtn4g32", [nb(c), nb(s), nb(z)], {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--packed", help="run/quant.py export file (out/olmicro-<variant>.safetensors)")
    ap.add_argument("--out", help="output .bin (default out/olmicro-<variant>.bin)")
    ap.add_argument("--manifest", default=str(ROOT / "web" / "manifest.json"), help="manifest to write (default web/manifest.json)")
    ap.add_argument("--source", help="manifest `source` text (default names the base model)")
    ap.add_argument("--r256", action="store_true", help="when quantizing here, 256-wide rotation blocks where K %% 256 == 0 "
                    "(run/quant.py's r256m layout); 128 otherwise")
    ap.add_argument("--head", default="gq4", choices=["gq4", "rtn4g32", "int8row"],
                    help="lm_head format when quantizing here (not taken from --packed)")
    ap.add_argument("--embed", default="rtn4g32", choices=["rtn4g32", "int8row"],
                    help="embed_tokens format when quantizing here (not taken from --packed)")
    args = ap.parse_args()
    cfg = config()
    src = Source(args.packed, args.r256)
    D, F, V = cfg["hidden_size"], cfg["intermediate_size"], cfg["vocab_size"]
    assert cfg["linear_num_key_heads"] == cfg["linear_num_value_heads"] == cfg["num_attention_heads"] == cfg["num_key_value_heads"] == 8
    assert cfg["linear_key_head_dim"] == cfg["head_dim"] == 128 and cfg["linear_value_head_dim"] == 256
    assert cfg["linear_conv_kernel_dim"] == 4
    blobs, man, off = [], {"buffers": [], "layers": []}, 0
    blocks = set()

    def add(name, data):
        nonlocal off
        pad = (-len(data)) % ALIGN
        blobs.append(data + b"\0" * pad)
        man["buffers"].append({"name": name, "offset": off, "size": len(data)})
        off += len(data) + pad

    def sections(name, parts):
        """Concatenate 4-byte-padded sections into one buffer; return their word offsets."""
        offs, data = [], b""
        for p in parts:
            offs.append(len(data) // 4)
            data += pad4(p)
        add(name, data)
        return offs

    def gq_mat(bufname, names):
        cs = [src.gq4(n) for n in names]
        R = {c[2] for c in cs}
        assert len(R) == 1, f"{bufname}: fused matrices with different blocks {R}"
        R = R.pop()
        codes = torch.cat([c[0] for c in cs]); scales = torch.cat([c[1] for c in cs])
        N, K = codes.shape[0], codes.shape[1] * 2
        assert N % 32 == 0 and K % R == 0 and K % 32 == 0
        o = sections(bufname, [nb(codes), nb(scales)])
        blocks.add(R)
        return {"buf": bufname, "N": N, "K": K, "block": R, "codes": o[0], "scales": o[1]}

    f32 = lambda t: t.float().contiguous().numpy().astype("<f4").tobytes()  # noqa: E731

    fmt, parts, extra = src.table("model.embed_tokens.weight", args.embed)
    assert fmt in ("rtn4g32", "int8row"), f"embed format {fmt} has no gather kernel"
    o = sections("embed", parts)
    man["embed"] = {"buf": "embed", "fmt": fmt, "N": V, "K": D, **dict(zip(("codes", "scales", "zeros"), o))}

    for i, kind in enumerate(cfg["layer_types"]):
        p = f"model.layers.{i}."
        norms = [src.small(p + n + ".weight") for n in ("input_layernorm", "post_attention_layernorm", "ffn_layernorm", "post_feedforward_layernorm")]
        L = {"kind": "delta" if kind == "linear_attention" else "attn"}
        if kind == "linear_attention":
            a = p + "linear_attn."
            taps = torch.cat([src.small(a + f"{x}_conv1d.weight").reshape(-1, 4) for x in "qkv"]).reshape(-1)
            smalls = norms + [taps, src.small(a + "A_log"), src.small(a + "dt_bias"), src.small(a + "o_norm.weight"),
                              src.small(a + "a_proj.weight").reshape(-1), src.small(a + "b_proj.weight").reshape(-1)]
            names = ["norms", "conv", "A_log", "dt_bias", "o_norm", "ab"]
            mats = [a + f"{x}_proj.weight" for x in "qkvg"]
            outn = a + "o_proj.weight"
        else:
            a = p + "self_attn."
            smalls = norms + [src.small(a + "q_norm.weight"), src.small(a + "k_norm.weight")]
            names = ["norms", "q_norm", "k_norm"]
            mats = [a + f"{x}.weight" for x in ("q_proj", "k_proj", "v_proj", "attn_gate")]
            outn = a + "o_proj.weight"
        so, w = {}, 0
        so["norms"] = 0; w = 4 * D
        for nm, t in zip(names[1:], smalls[4:]):
            so[nm] = w; w += t.numel()
        add(f"L{i}.small", b"".join(f32(t) for t in smalls))
        L["small"] = {"buf": f"L{i}.small", **so}
        L["qkvg"] = gq_mat(f"L{i}.qkvg", mats)
        L["out"] = gq_mat(f"L{i}.out", [outn])
        L["gu"] = gq_mat(f"L{i}.gu", [p + "mlp.gate_proj.weight", p + "mlp.up_proj.weight"])
        L["down"] = gq_mat(f"L{i}.down", [p + "mlp.down_proj.weight"])
        man["layers"].append(L)
    add("final", f32(src.small("model.norm.weight")) + f32(src.small("model.embed_norm.weight")))

    fmt, parts, extra = src.table("lm_head.weight", args.head)
    o = sections("head", parts)
    man["head"] = {"buf": "head", "fmt": fmt, "N": V, "K": D, **extra, **dict(zip(("codes", "scales", "zeros"), o))}
    if fmt == "gq4":
        blocks.add(extra["block"])

    if not args.packed and (args.head, args.embed, args.r256) != ("gq4", "rtn4g32", False):
        src.variant += f"-head_{args.head}-embed_{args.embed}" + ("-r256" if args.r256 else "")
    name = args.out or str(OUT / f"olmicro-{src.variant}.bin")
    man.update({
        "source": args.source or "allenai/olmicro-275m-base, " + (f"run/quant.py variant {src.variant}" if args.packed else
                                                    f"RTN onto 4-bit Lloyd-Max levels in the rotated basis (block 128), lm_head {args.head}, embed {args.embed}"),
        "variant": src.variant, "file": Path(name).name, "file_bytes": off,
        "hidden": D, "ffn": F, "vocab": V, "layers_n": len(cfg["layer_types"]),
        "heads": 8, "head_dim": 128, "v_dim": 256, "eps": cfg["rms_norm_eps"], "embed_eps": cfg["embedding_norm_eps"],
        "o_norm_eps": 1e-5, "l2_eps": 1e-6, "embed_scale": cfg["embed_scale"],
        "eos": cfg["eos_token_id"], "bos": None,
        "levels": src.lv.float().tolist(),
        "signs": {str(R): signs(R).float().tolist() for R in sorted(blocks)},
    })
    OUT.mkdir(exist_ok=True)
    with open(name, "wb") as fh:
        for b in blobs:
            fh.write(b)
    Path(args.manifest).write_text(json.dumps(man, separators=(",", ":")))
    big = max(man["buffers"], key=lambda b: b["size"])
    for n in src.notes:
        print("note:", n)
    print(f"wrote {name}: {off / 1e6:.1f} MB ({off} B), {len(man['buffers'])} buffers, largest {big['name']} "
          f"{big['size'] / 2 ** 20:.1f} MiB; rotation blocks {sorted(blocks)}; {args.manifest}")


if __name__ == "__main__":
    main()
