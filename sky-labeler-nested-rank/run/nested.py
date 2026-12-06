"""Nested-rank LoRA spikes on Sky Labeler: does one qDyLoRA-style run give rank prefixes as good as separately
trained spikes, and better than SVD truncation of a bigger spike?

    python3 -I run/nested.py --label topic --seed 0 [--arms nested,sep2,sep8,sep16] [--smoke]

Data, prompt, split and base are sky-labeler-starters' (experiments d264999): 1,097 Sonnet-labelled Bluesky posts,
the extension's prompt token for token, posts split 70/10/20 by a hash of their URI, and the base the extension
ships (Ettin-17m fake-quantized to base31, t4-w8L31). Huggingface.co is refused from this container, so the base is
rebuilt from the shipped base31 manifest and weights.bin (adapter-library/web/models/base31) in a small torch
ModernBERT that follows browser-decider's NumPy Ref op for op. That is the same function stock Ettin-17m plus
lora.fake_quant with 31 computes, without the round trip.

Arms, all with the same LoRA targets (Wqkv, attn Wo, Wi, mlp Wo in each of the 7 layers), the same decision head,
optimizer, schedule, epochs and seed:
  nested : one run at R=16. Each step samples an active prefix rank b from {1,2,4,8,16} (uniform, a pure function
           of seed and step, as qdylora's RankSampler), masks the LoRA code to its first b components (RankGate),
           and updates only those components with MaskedAdamW (per-rank step clocks; inactive weights and moments
           untouched). Scale is held constant across b. Prefixes r1, r2, r4, r8, r16 are scored from the one run.
  sepR   : a plain spike trained at rank R (2, 8 or 16).
  svdR   : sep16's weight delta per module truncated by SVD to rank R, head kept (Sky Labeler's truncateRank).
Every arm uses scale 2 on B @ A (adapter-library's alpha 16 / rank 8), so pack_system.pack_spike packs any arm or
prefix unchanged and the effective step size on the delta is the same across ranks. The nested run's head is
trained with the LoRA and shared by every prefix.

Best epoch by validation KL, as the starters: for sepR on its own validation KL, for nested on the mean of its
prefixes' validation KLs. Scored on the 224-post test split: accuracy for Sentiment (argmax == Sonnet's answer),
for Topic (top topic is one of Sonnet's), AUC of p(yes) for the yes/no labels. Writes results/<label>-s<seed>.json.
"""
import argparse
import hashlib
import json
import math
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

HERE = Path(__file__).resolve().parent.parent
EXP = HERE.parent
STARTERS = EXP / "sky-labeler-starters"
BASE31 = EXP / "adapter-library" / "web" / "models" / "base31"
sys.path.insert(0, str(EXP / "adapter-library" / "run"))
sys.path.insert(0, str(EXP / "browser-decider" / "run"))
from pack_system import LoraRef, pack_spike
from train_enc import (
    Enc,
    batches,
    collate,
    kl_mean,
    probs_at,
    seg_softmax,
)

LEVELS = (1, 2, 4, 8, 16)
SCALE = 2.0                 # alpha / rank of adapter-library's spikes (16 / 8), held for every arm and prefix
LR, HEAD_LR_MULT, WD = 5e-4, 1.6, 0.01
TARGETS = {"Wqkv", "Wo", "Wi"}


# ---------------------------------------------------------------- base31 as a torch ModernBERT

