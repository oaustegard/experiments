"""Clean fp32 CPU re-implementation of the Basil-1B backbone as used at decode time.

Our own code, written from reading Rhine-AI-Lab/basil (src/basil_infer/dit.py,
model.py, fast_engine.py). No Triton, no autocast, no CUDA. Parameter names
mirror the checkpoint (`backbone.*`), so `load_state_dict(strict=True)` is the
key check.

One forward = one pass over one 32-token block:

    tokens -> embedding (+ LoopholeNorm(latent))                  [1,32,2048]
    sigma  -> sinusoid(256) -> MLP -> SiLU -> c                   [1,128]
    schedule: layers 0,1 | (2,3,4,5,6) x 4 | 7..13  = 29 executed steps
    at the first loop entry the stream is REPLACED by loop_noise * dim**-0.5
    and at every loop entry the prelude output is written into it:
        h = alpha * h + delta * proj(prelude_out)         (DiagonalWrite)
    each step attends over [past_kv[step] ++ own k,v]; rotary on q and k
    latent_out = hidden before the final norm
    logits = output(modulate(LN(hidden)))

`loop_noise` is a standard-normal tensor supplied by the caller (the reference
draws `torch.randn_like(hidden) * dim**-0.5` inside the forward); the scaling
by dim**-0.5 happens in here.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import torch
import torch.nn as nn
import torch.nn.functional as F

N_STEPS = 29


class _LN(nn.Module):
    """Scale-only LayerNorm (eps 1e-5). An explicit zero bias is passed so the
    exported LayerNormalization node has all three inputs."""

    def __init__(self, dim):
        super().__init__()
        self.weight = nn.Parameter(torch.ones(dim))
        self.register_buffer("zero_bias", torch.zeros(dim), persistent=False)

    def forward(self, x):
        return F.layer_norm(x, [x.shape[-1]], self.weight, self.zero_bias, 1e-5)


def gelu_tanh(x):
    # written out: avoids depending on an ONNX Gelu(approximate=tanh) kernel
    return 0.5 * x * (1.0 + torch.tanh(0.7978845608028654 * (x + 0.044715 * x * x * x)))


class Block(nn.Module):
    def __init__(self, dim, n_heads, cond_dim, mlp_ratio):
        super().__init__()
        self.n_heads = n_heads
        self.norm1 = _LN(dim)
        self.attn_qkv = nn.Linear(dim, 3 * dim, bias=False)
        self.attn_out = nn.Linear(dim, dim, bias=False)
        self.norm2 = _LN(dim)
        self.mlp = nn.Sequential(
            nn.Linear(dim, mlp_ratio * dim), nn.Identity(), nn.Linear(mlp_ratio * dim, dim)
        )
        self.adaLN_modulation = nn.Linear(cond_dim, 6 * dim)

    def forward(self, x, cos, sin, c, past_k, past_v, ada=None):
        """x [B,S,D]; cos/sin [B,1,S,hd/2]; c [B,cond]; past_k/v [B,H,P,hd] or None.
        `ada` replaces this block's adaLN projection (a LoopRetrofit's trained copy).
        Returns x, full k, full v (past ++ own), each [B,H,P+S,hd]."""
        B, S, D = (int(d) for d in x.shape)  # static in the exported graph
        H = self.n_heads
        hd = D // H
        mod = (self.adaLN_modulation if ada is None else ada)(c)[:, None]  # [B,1,6D]
        shift_msa, scale_msa, gate_msa, shift_mlp, scale_mlp, gate_mlp = (
            mod[:, :, i * D:(i + 1) * D] for i in range(6))  # constant slices, no Shape ops
        h = self.norm1(x) * (1 + scale_msa) + shift_msa
        qkv = self.attn_qkv(h).view(B, S, 3, H, hd).permute(2, 0, 3, 1, 4)  # [3,B,H,S,hd]
        q, k, v = qkv[0], qkv[1], qkv[2]
        q = _rot(q, cos, sin)
        k = _rot(k, cos, sin)
        if past_k is not None:
            k = torch.cat([past_k, k], dim=2)
            v = torch.cat([past_v, v], dim=2)
        att = torch.matmul(q * (hd ** -0.5), k.transpose(-1, -2)).softmax(dim=-1)
        a = torch.matmul(att, v).transpose(1, 2).reshape(B, S, D)
        x = x + gate_msa * self.attn_out(a)
        h = self.norm2(x) * (1 + scale_mlp) + shift_mlp
        x = x + gate_mlp * self.mlp[2](gelu_tanh(self.mlp[0](h)))
        return x, k, v


def _rot(x, cos, sin):
    """Halved-convention rotary on the last axis. x [B,H,S,hd]."""
    half = int(x.shape[-1]) // 2
    x1, x2 = x[..., :half], x[..., half:]
    return torch.cat([x1 * cos - x2 * sin, x1 * sin + x2 * cos], dim=-1)


class _Emb(nn.Module):
    def __init__(self, vocab, dim):
        super().__init__()
        self.embedding = nn.Parameter(torch.zeros(vocab, dim))


class _SigmaMap(nn.Module):
    def __init__(self, cond_dim, freq=256):
        super().__init__()
        self.mlp = nn.Sequential(nn.Linear(freq, cond_dim), nn.SiLU(), nn.Linear(cond_dim, cond_dim))
        half = freq // 2
        self.register_buffer(
            "freqs",
            torch.exp(-math.log(10000) * torch.arange(half, dtype=torch.float32) / half),
            persistent=False,
        )

    def forward(self, sigma):  # [B] -> [B,cond]
        args = sigma[:, None] * self.freqs[None]
        return self.mlp(torch.cat([torch.cos(args), torch.sin(args)], dim=-1))


class _Rotary(nn.Module):
    def __init__(self, hd, base):
        super().__init__()
        self.register_buffer("inv_freq", 1.0 / (base ** (torch.arange(0, hd, 2).float() / hd)))


class _FinalNorm(nn.Module):
    def __init__(self, dim, cond_dim):
        super().__init__()
        self.norm_final = _LN(dim)
        self.adaLN_modulation = nn.Linear(cond_dim, 2 * dim)


class _LoopWrite(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.proj = nn.Linear(dim, dim, bias=False)
        self.log_rate = nn.Parameter(torch.zeros(dim))
        self.gate = nn.Parameter(torch.zeros(dim))


class _LoopholeNorm(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.weight = nn.Parameter(torch.zeros(dim))
        self.register_buffer("zero_bias", torch.zeros(dim), persistent=False)


class Backbone(nn.Module):
    def __init__(self, cfg: dict):
        super().__init__()
        dim, H, cd = cfg["dim"], cfg["n_heads"], cfg["cond_dim"]
        self.dim, self.n_heads = dim, H
        self.tok_embeddings = _Emb(cfg["vocab_size"], dim)
        self.sigma_map = _SigmaMap(cd)
        self.rotary_emb = _Rotary(dim // H, cfg["rotary_base"])
        self.layers = nn.ModuleDict(
            {str(i): Block(dim, H, cd, cfg["mlp_ratio"]) for i in range(cfg["n_layers"])}
        )
        self.norm = _FinalNorm(dim, cd)
        self.output = nn.Linear(dim, cfg["vocab_size"], bias=False)
        self.loophole_norm = _LoopholeNorm(dim)
        self.loop_write = _LoopWrite(dim)
        self.cfg_loops = cfg["loop_inference_loops"]
        self.n_layers = cfg["n_layers"]
        ll = cfg["loop_layers"]
        self.loop_lo, self.loop_hi = ll[0], ll[-1] + 1
        self.loop_start = self.loop_lo
        self.schedule = self.make_schedule(self.cfg_loops)
        assert len(self.schedule) == N_STEPS
        assert cfg["loop_state_init"] == "noise" and cfg["loop_input_injection"] == "prelude"
        assert not cfg["loop_iter_conditioning"] and cfg["adaLN"] and cfg["loophole"]
        # DiagonalWrite constants, filled by finalize() once weights are loaded
        self.register_buffer("lw_alpha", torch.zeros(dim), persistent=False)
        self.register_buffer("lw_delta", torch.zeros(dim), persistent=False)

    def make_schedule(self, n_loops):
        """(layer index, loop iteration or None) in execution order for n_loops core loops."""
        lo, hi = self.loop_lo, self.loop_hi
        return ([(i, None) for i in range(lo)]
                + [(i, it) for it in range(n_loops) for i in range(lo, hi)]
                + [(i, None) for i in range(hi, self.n_layers)])

    @torch.no_grad()
    def finalize(self):
        """Fold softplus/exp of the DiagonalWrite parameters into constants."""
        lw = self.loop_write
        delta = F.softplus(lw.gate.double())
        self.lw_delta.copy_(delta.float())
        self.lw_alpha.copy_(torch.exp(-delta * torch.exp(lw.log_rate.double())).float())

    def hidden(self, input_ids, positions, sigma, latent, loop_noise, past=None, n_loops=None, parts=None):
        """Returns (final-normed out, latent_out, [(k_full, v_full)] per executed step).
        n_loops: core loop count for this call (default: config loop_inference_loops);
        `past` must then hold one (k, v) per step of that schedule.
        parts: a LoopRetrofit, whose core adaLN projections, DiagonalWrite and per-visit
        loop conditioning replace the checkpoint's; None runs the checkpoint as is."""
        schedule = self.schedule if n_loops is None else self.make_schedule(n_loops)
        h = self.tok_embeddings.embedding[input_ids]
        if latent is not None:
            ln = self.loophole_norm
            h = h + F.layer_norm(latent, [self.dim], ln.weight, ln.zero_bias, 1e-5)
        c_pre = self.sigma_map(sigma)
        c = F.silu(c_pre)  # [B,cond]
        lw_alpha, lw_delta, lw_proj = self.lw_alpha, self.lw_delta, self.loop_write.proj
        if parts is not None:
            n_it = 1 + max(it for _, it in schedule if it is not None)
            loop_c = parts.loop_conditioning(c_pre, n_it)
            lw_alpha, lw_delta = parts.write_coeffs()
            lw_proj = parts.loop_write.proj
        freqs = positions.to(torch.float32)[..., None] * self.rotary_emb.inv_freq  # [B,S,hd/2]
        cos, sin = freqs.cos()[:, None], freqs.sin()[:, None]  # [B,1,S,hd/2]
        write_src = None
        kvs = []
        for step, (index, it) in enumerate(schedule):
            if it is not None and index == self.loop_start:
                if write_src is None:
                    write_src = h
                if it == 0:
                    h = loop_noise * (self.dim ** -0.5)
                h = lw_alpha * h + lw_delta * lw_proj(write_src)
            pk, pv = (None, None) if past is None else past[step]
            if parts is None or it is None:
                h, k, v = self.layers[str(index)](h, cos, sin, c, pk, pv)
            else:
                h, k, v = self.layers[str(index)](h, cos, sin, loop_c[it], pk, pv, parts.ada[str(index)])
            kvs.append((k, v))
        fm = self.norm.adaLN_modulation(c)[:, None]
        shift, scale = fm[:, :, :self.dim], fm[:, :, self.dim:]
        out = self.norm.norm_final(h) * (1 + scale) + shift
        return out, h, kvs

    def logits(self, input_ids, positions, sigma, latent, loop_noise, past=None, n_loops=None, parts=None):
        out, lat, kvs = self.hidden(input_ids, positions, sigma, latent, loop_noise, past, n_loops, parts)
        return self.output(out), lat, kvs


