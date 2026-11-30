"""Olmicro (allenai/olmicro-275m-base) forward pass in plain PyTorch, written from the release's
modeling_olmicro.py rather than imported (no transformers here). It is the reference a hand-written
WGSL engine is checked against, so it does what the GPU will do: one code path for prefill and decode,
and a token-by-token recurrent gated delta rule (HF's torch fallback runs a 64-token chunked rule for
prefill; ref.py shows the two agree).

Weights come in as a flat dict of fp32 tensors keyed like the release (`model.layers.3.linear_attn.
q_proj.weight`, ...), so dequantized weights drop in:
  load_weights(path)    model.safetensors, bf16 upcast to fp32 (exact)

Layout of every layer, 10 layers (config.layer_types), peri-norm on both sub-blocks:
  x = x + post_attention_layernorm(op(input_layernorm(x)))
  x = x + post_feedforward_layernorm(mlp(ffn_layernorm(x)))
  mlp: down_proj(silu(gate_proj h) * up_proj h)
  op = Gated DeltaNet ("linear_attention", 8 layers) or gated NoPE attention ("full_attention", 2).
Embedding: table[id] * embed_scale (sqrt(640)), then embed_norm. Final norm, then an untied lm_head.

State (Olmicro.new_state()), the whole of what a decode step carries:
  DeltaNet layer   cq, ck [3, 1024] and cv [3, 2048]: the last 3 conv INPUTS (post-projection, pre-SiLU),
                   row 0 oldest, zeros before the first token; S [8, 128, 256] recurrent state [head, k, v]
  attention layer  K, V [8, positions, 128]; K is stored after its per-head RMSNorm
  pos              tokens consumed so far
"""
import json
import os
from pathlib import Path

import torch
import torch.nn.functional as F

DL = Path(os.environ.get("OLMICRO_DIR", "/home/user/olmicro-dl"))


def config(d=DL):
    return json.loads((Path(d) / "config.json").read_text())


def load_weights(path=DL / "model.safetensors"):
    from safetensors.torch import load_file
    return {k: v.float() for k, v in load_file(str(path)).items()}


def rms(x, w, eps):
    """RMSNorm over the last dim: x * rsqrt(mean(x^2) + eps) * w. Statistics in fp32."""
    return x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + eps) * w


def l2norm(x, eps=1e-6):
    """FLA's l2norm: eps is added to the SUM of squares, inside the rsqrt (not x / (|x| + eps))."""
    return x * torch.rsqrt((x * x).sum(-1, keepdim=True) + eps)


class State:
    def __init__(self, cfg):
        nk, nv = cfg["linear_num_key_heads"], cfg["linear_num_value_heads"]
        dk, dv, ck = cfg["linear_key_head_dim"], cfg["linear_value_head_dim"], cfg["linear_conv_kernel_dim"] - 1
        nh, hd = cfg["num_attention_heads"], cfg["head_dim"]
        self.pos = 0
        self.layers = []
        for kind in cfg["layer_types"]:
            if kind == "linear_attention":
                self.layers.append({"cq": torch.zeros(ck, nk * dk), "ck": torch.zeros(ck, nk * dk),
                                    "cv": torch.zeros(ck, nv * dv), "S": torch.zeros(nv, dk, dv)})
            else:
                self.layers.append({"K": torch.zeros(nh, 0, hd), "V": torch.zeros(nh, 0, hd)})