def _t(m, d, r, dtype=np.float32):
    return np.frombuffer(d, dtype=dtype, count=r["length"] // np.dtype(dtype).itemsize, offset=r["offset"]).reshape(r["dims"])


def _deq(m, d, w):
    """(N, K) float weight of a base31 matmul: int8 codes stored (K, N), one fp32 scale per output column."""
    return torch.tensor((_t(m, d, w["q"], np.int8).astype(np.float32) * _t(m, d, w["s"])).T.copy())


def _table(m, d):
    T = m["table"]
    p = _t(m, d, T["codes"], np.uint8)
    q = np.stack([p & 15, p >> 4], -1).reshape(T["V"], T["H"]).astype(np.float32) - 8
    s = _t(m, d, T["scales"], np.float16).astype(np.float32).reshape(T["V"], T["H"] // 32, 1)
    return torch.tensor((q.reshape(T["V"], T["H"] // 32, 32) * s).reshape(T["V"], T["H"]))


def _lin(W):
    lin = nn.Linear(W.shape[1], W.shape[0], bias=False)
    lin.weight.data.copy_(W)
    return lin


class Attn(nn.Module):
    def __init__(self, Wqkv, Wo):
        super().__init__()
        self.Wqkv, self.Wo = _lin(Wqkv), _lin(Wo)


class MLP(nn.Module):
    def __init__(self, Wi, Wo):
        super().__init__()
        self.Wi, self.Wo = _lin(Wi), _lin(Wo)


class Layer(nn.Module):
    def __init__(self, m, d, L):
        super().__init__()
        self.attn_norm = None if L["attn_norm"] is None else nn.Parameter(torch.tensor(_t(m, d, L["attn_norm"]).copy()))
        self.mlp_norm = nn.Parameter(torch.tensor(_t(m, d, L["mlp_norm"]).copy()))
        self.attn = Attn(_deq(m, d, L["Wqkv"]), _deq(m, d, L["Wo"]))
        self.mlp = MLP(_deq(m, d, L["Wi"]), _deq(m, d, L["Wo_mlp"]))
        self.is_global = L["global"]


class Base31(nn.Module):
    """browser-decider pack.Ref.hidden in torch, batched with an attention mask (bias-free LayerNorm, exact GELU,
    rotate-half RoPE, local layers attend to |i - j| <= window / 2)."""

    def __init__(self, m, d):
        super().__init__()
        self.m = m
        self.tok = nn.Parameter(_table(m, d))
        self.emb_norm = nn.Parameter(torch.tensor(_t(m, d, m["emb_norm"]).copy()))
        self.final_norm = nn.Parameter(torch.tensor(_t(m, d, m["final_norm"]).copy()))
        self.layers = nn.ModuleList(Layer(m, d, L) for L in m["layers"])

    def ln(self, x, w):
        return F.layer_norm(x, (x.shape[-1],), w, None, self.m["eps"])

    def rope(self, x, theta):  # [B, nh, S, D]
        D, S = x.shape[-1], x.shape[-2]
        inv = 1.0 / (theta ** (torch.arange(0, D, 2, dtype=torch.float32) / D))
        ang = torch.arange(S, dtype=torch.float32)[:, None] * inv[None]
        ang = torch.cat([ang, ang], -1)
        rot = torch.cat([-x[..., D // 2:], x[..., : D // 2]], -1)
        return x * ang.cos() + rot * ang.sin()

    def forward(self, ids, att):
        m = self.m
        Bn, S = ids.shape
        H, nh = m["hidden"], m["heads"]
        D = H // nh
        x = self.ln(self.tok[ids], self.emb_norm)
        keep = att.bool()[:, None, None, :]                      # keys that are tokens
        pos = torch.arange(S)
        local = ((pos[:, None] - pos[None]).abs() <= m["window"] // 2)[None, None]
        for L in self.layers:
            h = x if L.attn_norm is None else self.ln(x, L.attn_norm)
            qkv = L.attn.Wqkv(h).view(Bn, S, 3, nh, D).permute(2, 0, 3, 1, 4)
            th = m["theta_global"] if L.is_global else m["theta_local"]
            q, k, v = self.rope(qkv[0], th), self.rope(qkv[1], th), qkv[2]
            mask = keep if L.is_global else (keep & local)
            o = F.scaled_dot_product_attention(q, k, v, attn_mask=mask)
            x = x + L.attn.Wo(o.transpose(1, 2).reshape(Bn, S, H))
            u = L.mlp.Wi(self.ln(x, L.mlp_norm))
            I = m["inter"]
            x = x + L.mlp.Wo(F.gelu(u[..., :I]) * u[..., I:])
        return self.ln(x, self.final_norm)


class Decider(nn.Module):
    """train_enc.Decider's head on the base31 encoder: one logit per option at its [MASK]."""

    def __init__(self, m, d):
        super().__init__()
        self.enc = Base31(m, d)
        h = m["hidden"]
        self.head = nn.Sequential(nn.Linear(h, h), nn.GELU(), nn.LayerNorm(h), nn.Linear(h, 1))

    def forward(self, ids, att, pos_b, pos_t):
        hs = self.enc(ids, att)
        return self.head(hs[pos_b, pos_t]).squeeze(-1)


# ---------------------------------------------------------------- nested-rank LoRA (qdylora's RankGate, ported)

class GatedLoRA(nn.Module):
    """adapter-library's LoRALinear (A kaiming-uniform, B zero) at rank R, with qdylora's prefix gate on the code:
    with gate b < R the module computes base + B[:, :b] A[:b] x * SCALE, exactly a rank-b spike."""

    def __init__(self, base, R):
        super().__init__()
        self.base, self.R, self.b = base, R, R
        self.A = nn.Parameter(torch.empty(R, base.in_features))
        self.B = nn.Parameter(torch.zeros(base.out_features, R))
        nn.init.kaiming_uniform_(self.A, a=math.sqrt(5))

    def forward(self, x):
        code = x @ self.A.T
        if self.b < self.R:
            code = code * (torch.arange(self.R) < self.b).to(code.dtype)
        return self.base(x) + (code @ self.B.T) * SCALE


def add_lora(model, R):
    for p in model.enc.parameters():
        p.requires_grad_(False)
    mods = {}
    for name, mod in list(model.enc.named_modules()):
        for cn, ch in list(mod.named_children()):
            if isinstance(ch, nn.Linear) and cn in TARGETS:
                g = GatedLoRA(ch, R)
                setattr(mod, cn, g)
                mods[f"{name}.{cn}"] = g
    model.lora = mods
    return model


def set_rank(model, b):
    for g in model.lora.values():
        g.b = b


class MaskedAdamW:
    """qdylora peft/optim.py MaskedAdamW (reference path): only the active rank components move; each component
    keeps its own step clock for bias correction; decoupled weight decay on the active slice. Grad clipping is done
    by the caller over all trainable grads (inactive components have zero grad), so it is off here."""

    def __init__(self, params, R, beta1=0.9, beta2=0.999, eps=1e-8, wd=WD):
        self.params, self.R = params, R            # [(param, rank_axis)]
        self.b1, self.b2, self.eps, self.wd = beta1, beta2, eps, wd
        self.steps = torch.zeros(R, dtype=torch.long)
        self.m = [torch.zeros_like(p) for p, _ in params]
        self.v = [torch.zeros_like(p) for p, _ in params]

    @torch.no_grad()
    def step(self, active, lr):
        self.steps[active] += 1
        t = self.steps[active].double()
        bc1, bc2 = (1 - self.b1 ** t).float(), (1 - self.b2 ** t).float()
        for (p, ax), m, v in zip(self.params, self.m, self.v):
            if p.grad is None:
                continue
            sl = (slice(None), active) if ax == 1 else active
            c1 = bc1[None, :] if ax == 1 else bc1[:, None]
            c2 = bc2[None, :] if ax == 1 else bc2[:, None]
            g = p.grad[sl]
            mn = self.b1 * m[sl] + (1 - self.b1) * g
            vn = self.b2 * v[sl] + (1 - self.b2) * g.square()
            m[sl], v[sl] = mn, vn
            upd = (mn / c1) / ((vn / c2).sqrt() + self.eps) + self.wd * p[sl]
            p[sl] = p[sl] - lr * upd


def rank_sample(seed, step):
    """qdylora RankSampler.sample: uniform over LEVELS, a pure function of (seed, step)."""
    return random.Random(f"qdylora-v1/rank/{seed}/{step}").choice(LEVELS)


# ---------------------------------------------------------------- training and scoring

@torch.no_grad()
def predict(model, data, pad, bs=32):
    model.eval()
    out = [None] * len(data)
    for ch in batches(data, bs, False, None):
        ids, att, pb, pt, seg, _ = collate([data[i] for i in ch], pad)
        z = model(ids, att, pb, pt).float()
        j = 0
        for i, k in zip(ch, seg):
            out[i] = z[j: j + k].numpy().astype(np.float64)
            j += k
    return out


def train(model, tr, va, epochs, seed, pad, nested, bs=16, max_steps=0):
    """lora.train's recipe (AdamW 5e-4 on the LoRA, 1.6x on the head, wd 0.01, 6% warmup then linear decay, clip 1.0,
    best epoch by validation KL), with the LoRA stepped by MaskedAdamW; for a plain arm the mask is always full."""
    rng = random.Random(seed)
    R = next(iter(model.lora.values())).R
    lora_params = [(g.A, 0) for g in model.lora.values()] + [(g.B, 1) for g in model.lora.values()]
    opt = MaskedAdamW(lora_params, R)
    hopt = torch.optim.AdamW(model.head.parameters(), lr=LR * HEAD_LR_MULT, weight_decay=WD)
    total = math.ceil(len(tr) / bs) * epochs
    warm = max(1, int(0.06 * total))
    sched = lambda s: min(1.0, (s + 1) / warm) * max(0.0, (total - s) / max(1, total - warm))
    trainable = [p for p, _ in lora_params] + list(model.head.parameters())
    best, best_st, log, step, ranks = (float("inf"), -1), None, [], 0, {b: 0 for b in LEVELS}
    for ep in range(epochs):
        model.train()
        for ch in batches(tr, bs, True, rng):
            b = rank_sample(seed, step) if nested else R
            ranks[b] = ranks.get(b, 0) + 1
            set_rank(model, b)
            ids, att, pb, pt, seg, gold = collate([tr[i] for i in ch], pad)
            z = model(ids, att, pb, pt)
            loss = -(gold * torch.cat(seg_softmax(z, seg))).sum() / len(seg)
            for p in trainable:
                p.grad = None
            loss.backward()
            torch.nn.utils.clip_grad_norm_(trainable, 1.0)
            f = sched(step)
            opt.step(torch.arange(R) < b, LR * f)
            for gp in hopt.param_groups:
                gp["lr"] = LR * HEAD_LR_MULT * f
            hopt.step()
            step += 1
            if max_steps and step >= max_steps:
                break
        evals = LEVELS if nested else (R,)
        vk = {}
        for r in evals:
            set_rank(model, r)
            vk[r] = kl_mean(va, probs_at(predict(model, va, pad), 1.0))
        set_rank(model, R)
        v = float(np.mean(list(vk.values())))
        print(f"  epoch {ep} val_kl {v:.4f} steps {step} {time.strftime('%H:%M:%S')}", flush=True)
        log.append({"epoch": ep, "val_kl": v, **({f"val_kl_r{r}": vk[r] for r in evals} if nested else {})})
        if v < best[0]:
            best = (v, ep)
            best_st = {k: t.detach().clone() for k, t in model.state_dict().items()}
        if max_steps and step >= max_steps:
            break
    model.load_state_dict(best_st)
    return {"best_epoch": best[1], "log": log, "steps": step, "rank_steps": ranks if nested else None}


def adapter_at(model, r):
    """A plain rank-r adapter state (adapter-library key layout) from the first r components."""
    st = {}
    for n, g in model.lora.items():
        st[f"{n}.A"] = g.A.detach()[:r].clone()
        st[f"{n}.B"] = g.B.detach()[:, :r].clone()
    st.update({f"head.{k}": v.detach().clone() for k, v in model.head.state_dict().items()})
    return st


def prefix_of(st, r):
    """The first r components of a stored rank-R adapter, head unchanged."""
    return {k: (v[:r].clone() if k.endswith(".A") else v[:, :r].clone() if k.endswith(".B") else v) for k, v in st.items()}


def svd_truncate(st, r):
    """Sky Labeler's truncateRank on one spike: each module's delta B A SCALE reduced to rank r by SVD, head kept."""
    out = {}
    for k in st:
        if k.endswith(".A"):
            n = k[:-2]
            d = (st[f"{n}.B"] @ st[f"{n}.A"]) * SCALE
            U, S, Vh = torch.linalg.svd(d, full_matrices=False)
            s = S[:r].sqrt() / math.sqrt(SCALE)
            out[f"{n}.B"] = U[:, :r] * s
            out[f"{n}.A"] = s[:, None] * Vh[:r]
        elif k.startswith("head."):
            out[k] = st[k]
    return out


def load_at(model, st, r):
    """Load a rank-r adapter into the rank-R gated model: components past r zeroed, gate set to r."""
    for n, g in model.lora.items():
        g.A.data.zero_()
        g.B.data.zero_()
        g.A.data[:r] = st[f"{n}.A"]
        g.B.data[:, :r] = st[f"{n}.B"]
    model.head.load_state_dict({k[5:]: v for k, v in st.items() if k.startswith("head.")})
    set_rank(model, r)


def score(t, data, logits):
    names = [o for o, _ in opts(t)]
    if t["type"] == "noul":
        y = np.array([e["answer"][0] == "true" for e in data])
        pz = np.array([float(np.exp(z[0] - np.logaddexp(z[0], z[1]))) for z in logits])
        pos, neg = pz[y], pz[~y]
        auc = float(np.mean([(p > n) + 0.5 * (p == n) for p in pos for n in neg]))
        acc = float(np.mean((pz >= 0.5) == y))
        return {"metric": "auc", "value": auc, "acc": acc, "said_yes": int((pz >= 0.5).sum()), "n_yes": int(y.sum())}
    hits = [(names[int(np.argmax(z))] in e["answer"]) if t.get("multi") else names[int(np.argmax(z))] == e["answer"][0]
            for e, z in zip(data, logits)]
    return {"metric": "acc", "value": float(np.mean(hits))}


# ---------------------------------------------------------------- data (sky-labeler-starters/run/train.py)

def opts(t):
    return list(t["criteria"].items()) if t["type"] == "choice" else [("true", t["criteria"]["true"]), ("false", t["criteria"]["false"])]


def answer_set(a):
    return a if isinstance(a, list) else [a]


def gold_vec(t, a):
    names, s = [o for o, _ in opts(t)], answer_set(a)
    return [1.0 / len(s) if o in s else 0.0 for o in names]


def split_of(uri):
    h = int(hashlib.sha256(uri.encode()).hexdigest()[:8], 16) % 100
    return "test" if h < 20 else "val" if h < 30 else "train"


def load_data(label, tok, smoke=False):
    templates = json.loads((STARTERS / "data" / "templates.json").read_text())
    t = next(x for x in templates if x["id"] == label)
    posts = {p["id"]: p for p in map(json.loads, (STARTERS / "data" / "posts.jsonl").read_text().splitlines())}
    labels = [r for r in map(json.loads, (STARTERS / "data" / "labels.jsonl").read_text().splitlines()) if r["id"] in posts]
    if smoke:
        labels = labels[:60]
    q = f"{t['type']}: {t['instructions']}"
    data = {"train": [], "val": [], "test": []}
    for r in labels:
        e = {"id": r["id"], "type": t["type"], "question": q, "options": opts(t), "state": posts[r["id"]]["state"],
             "gold": gold_vec(t, r["labels"][t["id"]]), "answer": answer_set(r["labels"][t["id"]])}
        e["ids"], e["pos"] = tok.build(e)
        data[split_of(r["id"])].append(e)
    tr, rep = data["train"], 1
    if t["type"] == "noul":   # the starters' oversampling: yes posts repeated to about a third of training
        pos = [e for e in tr if e["answer"][0] == "true"]
        k = max(0, round((len(tr) - len(pos)) / (2 * max(1, len(pos)))) - 1)
        tr, rep = tr + pos * k, k + 1
    return t, tr, data["val"], data["test"], rep


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", required=True)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--arms", default="nested,sep2,sep8,sep16")
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--ref-check", type=int, default=24, help="test posts re-scored through LoraRef per packed spike")
    ap.add_argument("--tag", default="", help="suffix for the results file, so concurrent runs of one label do not overwrite")
    ap.add_argument("--smoke", action="store_true")
    a = ap.parse_args()
    if a.threads:
        torch.set_num_threads(a.threads)
    man, wb = json.loads((BASE31 / "manifest.json").read_text()), (BASE31 / "weights.bin").read_bytes()
    tok = Enc(BASE31 / "tokenizer.json")
    pad = tok.tok.token_to_id("[PAD]")
    t, tr, va, te, rep = load_data(a.label, tok, a.smoke)
    ref = LoraRef(man, wb)
    res_dir = HERE / ("out/smoke" if a.smoke else "results")
    res_dir.mkdir(parents=True, exist_ok=True)
    out_f = res_dir / f"{a.label}-s{a.seed}{a.tag}.json"
    res = json.loads(out_f.read_text()) if out_f.exists() else {"label": a.label, "seed": a.seed, "arms": {}}
    res.update({"n_train": len(tr), "n_val": len(va), "n_test": len(te), "yes_repeat": rep, "epochs": a.epochs})
    max_steps = 3 if a.smoke else 0
    eps = 2 if a.smoke else a.epochs

    def record(name, st, r, model, t0, info):
        load_at(model, st, r)
        lg = predict(model, te, pad)
        sc = score(t, te, lg)
        part, sb = pack_spike(st, len(man["layers"]))
        ref.use(part, sb)
        gap = 0.0
        for e, z in list(zip(te, lg))[: a.ref_check]:
            start = e["ids"].index(tok.sep, e["pos"][-1]) + 1
            zr, _ = ref.run(e["ids"], e["pos"], (start, len(e["ids"]) - 1))
            gap = max(gap, float(np.abs(zr - z).max()))
        res["arms"][name] = {**sc, "rank": r, "spike_bytes": len(sb),
                             "lora_bytes_fp16": sum(v.numel() * 2 for k, v in st.items() if not k.startswith("head.")),
                             "ref_gap": gap, "sec": round(time.time() - t0, 1), **(info or {})}
        print(f"[{a.label} s{a.seed}] {name}: {sc['metric']} {sc['value']:.4f}  bytes {len(sb)}  ref gap {gap:.4f}", flush=True)

    for arm in a.arms.split(","):
        t0 = time.time()
        torch.manual_seed(a.seed)
        R = 16 if arm == "nested" else int(arm[3:])
        model = add_lora(Decider(man, wb), R)
        info = train(model, tr, va, eps, a.seed, pad, nested=(arm == "nested"), max_steps=max_steps)
        st_full = adapter_at(model, R)   # snapshot first: record() loads each prefix into the model
        (res_dir / "adapters").mkdir(exist_ok=True)
        torch.save(st_full, res_dir / "adapters" / f"{a.label}-s{a.seed}-{arm}.pt")
        if arm == "nested":
            for r in LEVELS:
                record(f"nested-r{r}", prefix_of(st_full, r), r, model, t0, {"best_epoch": info["best_epoch"],
                       "steps": info["steps"], "rank_steps": info["rank_steps"], "log": info["log"]})
        else:
            record(f"sep-r{R}", st_full, R, model, t0, {"best_epoch": info["best_epoch"], "steps": info["steps"], "log": info["log"]})
            if R == 16:
                for r in (1, 2, 4, 8):
                    record(f"svd16-r{r}", svd_truncate(st_full, r), r, model, t0, {})
        out_f.write_text(json.dumps(res, indent=1) + "\n")
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