class LoopRetrofit(nn.Module):
    """The trainable set of the loop-clock retrofit, applied over a frozen Backbone.

    - `ada`: copies of the core layers' adaLN projections (layers 2..6), 5 x 1,585,152.
    - `loop_write`: a copy of the DiagonalWrite (proj, log_rate, gate), 4,198,400; its
      softplus/exp are taken live here, not folded into buffers as Backbone.finalize does.
    - `loop_map`: upstream's `loop_iter_conditioning`, a sinusoid of the loop index through
      an MLP (TimestepEmbedder(cond_dim): 49,408), added to the sigma embedding before the
      SiLU at every core visit. Last layer zero-initialised, so a fresh LoopRetrofit
      computes what the checkpoint computes.
    """

    def __init__(self, bb: Backbone, seed: int = 0):
        super().__init__()
        cd = bb.sigma_map.mlp[0].out_features
        self.ada = nn.ModuleDict()
        for i in range(bb.loop_lo, bb.loop_hi):
            src = bb.layers[str(i)].adaLN_modulation
            lin = nn.Linear(src.in_features, src.out_features)
            with torch.no_grad():
                lin.weight.copy_(src.weight)
                lin.bias.copy_(src.bias)
            self.ada[str(i)] = lin
        self.loop_write = _LoopWrite(bb.dim)
        with torch.no_grad():
            for n in ("log_rate", "gate"):
                getattr(self.loop_write, n).copy_(getattr(bb.loop_write, n))
            self.loop_write.proj.weight.copy_(bb.loop_write.proj.weight)
        self.loop_map = _SigmaMap(cd)
        g = torch.Generator().manual_seed(seed)
        with torch.no_grad():  # upstream init_weights: xavier-uniform weights, zero biases; last layer zero
            for m in self.loop_map.mlp:
                if isinstance(m, nn.Linear):
                    bound = math.sqrt(6.0 / (m.in_features + m.out_features))
                    m.weight.copy_(torch.rand(m.weight.shape, generator=g) * 2 * bound - bound)
                    m.bias.zero_()
            self.loop_map.mlp[-1].weight.zero_()

    def loop_conditioning(self, c_pre, n_loops):
        """[n_loops] list of SiLU(sigma embedding + loop-index embedding), each [B,cond]."""
        idx = torch.arange(n_loops, device=c_pre.device, dtype=c_pre.dtype)
        offs = self.loop_map(idx).to(c_pre.dtype)  # [n_loops, cond]
        return [F.silu(c_pre + offs[i]) for i in range(n_loops)]

    def write_coeffs(self):
        """DiagonalWrite's alpha, delta, in double as Backbone.finalize computes them."""
        lw = self.loop_write
        delta = F.softplus(lw.gate.double())
        alpha = torch.exp(-delta * torch.exp(lw.log_rate.double()))
        return alpha.to(lw.gate.dtype), delta.to(lw.gate.dtype)


