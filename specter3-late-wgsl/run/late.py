"""SPECTER3-late query encoder in plain PyTorch, written from transformers' modeling_qwen3_5.py (text model only)
and the checkpoint's sentence-transformers modules. It is the reference the WGSL engine is checked against, so it
does what the GPU will do: one sequence, no padding, the gated delta rule token by token.

Pipeline for a query string s:
  ids  = tokenizer("[Q] " + s)                    "[Q] " is one added token (248077); no BOS or EOS
  x    = embed_tokens[ids]                        no embedding scale
  12 layers, pre-norm:  x += op(rms1p(x, input_layernorm)); x += mlp(rms1p(x, post_attention_layernorm))
     op = Gated DeltaNet on even layers ("linear_attention"), gated attention on odd ones ("full_attention")
  h    = rms1p(x, norm)
  t    = h @ Dense.weight.T                       1024 -> 128, no bias (1_Dense)
  mask: drop the instruction span "Instruct ... Query:" (3_InstructionMask); punctuation is dropped from
        documents only (2_MultiVectorMask), so queries keep it
  out  = t / max(|t|, 1e-12) per token            (4_Normalize)

rms1p is Qwen3.5's zero-centred RMSNorm: x * rsqrt(mean(x^2) + eps) * (1 + w), eps 1e-6.

Weights: a flat fp32 dict keyed like the checkpoint (`language_model.layers.0.linear_attn.in_proj_qkv.weight`,
..., `dense.weight`), so dequantized weights drop in.
"""
from __future__ import annotations

import json
import math
import os
from pathlib import Path

import torch
import torch.nn.functional as F

MDIR = Path(os.environ.get("SPECTER3_LATE_DIR",
                           "/home/user/experiments/shimmer/domain-msd/dense/data/specter3-late"))
Q_TOKEN = 248077
INSTR_START = [623, 1193]      # "In", "struct"
INSTR_END = [2766, 25]         # "Query", ":"


def config(d=MDIR):
    return json.loads((Path(d) / "config.json").read_text())["text_config"]


def load_weights(d=MDIR):
    from safetensors.torch import load_file
    W = {k: v.float() for k, v in load_file(str(Path(d) / "model.safetensors")).items()
         if k.startswith("language_model.")}
    W["dense.weight"] = load_file(str(Path(d) / "1_Dense" / "model.safetensors"))["linear.weight"].float()
    return W


def rms1p(x, w, eps=1e-6):
    return x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + eps) * (1.0 + w)


def l2norm(x, eps=1e-6):
    return x * torch.rsqrt((x * x).sum(-1, keepdim=True) + eps)


def instruction_span(ids):
    """[start, end] inclusive token positions of "Instruct ... Query:" (the checkpoint's InstructionMask rule:
    start within the first 8 tokens, the first "Query:" after it, span under 128), or None."""
    n = len(ids)
    s = next((i for i in range(min(9, n - 1)) if ids[i:i + 2] == INSTR_START), None)
    if s is None:
        return None
    e = next((i + 1 for i in range(s + 1, n - 1) if ids[i:i + 2] == INSTR_END), None)
    if e is None or e - s >= 128:
        return None
    return s, e


