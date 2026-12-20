"""Pack the shipped skimmer for the WGSL engine (web/engine.js) and write parity fixtures.

    python3 -I run/pack_web.py --ckpt out/kaggle3/out/hall_17m_w512/best.pt --out out/web/skimmer-17m

Writes weights.bin, manifest.json (ettin-native's schema, as browser-decider/run/pack.py: int8 matmuls with codes
in +-63 per output column, 4-bit token table in groups of 32, fp16 scales), tokenizer.json, and fixtures.json:
token-level reference logits from PyTorch for a few windows, and three whole outputs with their line scores.
`Ref` below is the NumPy forward pass from the packed file alone; the page's engine is checked against it.
"""
import argparse, json, math, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))


class Packer:
    def __init__(self):
        self.parts, self.off = [], 0

    def add(self, arr, dtype):
        a = np.ascontiguousarray(arr.astype(dtype))
        pad = (-self.off) % 4
        if pad:
            self.parts.append(b"\0" * pad); self.off += pad
        rec = {"offset": self.off, "length": a.nbytes, "dims": list(a.shape), "dtype": str(a.dtype)}
        self.parts.append(a.tobytes()); self.off += a.nbytes
        return rec

    def bytes(self):
        return b"".join(self.parts)


def pack(sd, cfg, lv=63):
    P = Packer()
    H, I = cfg["hidden_size"], cfg["intermediate_size"]

    def lin(W):                                   # torch [out=N, in=K]
        W = W.astype(np.float32); N, K = W.shape
        Wk = W.T
        s = (np.abs(Wk).max(0) / lv + 1e-12).astype(np.float32)
        q = np.clip(np.round(Wk / s), -lv, lv).astype(np.int8)
        return {"q": P.add(q, np.int8), "s": P.add(s, np.float32), "K": K, "N": N}

    T = sd["enc.embeddings.tok_embeddings.weight"].astype(np.float32); V = T.shape[0]; G = H // 32
    Tg = T.reshape(V, G, 32); s = np.abs(Tg).max(2, keepdims=True) / 7 + 1e-12
    q = (np.clip(np.round(Tg / s), -8, 7).astype(np.int16) + 8).astype(np.uint8).reshape(V, H)
    packed = (q[:, 0::2] | (q[:, 1::2] << 4)).astype(np.uint8)
    table = {"bits": 4, "V": V, "H": H, "codes": P.add(packed, np.uint8), "scales": P.add(s.reshape(V, G, 1), np.float16)}
    rp = cfg.get("rope_parameters")
    rope = ({"global": rp["full_attention"]["rope_theta"], "local": rp["sliding_attention"]["rope_theta"]} if rp else
            {"global": cfg["global_rope_theta"], "local": cfg["local_rope_theta"] or cfg["global_rope_theta"]})
    m = {"arch": "modernbert", "hidden": H, "heads": cfg["num_attention_heads"], "inter": I, "eps": cfg["norm_eps"],
         "window": cfg["local_attention"], "global_every": cfg["global_attn_every_n_layers"],
         "theta_global": rope["global"], "theta_local": rope["local"], "table": table,
         "emb_norm": P.add(sd["enc.embeddings.norm.weight"], np.float32), "layers": []}
    for i in range(cfg["num_hidden_layers"]):
        p = f"enc.layers.{i}."
        m["layers"].append({
            "attn_norm": P.add(sd[p + "attn_norm.weight"], np.float32) if p + "attn_norm.weight" in sd else None,
            "Wqkv": lin(sd[p + "attn.Wqkv.weight"]), "Wo": lin(sd[p + "attn.Wo.weight"]),
            "mlp_norm": P.add(sd[p + "mlp_norm.weight"], np.float32),
            "Wi": lin(sd[p + "mlp.Wi.weight"]), "Wo_mlp": lin(sd[p + "mlp.Wo.weight"]),
            "global": i % cfg["global_attn_every_n_layers"] == 0})
    m["final_norm"] = P.add(sd["enc.final_norm.weight"], np.float32)
    m["head"] = {"w": P.add(sd["head.weight"].reshape(-1), np.float32), "b": float(sd["head.bias"][0])}
    m["variant"] = f"t4-w8L{lv}"
    return m, P.bytes()


def gelu(x):
    from scipy.special import erf
    return 0.5 * x * (1 + erf(x / math.sqrt(2)))