class Olmicro:
    def __init__(self, W, cfg=None):
        self.W = W
        self.cfg = cfg or config()
        c = self.cfg
        assert c["linear_allow_neg_eigval"] and c["use_attention_gate"] and c["use_head_qk_norm"]
        assert not c["tie_word_embeddings"] and c["hidden_act"] == "silu"
        self.beta_scale = 2.0                    # linear_allow_neg_eigval: beta in [0, 2]
        self.o_norm_eps = 1e-5                   # hard-coded in the release (FLA's FusedRMSNormGated default)

    def new_state(self):
        return State(self.cfg)

    # ---- sub-blocks -------------------------------------------------------------------------
    def conv(self, x, w, tail):
        """Causal depthwise conv, kernel 4, then SiLU. x [T, C], w [C, 1, 4], tail [3, C].
        out[t, c] = sum_j w[c, 0, j] * xin[t + j, c] over xin = [tail; x], so w[:, 0, 3] hits the
        current token and w[:, 0, 0] the token three back. The new tail is the last 3 rows of xin."""
        K = w.shape[-1]
        xin = torch.cat([tail, x], 0)
        T = x.shape[0]
        out = sum(w[:, 0, j] * xin[j:j + T] for j in range(K))
        return F.silu(out), xin[-(K - 1):].clone()

    def delta_net(self, i, x, s):
        c, W = self.cfg, self.W
        p = f"model.layers.{i}.linear_attn."
        T = x.shape[0]
        nk, nv = c["linear_num_key_heads"], c["linear_num_value_heads"]
        dk, dv = c["linear_key_head_dim"], c["linear_value_head_dim"]
        q, k, v = x @ W[p + "q_proj.weight"].T, x @ W[p + "k_proj.weight"].T, x @ W[p + "v_proj.weight"].T
        q, s["cq"] = self.conv(q, W[p + "q_conv1d.weight"], s["cq"])
        k, s["ck"] = self.conv(k, W[p + "k_conv1d.weight"], s["ck"])
        v, s["cv"] = self.conv(v, W[p + "v_conv1d.weight"], s["cv"])
        q, k, v = q.view(T, nk, dk), k.view(T, nk, dk), v.view(T, nv, dv)
        if nv > nk:
            q, k = q.repeat_interleave(nv // nk, 1), k.repeat_interleave(nv // nk, 1)
        beta = self.beta_scale * torch.sigmoid(x @ W[p + "b_proj.weight"].T)                      # [T, nv]
        g = -W[p + "A_log"].exp() * F.softplus(x @ W[p + "a_proj.weight"].T + W[p + "dt_bias"])    # [T, nv]
        q = l2norm(q) * dk ** -0.5
        k = l2norm(k)
        S = s["S"]
        out = torch.empty(T, nv, dv)
        for t in range(T):                                    # gated delta rule, one token at a time
            S = S * g[t].exp()[:, None, None]                 # decay
            kv = (S * k[t][:, :, None]).sum(1)                # what S predicts for k_t: S^T k   [nv, dv]
            delta = (v[t] - kv) * beta[t][:, None]            # error, scaled by beta
            S = S + k[t][:, :, None] * delta[:, None, :]      # rank-1 write
            out[t] = (S * q[t][:, :, None]).sum(1)            # read: S^T q
        s["S"] = S
        z = (x @ W[p + "g_proj.weight"].T).reshape(T * nv, dv)
        o = rms(out.reshape(T * nv, dv), W[p + "o_norm.weight"], self.o_norm_eps) * F.silu(z)     # norm, weight, * silu(gate)
        return o.reshape(T, nv * dv) @ W[p + "o_proj.weight"].T

    def attention(self, i, x, s):
        c, W = self.cfg, self.W
        p = f"model.layers.{i}.self_attn."
        T = x.shape[0]
        nh, nkv, hd = c["num_attention_heads"], c["num_key_value_heads"], c["head_dim"]
        eps = c["rms_norm_eps"]
        q = (x @ W[p + "q_proj.weight"].T).view(T, nh, hd)
        k = (x @ W[p + "k_proj.weight"].T).view(T, nkv, hd)
        v = (x @ W[p + "v_proj.weight"].T).view(T, nkv, hd)
        q, k = rms(q, W[p + "q_norm.weight"], eps), rms(k, W[p + "k_norm.weight"], eps)           # per head, no RoPE
        s["K"] = torch.cat([s["K"], k.transpose(0, 1)], 1)
        s["V"] = torch.cat([s["V"], v.transpose(0, 1)], 1)
        K, V = s["K"], s["V"]
        if nkv != nh:
            K, V = K.repeat_interleave(nh // nkv, 0), V.repeat_interleave(nh // nkv, 0)
        past = K.shape[1] - T
        sc = (q.transpose(0, 1) @ K.transpose(1, 2)) * hd ** -0.5                                 # [nh, T, S]
        allowed = torch.arange(K.shape[1])[None, :] <= (past + torch.arange(T))[:, None]
        o = torch.softmax(sc.masked_fill(~allowed, float("-inf")), -1) @ V                       # [nh, T, hd]
        o = o.transpose(0, 1).reshape(T, nh * hd) * torch.sigmoid(x @ W[p + "attn_gate.weight"].T)
        return o @ W[p + "o_proj.weight"].T

    def mlp(self, i, x):
        W, p = self.W, f"model.layers.{i}.mlp."
        return (F.silu(x @ W[p + "gate_proj.weight"].T) * (x @ W[p + "up_proj.weight"].T)) @ W[p + "down_proj.weight"].T

    # ---- model -------------------------------------------------------------------------------
    @torch.no_grad()
    def forward(self, ids, st, all_logits=False, trace=None):
        """Consume `ids` (several = prefill, one = decode step) on top of `st`, which is updated in place.
        Returns the logits of the last position [vocab] (every position [len(ids), vocab] if all_logits).
        trace, if a list, gets the last position's hidden state after the embedding, each layer and the
        final norm (so len == layers + 2)."""
        c, W = self.cfg, self.W
        eps = c["rms_norm_eps"]
        ids = torch.as_tensor(list(ids), dtype=torch.long)
        x = W["model.embed_tokens.weight"][ids] * c["embed_scale"]
        x = rms(x, W["model.embed_norm.weight"], c["embedding_norm_eps"])
        if trace is not None:
            trace.append(x[-1].clone())
        for i, kind in enumerate(c["layer_types"]):
            p = f"model.layers.{i}."
            op = self.delta_net if kind == "linear_attention" else self.attention
            h = op(i, rms(x, W[p + "input_layernorm.weight"], eps), st.layers[i])
            x = x + rms(h, W[p + "post_attention_layernorm.weight"], eps)
            h = self.mlp(i, rms(x, W[p + "ffn_layernorm.weight"], eps))
            x = x + rms(h, W[p + "post_feedforward_layernorm.weight"], eps)
            if trace is not None:
                trace.append(x[-1].clone())
        st.pos += len(ids)
        x = rms(x, W["model.norm.weight"], eps)
        if trace is not None:
            trace.append(x[-1].clone())
        logits = (x if all_logits else x[-1:]) @ W["lm_head.weight"].T
        return logits if all_logits else logits[0]

    def greedy(self, ids, n):
        """Prefill `ids`, then n greedy decode steps. Returns the n + 1 argmax ids and the logits rows."""
        st = self.new_state()
        lg = self.forward(ids, st)
        out, rows = [int(lg.argmax())], [lg]
        for _ in range(n):
            lg = self.forward([out[-1]], st)
            out.append(int(lg.argmax()))
            rows.append(lg)
        return out, rows