class Late:
    def __init__(self, W, cfg=None, causal_attention=False, hook=None):
        self.W, self.cfg = W, cfg or config()
        self.hook = hook                       # hook(name, x) sees the input of every matrix product
        c = self.cfg
        self.causal = causal_attention
        hd = c["head_dim"]
        rot = int(hd * c["rope_parameters"]["partial_rotary_factor"])
        self.rot = rot
        self.inv_freq = 1.0 / (c["rope_parameters"]["rope_theta"] ** (torch.arange(0, rot, 2, dtype=torch.float64) / rot))

    def lin(self, x, name):
        if self.hook is not None:
            self.hook(name, x)
        return x @ self.W[name].T

    # ---- sub-blocks ---------------------------------------------------------------------------------------
    def delta_net(self, i, x):
        c, W, p = self.cfg, self.W, f"language_model.layers.{i}.linear_attn."
        T = x.shape[0]
        nk, nv = c["linear_num_key_heads"], c["linear_num_value_heads"]
        dk, dv = c["linear_key_head_dim"], c["linear_value_head_dim"]
        qkv = self.lin(x, p + "in_proj_qkv.weight")                           # [T, 2*nk*dk + nv*dv]
        w = W[p + "conv1d.weight"]                                       # [C, 1, 4]; w[:, 0, 3] hits the current token
        xin = torch.cat([torch.zeros(3, qkv.shape[1]), qkv], 0)
        qkv = F.silu(sum(w[:, 0, j] * xin[j:j + T] for j in range(4)))
        q, k, v = qkv.split([nk * dk, nk * dk, nv * dv], -1)
        q, k, v = q.view(T, nk, dk), k.view(T, nk, dk), v.view(T, nv, dv)
        if nv > nk:
            q, k = q.repeat_interleave(nv // nk, 1), k.repeat_interleave(nv // nk, 1)
        beta = torch.sigmoid(self.lin(x, p + "in_proj_b.weight"))                                    # [T, nv]
        g = -W[p + "A_log"].exp() * F.softplus(self.lin(x, p + "in_proj_a.weight") + W[p + "dt_bias"])
        q = l2norm(q) / math.sqrt(dk)
        k = l2norm(k)
        S = torch.zeros(nv, dk, dv)
        out = torch.empty(T, nv, dv)
        for t in range(T):
            S = S * g[t].exp()[:, None, None]
            kv = (S * k[t][:, :, None]).sum(1)
            S = S + k[t][:, :, None] * ((v[t] - kv) * beta[t][:, None])[:, None, :]
            out[t] = (S * q[t][:, :, None]).sum(1)
        z = (self.lin(x, p + "in_proj_z.weight")).reshape(T * nv, dv)
        o = out.reshape(T * nv, dv)
        o = o * torch.rsqrt(o.pow(2).mean(-1, keepdim=True) + c["rms_norm_eps"]) * W[p + "norm.weight"] * F.silu(z)
        return self.lin(o.reshape(T, nv * dv), p + "out_proj.weight")

    def rope(self, x, pos):
        """x [T, heads, hd]; rotate_half RoPE on the first `rot` dims (text positions: all mrope sections equal)."""
        f = pos[:, None].double() * self.inv_freq[None, :]                # [T, rot/2]
        cos = torch.cat([f.cos(), f.cos()], -1).float()[:, None, :]
        sin = torch.cat([f.sin(), f.sin()], -1).float()[:, None, :]
        r, rest = x[..., :self.rot], x[..., self.rot:]
        h = self.rot // 2
        rh = torch.cat([-r[..., h:], r[..., :h]], -1)
        return torch.cat([r * cos + rh * sin, rest], -1)

    def attention(self, i, x):
        c, W, p = self.cfg, self.W, f"language_model.layers.{i}.self_attn."
        T = x.shape[0]
        nh, nkv, hd = c["num_attention_heads"], c["num_key_value_heads"], c["head_dim"]
        qg = (self.lin(x, p + "q_proj.weight")).view(T, nh, 2 * hd)
        q, gate = qg[..., :hd], qg[..., hd:].reshape(T, nh * hd)
        k = (self.lin(x, p + "k_proj.weight")).view(T, nkv, hd)
        v = (self.lin(x, p + "v_proj.weight")).view(T, nkv, hd)
        q, k = rms1p(q, W[p + "q_norm.weight"]), rms1p(k, W[p + "k_norm.weight"])
        pos = torch.arange(T)
        q, k = self.rope(q, pos), self.rope(k, pos)
        K, V = k.repeat_interleave(nh // nkv, 1), v.repeat_interleave(nh // nkv, 1)
        sc = torch.einsum("thd,shd->hts", q, K) / math.sqrt(hd)
        if self.causal:
            sc = sc.masked_fill(torch.ones(T, T, dtype=torch.bool).triu(1)[None], float("-inf"))
        o = torch.einsum("hts,shd->thd", torch.softmax(sc, -1), V).reshape(T, nh * hd)
        return self.lin(o * torch.sigmoid(gate), p + "o_proj.weight")

    def mlp(self, i, x):
        W, p = self.W, f"language_model.layers.{i}.mlp."
        return self.lin(F.silu(self.lin(x, p + "gate_proj.weight")) * self.lin(x, p + "up_proj.weight"), p + "down_proj.weight")

    # ---- model --------------------------------------------------------------------------------------------
    @torch.no_grad()
    def hidden(self, ids, trace=None):
        c, W = self.cfg, self.W
        x = W["language_model.embed_tokens.weight"][torch.as_tensor(list(ids))]
        for i, kind in enumerate(c["layer_types"]):
            p = f"language_model.layers.{i}."
            op = self.delta_net if kind == "linear_attention" else self.attention
            x = x + op(i, rms1p(x, W[p + "input_layernorm.weight"]))
            x = x + self.mlp(i, rms1p(x, W[p + "post_attention_layernorm.weight"]))
            if trace is not None:
                trace.append(x.clone())
        return rms1p(x, W["language_model.norm.weight"])

    @torch.no_grad()
    def encode_ids(self, ids, mask_instruction=True):
        """Token vectors [T', 128] for the ids (which must start with the [Q] token for a query)."""
        t = self.hidden(ids) @ self.W["dense.weight"].T
        keep = torch.ones(len(ids), dtype=torch.bool)
        span = instruction_span(list(ids)) if mask_instruction else None
        if span:
            keep[span[0]:span[1] + 1] = False
        t = t[keep]
        return t / t.norm(dim=-1, keepdim=True).clamp(min=1e-12)


def tokenizer(d=MDIR):
    from tokenizers import Tokenizer
    return Tokenizer.from_file(str(Path(d) / "tokenizer.json"))


def query_ids(tok, text):
    return tok.encode("[Q] " + text, add_special_tokens=False).ids
