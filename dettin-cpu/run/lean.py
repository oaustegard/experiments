"""Lean PyTorch forward pass for the packed dEttin-17M decider, exportable to ONNX.

Same maths as browser-decider/run/pack.py Ref and the Hugging Face ModernBertModel that
dettin-68m/run/dettin.py builds, without the Hugging Face wrapper code. `window_mode`:
    "mask"  local layers run full attention under a |i-j| <= window/2 mask (what HF does)
    "band"  local layers attend 64-token query blocks to their three neighbouring key blocks,
            so the cost grows with S instead of S^2; the result is the same
"""
import json
import math
import sys
from pathlib import Path

import torch
import torch.nn.functional as F
from torch import nn

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "dettin-68m" / "run"))
PACK = ROOT / "browser-decider" / "web" / "models" / "decider"
MAX_S = 1024


class Lean(nn.Module):
    def __init__(self, pack_dir=PACK, window_mode="mask"):
        super().__init__()
        from dettin import Dettin
        d = Dettin.load(pack_dir, "cpu")
        m = json.loads((Path(pack_dir) / "manifest.json").read_text())
        sd = d.enc.state_dict()
        self.H, self.nh, self.I, self.eps = m["hidden"], m["heads"], m["inter"], m["eps"]
        self.D = self.H // self.nh
        self.half = m["window"] // 2
        self.window_mode = window_mode
        self.is_global = [bool(L["global"]) for L in m["layers"]]
        self.emb = nn.Embedding.from_pretrained(sd["embeddings.tok_embeddings.weight"].clone())
        self.emb_norm = nn.Parameter(sd["embeddings.norm.weight"].clone())
        self.final_norm = nn.Parameter(sd["final_norm.weight"].clone())
        lin = lambda w: nn.Linear(w.shape[1], w.shape[0], bias=False).requires_grad_(False)
        self.qkv, self.wo, self.wi, self.wo_mlp = nn.ModuleList(), nn.ModuleList(), nn.ModuleList(), nn.ModuleList()
        self.attn_norm, self.mlp_norm = nn.ParameterList(), nn.ParameterList()
        for i in range(len(m["layers"])):
            for lst, name in ((self.qkv, "attn.Wqkv"), (self.wo, "attn.Wo"), (self.wi, "mlp.Wi"), (self.wo_mlp, "mlp.Wo")):
                w = sd[f"layers.{i}.{name}.weight"]
                l = lin(w)
                l.weight.copy_(w)
                lst.append(l)
            an = sd.get(f"layers.{i}.attn_norm.weight")
            self.attn_norm.append(nn.Parameter(an.clone() if an is not None else torch.ones(self.H)))
            self.mlp_norm.append(nn.Parameter(sd[f"layers.{i}.mlp_norm.weight"].clone()))
        self.has_attn_norm = [f"layers.{i}.attn_norm.weight" in sd for i in range(len(m["layers"]))]
        self.head = d.head
        assert m["theta_global"] == m["theta_local"]
        inv = 1.0 / (m["theta_global"] ** (torch.arange(0, self.D, 2, dtype=torch.float32) / self.D))
        ang = torch.arange(MAX_S, dtype=torch.float32)[:, None] * inv[None]
        self.register_buffer("cos", torch.cat([ang, ang], -1).cos())
        self.register_buffer("sin", torch.cat([ang, ang], -1).sin())
        a = torch.arange(self.half)[:, None]
        c = torch.arange(3 * self.half)[None] - self.half
        band = torch.zeros(self.half, 3 * self.half)
        band[(c - a).abs() > self.half] = float("-inf")
        self.register_buffer("band", band)
        for p in self.parameters():
            p.requires_grad_(False)
        self.eval()

    def ln(self, x, w):
        return F.layer_norm(x, (self.H,), w, None, self.eps)

    def rope(self, x, S):  # [nh, S, D]
        h = self.D // 2
        rot = torch.cat([-x[..., h:], x[..., :h]], -1)
        return x * self.cos[:S] + rot * self.sin[:S]

    def attn_full(self, q, k, v, mask):
        sc = q @ k.transpose(-1, -2) / math.sqrt(self.D)
        if mask is not None:
            sc = sc + mask
        return torch.softmax(sc, -1) @ v

    def attn_band(self, q, k, v, S):
        w, nh, D = self.half, self.nh, self.D
        pad = (w - S % w) % w
        nb = (S + pad) // w
        blk = lambda t: F.pad(t, (0, 0, 0, pad)).reshape(nh, nb, w, D)
        qb, kb, vb = blk(q), blk(k), blk(v)
        valid = F.pad(torch.zeros(S, dtype=q.dtype, device=q.device), (0, pad), value=float("-inf")).reshape(nb, w)
        kp = F.pad(kb, (0, 0, 0, 0, 1, 1))
        vp = F.pad(vb, (0, 0, 0, 0, 1, 1))
        mp = F.pad(valid, (0, 0, 1, 1), value=float("-inf"))
        k3 = torch.cat([kp[:, :-2], kp[:, 1:-1], kp[:, 2:]], 2)           # [nh, nb, 3w, D]
        v3 = torch.cat([vp[:, :-2], vp[:, 1:-1], vp[:, 2:]], 2)
        m3 = torch.cat([mp[:-2], mp[1:-1], mp[2:]], 1)                    # [nb, 3w]
        sc = qb @ k3.transpose(-1, -2) / math.sqrt(D) + self.band + m3[:, None, :]
        o = torch.softmax(sc, -1) @ v3                                    # [nh, nb, w, D]
        return o.reshape(nh, nb * w, D)[:, :S]

    def forward(self, ids, pos):
        """ids [S] token ids, pos [P] positions of the [MASK] tokens -> logits [P]."""
        S = ids.shape[0]
        x = self.ln(self.emb(ids), self.emb_norm)
        local = None
        if self.window_mode == "mask":
            p = torch.arange(S, device=ids.device)
            local = torch.zeros(S, S, dtype=x.dtype, device=ids.device).masked_fill((p[:, None] - p[None]).abs() > self.half, float("-inf"))
        for i, g in enumerate(self.is_global):
            h = self.ln(x, self.attn_norm[i]) if self.has_attn_norm[i] else x
            qkv = self.qkv[i](h).reshape(S, 3, self.nh, self.D).permute(1, 2, 0, 3)
            q, k, v = self.rope(qkv[0], S), self.rope(qkv[1], S), qkv[2]
            if g:
                o = self.attn_full(q, k, v, None)
            elif self.window_mode == "band":
                o = self.attn_band(q, k, v, S)
            else:
                o = self.attn_full(q, k, v, local)
            x = x + self.wo[i](o.permute(1, 0, 2).reshape(S, self.H))
            u = self.wi[i](self.ln(x, self.mlp_norm[i]))
            x = x + self.wo_mlp[i](F.gelu(u[:, : self.I]) * u[:, self.I:])
        return self.head(self.ln(x, self.final_norm)[pos]).squeeze(-1)