def _load_safetensors(path):
    """safetensors.torch.load_file, or a minimal reader when the package is absent."""
    try:
        from safetensors.torch import load_file
        return load_file(str(path))
    except ImportError:
        pass
    dt = {"BF16": torch.bfloat16, "F16": torch.float16, "F32": torch.float32}
    with open(path, "rb") as f:
        n = int.from_bytes(f.read(8), "little")
        hdr = json.loads(f.read(n))
        base = 8 + n
        out = {}
        for k, m in hdr.items():
            if k == "__metadata__":
                continue
            a, b = m["data_offsets"]
            f.seek(base + a)
            buf = bytearray(f.read(b - a))
            out[k] = torch.frombuffer(buf, dtype=dt[m["dtype"]]).reshape(m["shape"]).clone()
    return out


class BasilRef(nn.Module):
    """`backbone.*` keys, as in the checkpoint."""

    def __init__(self, cfg: dict):
        super().__init__()
        self.cfg = cfg
        self.backbone = Backbone(cfg)

    @classmethod
    def load(cls, ckpt_dir: str | Path) -> "BasilRef":
        ckpt_dir = Path(ckpt_dir)
        cfg = json.loads((ckpt_dir / "config.json").read_text())
        model = cls(cfg)
        sd = {k: v.float() for k, v in _load_safetensors(ckpt_dir / "model.safetensors").items()}
        missing, unexpected = model.load_state_dict(sd, strict=True)
        assert not missing and not unexpected
        model.backbone.finalize()
        return model.eval()


