"""PyTorch reference for the packed Ettin-17m embedder (e17c-t4-w8L63) with a LoRA on every linear.

The frozen base is rebuilt from the package the browser loads (manifest.json + model.onnx: int8 matmuls
with a scale per output column, a 4-bit token table), so an adapter trained here learns against the same
weights the page runs. Forward: table -> LayerNorm -> 7 ModernBERT layers -> final LayerNorm -> mean pool
over real tokens -> dense 256 -> 768 (no bias). The dense matrix is the "head"; it is frozen unless
train_dense is set.

Flat adapter layout (web/trainer.js uses the same): per layer, A [r, K] then B [N, r] for each of Wqkv,
Wo, Wi, Wo_mlp. With train_dense the dense matrix [768, 256] follows.
"""
import json
import math
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

TARGETS = ["Wqkv", "Wo", "Wi", "Wo_mlp"]
QUERY_PROMPT = "Represent this sentence for searching relevant passages: "
MAX_TOKENS = 128


class Package:
    def __init__(self, d):
        d = Path(d)
        self.dir = d
        self.m = json.loads((d / "manifest.json").read_text())
        self.buf = (d / "model.onnx").read_bytes()
        self.meta = json.loads((d / "meta.json").read_text())

    def t(self, e, dtype):
        return np.frombuffer(self.buf, dtype, e["length"] // np.dtype(dtype).itemsize, e["offset"]).reshape(e["dims"])

    def lin(self, w):
        """[N, K] float32 (PyTorch's [out, in]) from the file's int8 [K, N] and per-column scale."""
        return torch.from_numpy((self.t(w["q"], np.int8).astype(np.float32) * self.t(w["s"], np.float32)).T.copy())

    def table(self):
        T = self.m["table"]
        V, H = T["V"], T["H"]
        assert T["bits"] == 4
        p = self.t(T["codes"], np.uint8)
        q = np.stack([p & 15, p >> 4], -1).reshape(V, H).astype(np.float32) - 8
        s = self.t(T["scales"], np.float16).astype(np.float32).reshape(V, H // 32, 1)
        return torch.from_numpy((q.reshape(V, H // 32, 32) * s).reshape(V, H).copy())

    def tokenizer(self):
        from tokenizers import Tokenizer
        tok = Tokenizer.from_file(str(self.dir / "tokenizer.json"))
        tok.no_padding()
        tok.no_truncation()
        return tok


def encode(tok, text, prompt=""):
    """Token ids, truncated the way the page does: the first 127 ids and the closing special token."""
    ids = tok.encode(prompt + text).ids
    return ids[:MAX_TOKENS - 1] + ids[-1:] if len(ids) > MAX_TOKENS else ids


class Embedder(nn.Module):
    def __init__(self, pkg, rank=2, alpha=None, targets=TARGETS, train_dense=False, seed=0, dtype=torch.float32):
        super().__init__()
        m = pkg.m
        self.m, self.rank, self.targets = m, rank, [t for t in TARGETS if t in targets]
        self.scale = (alpha if alpha is not None else 2 * rank) / max(rank, 1)
        self.H, self.NH, self.I, self.L = m["hidden"], m["heads"], m["inter"], len(m["layers"])
        f = lambda e: torch.from_numpy(pkg.t(e, np.float32).copy())
        self.register_buffer("table", pkg.table())
        self.register_buffer("emb_norm", f(m["emb_norm"]))
        self.register_buffer("final_norm", f(m["final_norm"]))
        for i, L in enumerate(m["layers"]):
            if L["attn_norm"]:
                self.register_buffer(f"L{i}_attn_norm", f(L["attn_norm"]))
            self.register_buffer(f"L{i}_mlp_norm", f(L["mlp_norm"]))
            for t in TARGETS:
                self.register_buffer(f"L{i}_{t}", pkg.lin(L[t]))
        dense = pkg.lin(m["dense"])
        if train_dense:
            self.dense = nn.Parameter(dense)
        else:
            self.register_buffer("dense", dense)
        self.train_dense = train_dense
        g = torch.Generator().manual_seed(seed)
        self.lora = nn.ParameterDict()
        if rank:
            for i, L in enumerate(m["layers"]):
                for t in self.targets:
                    K, N = L[t]["K"], L[t]["N"]
                    bound = 1 / math.sqrt(K)   # kaiming_uniform_(a=sqrt(5)) on [r, K]
                    self.lora[f"L{i}_{t}_A"] = nn.Parameter((torch.rand(rank, K, generator=g) * 2 - 1) * bound)
                    self.lora[f"L{i}_{t}_B"] = nn.Parameter(torch.zeros(N, rank))
        D = self.H // self.NH
        inv = 1.0 / (torch.tensor(m["theta_global"], dtype=torch.float32) ** (torch.arange(0, D, 2, dtype=torch.float32) / D))
        ang = torch.arange(1024, dtype=torch.float32)[:, None] * inv[None, :]
        self.register_buffer("cos", torch.cat([ang.cos(), ang.cos()], -1))
        self.register_buffer("sin", torch.cat([ang.sin(), ang.sin()], -1))
        assert m["theta_global"] == m["theta_local"]
        self.to(dtype)

    def tensors(self):
        """(name, parameter) in the flat layout order."""
        out = []
        for i in range(self.L if self.rank else 0):
            for t in self.targets:
                out += [(f"L{i}.{t}.A", self.lora[f"L{i}_{t}_A"]), (f"L{i}.{t}.B", self.lora[f"L{i}_{t}_B"])]
        if self.train_dense:
            out.append(("dense", self.dense))
        return out

    def flat(self, grad=False):
        return torch.cat([(p.grad if grad else p).detach().reshape(-1) for _, p in self.tensors()]).float().numpy()

    def load_flat(self, v):
        o = 0
        with torch.no_grad():
            for _, p in self.tensors():
                p.copy_(torch.as_tensor(v[o:o + p.numel()]).reshape(p.shape))
                o += p.numel()

    def _lin(self, x, i, t):
        y = x @ getattr(self, f"L{i}_{t}").T
        if self.rank and t in self.targets:
            y = y + self.scale * ((x @ self.lora[f"L{i}_{t}_A"].T) @ self.lora[f"L{i}_{t}_B"].T)
        return y

    def _ln(self, x, w):
        mu = x.mean(-1, keepdim=True)
        v = ((x - mu) ** 2).mean(-1, keepdim=True)
        return (x - mu) / torch.sqrt(v + self.m["eps"]) * w

    def hidden(self, ids, lens):
        """Final-LayerNorm hidden states [B, S, H] for a padded batch."""
        B, S = ids.shape
        H, NH = self.H, self.NH
        D = H // NH
        h = self._ln(self.table[ids], self.emb_norm)
        ar = torch.arange(S, device=ids.device)
        key = ar[None, :] < lens[:, None]                                   # [B, S]
        local = (ar[None, :] - ar[:, None]).abs() <= self.m["window"] // 2   # [S, S]
        eye = torch.eye(S, dtype=torch.bool, device=ids.device)[None, None]   # a padding row attends to itself: no empty softmax
        mg = key[:, None, None, :] | eye
        ml = (key[:, None, None, :] & local[None, None]) | eye
        cos, sin = self.cos[:S], self.sin[:S]
        rot = lambda x: x * cos + torch.cat([-x[..., D // 2:], x[..., :D // 2]], -1) * sin
        for i, L in enumerate(self.m["layers"]):
            a = self._ln(h, getattr(self, f"L{i}_attn_norm")) if L["attn_norm"] else h
            qkv = self._lin(a, i, "Wqkv").reshape(B, S, 3, NH, D).permute(2, 0, 3, 1, 4)   # [3, B, NH, S, D]
            sc = rot(qkv[0]) @ rot(qkv[1]).transpose(-1, -2) / math.sqrt(D)
            sc = sc.masked_fill(~(mg if L["global"] else ml), float("-inf"))
            o = (sc.softmax(-1) @ qkv[2]).transpose(1, 2).reshape(B, S, H)
            h = h + self._lin(o, i, "Wo")
            u = self._lin(self._ln(h, getattr(self, f"L{i}_mlp_norm")), i, "Wi")
            h = h + self._lin(F.gelu(u[..., :self.I]) * u[..., self.I:], i, "Wo_mlp")
        return self._ln(h, self.final_norm), key

    def forward(self, ids, lens):
        """Unnormalised 768-d outputs [B, 768]."""
        h, key = self.hidden(ids, lens)
        pooled = (h * key[..., None]).sum(1) / lens[:, None].to(h.dtype)
        return pooled @ self.dense.T


MAGIC = b"ELORA1\n\x00"


def save_adapter(path, model, base, trained=None):
    """Write the model's LoRA as a .lora file (web/adapter.js documents the format)."""
    off, lay = 0, []
    for n, t in model.tensors():
        if n == "dense":
            raise ValueError("the adapter file holds LoRA tensors only")
        lay.append({"name": n, "shape": list(t.shape), "offset": off})
        off += t.numel()
    header = {"format": "embed-lora", "version": 1, "base": base, "rank": model.rank, "scale": model.scale, "targets": model.targets,
              "dtype": "f16", "layout": lay, "prompts": {"query": QUERY_PROMPT, "document": ""}, "max_tokens": MAX_TOKENS, "trained": trained or {}}
    js = json.dumps(header, separators=(",", ":")).encode()
    js += b" " * (-(12 + len(js)) % 4)
    Path(path).write_bytes(MAGIC + len(js).to_bytes(4, "little") + js + model.flat().astype("<f2").tobytes())


def load_adapter(path, pkg, dtype=torch.float32):
    """An Embedder for pkg with the adapter in path loaded, and the file's header."""
    b = Path(path).read_bytes()
    if b[:8] != MAGIC:
        raise ValueError("not an embed-lora adapter file")
    n = int.from_bytes(b[8:12], "little")
    header = json.loads(b[12:12 + n])
    model = Embedder(pkg, rank=header["rank"], alpha=header["scale"] * header["rank"], targets=header["targets"], dtype=dtype)
    total = sum(int(np.prod(t["shape"])) for t in header["layout"])
    model.load_flat(np.frombuffer(b, "<f2", total, 12 + n).astype(np.float32))
    return model, header


def collate(seqs, pad=0):
    S = max(len(s) for s in seqs)
    ids = torch.full((len(seqs), S), pad, dtype=torch.long)
    for b, s in enumerate(seqs):
        ids[b, :len(s)] = torch.tensor(s)
    return ids, torch.tensor([len(s) for s in seqs])


def nce(y, scale=20.0):
    """In-batch-negatives loss: rows 0..P-1 are queries, rows P..2P-1 their positives (query -> passage)."""
    P = y.shape[0] // 2
    yn = F.normalize(y, dim=-1)
    return F.cross_entropy(scale * yn[:P] @ yn[P:].T, torch.arange(P))


@torch.no_grad()
def embed(model, seqs, bs=64, pad=0):
    """Unit vectors [n, 768] for token-id lists; batches sorted by length."""
    order = sorted(range(len(seqs)), key=lambda i: len(seqs[i]))
    out = torch.zeros(len(seqs), model.dense.shape[0])
    for i in range(0, len(order), bs):
        idx = order[i:i + bs]
        ids, lens = collate([seqs[j] for j in idx], pad)
        out[idx] = F.normalize(model(ids, lens).float(), dim=-1)
    return out


if __name__ == "__main__":
    import sys
    pkg = Package(sys.argv[1])
    fx = json.loads((pkg.dir / "fixtures.json").read_text())
    mdl = Embedder(pkg, rank=0)
    v = embed(mdl, [f["ids"] for f in fx])
    cos = [float(v[i] @ torch.tensor(f["vec"])) for i, f in enumerate(fx)]
    print("tokens", [len(f["ids"]) for f in fx], "cos vs fixtures", [round(c, 7) for c in cos])