class Ref:
    def __init__(self, m, data):
        self.m, self.d = m, data

    def t(self, r, dtype=np.float32):
        return np.frombuffer(self.d, dtype=dtype, count=r["length"] // np.dtype(dtype).itemsize, offset=r["offset"]).reshape(r["dims"])

    def lin(self, x, w):
        return (x @ self.t(w["q"], np.int8).astype(np.float32)) * self.t(w["s"])

    def ln(self, x, w):
        mu = x.mean(-1, keepdims=True); v = ((x - mu) ** 2).mean(-1, keepdims=True)
        return (x - mu) / np.sqrt(v + self.m["eps"]) * w

    def table(self, ids):
        T = self.m["table"]; H = T["H"]
        p = self.t(T["codes"], np.uint8)[ids]
        q = np.stack([p & 15, p >> 4], -1).reshape(len(ids), H).astype(np.float32) - 8
        s = self.t(T["scales"], np.float16)[ids].astype(np.float32).reshape(len(ids), H // 32, 1)
        return (q.reshape(len(ids), H // 32, 32) * s).reshape(len(ids), H)

    def rope(self, x, theta):
        D = x.shape[-1]
        inv = 1.0 / (theta ** (np.arange(0, D, 2, dtype=np.float32) / D))
        ang = np.arange(x.shape[1], dtype=np.float32)[:, None] * inv[None]
        cos, sin = np.cos(np.concatenate([ang, ang], -1)), np.sin(np.concatenate([ang, ang], -1))
        return x * cos + np.concatenate([-x[..., D // 2:], x[..., : D // 2]], -1) * sin

    def logits(self, ids):
        m = self.m; H, nh = m["hidden"], m["heads"]; D = H // nh; S = len(ids)
        x = self.ln(self.table(ids), self.t(m["emb_norm"]))
        pos = np.arange(S); local = np.abs(pos[:, None] - pos[None]) <= m["window"] // 2
        for L in m["layers"]:
            h = x if L["attn_norm"] is None else self.ln(x, self.t(L["attn_norm"]))
            qkv = self.lin(h, L["Wqkv"]).reshape(S, 3, nh, D).transpose(1, 2, 0, 3)
            th = m["theta_global"] if L["global"] else m["theta_local"]
            q, k, v = self.rope(qkv[0], th), self.rope(qkv[1], th), qkv[2]
            sc = np.einsum("hid,hjd->hij", q, k) / math.sqrt(D)
            if not L["global"]:
                sc = np.where(local, sc, -np.inf)
            sc = np.exp(sc - sc.max(-1, keepdims=True)); sc /= sc.sum(-1, keepdims=True)
            x = x + self.lin(np.einsum("hij,hjd->hid", sc, v).transpose(1, 0, 2).reshape(S, H), L["Wo"])
            u = self.lin(self.ln(x, self.t(L["mlp_norm"])), L["Wi"]); I = m["inter"]
            x = x + self.lin(gelu(u[:, :I]) * u[:, I:], L["Wo_mlp"])
        x = self.ln(x, self.t(m["final_norm"]))
        return x @ self.t(m["head"]["w"]) + m["head"]["b"]


def main():
    import torch
    from transformers import AutoConfig, AutoTokenizer
    from train import Skimmer, windows
    from common import load, evaluate
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--model", default="jhu-clsp/ettin-encoder-17m"); ap.add_argument("--max-len", type=int, default=512)
    a = ap.parse_args()
    sd = {k: v.numpy() for k, v in torch.load(a.ckpt, map_location="cpu").items()}
    cfg = AutoConfig.from_pretrained(a.model).to_dict()
    man, data = pack(sd, cfg)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    (out / "weights.bin").write_bytes(data); (out / "manifest.json").write_text(json.dumps(man))
    from huggingface_hub import hf_hub_download
    (out / "tokenizer.json").write_bytes(Path(hf_hub_download(a.model, "tokenizer.json")).read_bytes())
    print(f"packed {len(data) / 1e6:.2f} MB")
    tok = AutoTokenizer.from_pretrained(a.model)
    m = Skimmer(a.model); m.load_state_dict(torch.load(a.ckpt, map_location="cpu")); m.eval()
    ref = Ref(man, data)
    S = {s["id"]: s for s in load("data/rg0.jsonl.gz")}
    ids = [r["id"] for r in load("out/labels_helium_test.jsonl")][:60]
    cases, wins, diffs = [], [], []
    for i in ids[:3]:
        s = S[i]; sc = np.zeros(len(s["lines"]))
        for wid, spans, idx in windows(s, tok, a.max_len):
            t = torch.tensor([wid])
            with torch.no_grad():
                tl = m(t, torch.ones_like(t))[0].numpy()
            for (st, en), j in zip(spans, idx):
                sc[j] = tl[st:en].mean()
        rs = np.zeros(len(s["lines"])); wids = []
        for wid, spans, idx in windows(s, tok, a.max_len):
            rl = ref.logits(np.array(wid)); wids.append(wid)
            for (st, en), j in zip(spans, idx):
                rs[j] = rl[st:en].mean()
        cases.append({"id": i, "query": s["query"], "lines": s["lines"], "scores": sc.round(5).tolist(),
                      "ref_scores": rs.round(5).tolist(), "window_ids": wids})
    for i in ids:
        for wid, spans, idx in windows(S[i], tok, a.max_len):
            if len(wins) < 6 and len(wid) > 300:
                t = torch.tensor([wid])
                with torch.no_grad():
                    tl = m(t, torch.ones_like(t))[0].numpy()
                rl = ref.logits(np.array(wid)); diffs.append(float(np.abs(rl - tl).max()))
                wins.append({"ids": wid, "torch": tl.round(5).tolist(), "ref": rl.round(5).tolist()})
    (out / "fixtures.json").write_text(json.dumps({"windows": wins, "cases": cases, "max_len": a.max_len}))
    print("max |packed numpy - torch| token logit over", len(wins), "windows:", round(max(diffs), 4))


if __name__ == "__main__":
    main()