def top1_reduce(logits):
    """What fast_engine's top1/entropy kernel returns: argmax token (lowest
    index on ties), its softmax probability, and the entropy in nats."""
    m = logits.max(dim=-1, keepdim=True).values
    token = logits.argmax(dim=-1)
    z = logits - m
    e = torch.exp(z)
    l = e.sum(dim=-1)
    prob = 1.0 / l
    ent = torch.log(l) - (e * z).sum(dim=-1) / l
    return token, prob, torch.relu(ent)


class StepGraph(nn.Module):
    """The exported graph. Flat signature:

    (input_ids, positions, sigma, latent, loop_noise, past_k0, past_v0, ..., past_k28, past_v28)
      -> (token, prob, entropy, latent_out, present_k0, present_v0, ...)
    """

    def __init__(self, model: BasilRef, n_loops=None):
        super().__init__()
        self.backbone = model.backbone
        self.n_loops = n_loops
        # executed steps: head + loop body * n_loops + tail (29 at the trained 4 loops)
        self.n_steps = N_STEPS if n_loops is None else len(self.backbone.make_schedule(n_loops))

    def forward(self, input_ids, positions, sigma, latent, loop_noise, *past_flat):
        assert len(past_flat) == 2 * self.n_steps
        past = [(past_flat[2 * i], past_flat[2 * i + 1]) for i in range(self.n_steps)]
        logits, lat, kvs = self.backbone.logits(input_ids, positions, sigma, latent, loop_noise, past, self.n_loops)
        token, prob, ent = top1_reduce(logits)
        flat = [t for kv in kvs for t in kv]
        return (token.to(torch.int32), prob, ent, lat, *flat)
