#!/usr/bin/env python3
"""A router spike on Ettin-17m: frozen stock encoder, LoRA r8 on Wqkv/Wo/Wi, one [MASK] per option.

The layout, head and LoRA settings copy browser-decider/run/train_enc.py and adapter-library/run/lora.py, so
the adapter is a spike like the others in the library. Each turn gives five decisions: tier, effort and kind
(hindsight labels, the mean of the two judges' picks) and two that distil Jev's prompt-only read.

    python3 ettin.py [epochs=6] [seed=0] [tag=lora]     # CPU; writes out/ettin_<tag>_s<seed>.json per epoch
"""
import json, math, random, sys, time
from pathlib import Path
import numpy as np
import torch, torch.nn as nn
from tokenizers import Tokenizer
from transformers import AutoModel
from huggingface_hub import snapshot_download
from common import HERE, TIERS, EFFORTS, KINDS, load, is_test
from digest import foresight

EPOCHS = int(sys.argv[1]) if len(sys.argv) > 1 else 6
SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 0
TAG = sys.argv[3] if len(sys.argv) > 3 else "lora"
BASE = "jhu-clsp/ettin-encoder-17m"
RANK, ALPHA, TARGETS, LR, MAX_LEN, BS = 8, 16, {"Wqkv", "Wo", "Wi"}, 5e-4, 640, 16
torch.manual_seed(SEED); torch.set_num_threads(4)

Q = {
    "tier": ("choice: Which is the least capable model that would do the work this message asks for reliably and well?",
             [("haiku", "mechanical or fully specified work, or a short factual answer"),
              ("sonnet", "a bounded task with a named deliverable"),
              ("opus", "a goal the agent must work out and carry through: discovery, design, debugging"),
              ("fable", "frontier-hard: novel research, subtle correctness, a long autonomous project")]),
    "effort": ("choice: How much reasoning per step does the work this message asks for need?",
               [("low", "routine"), ("medium", "some thought"), ("high", "a design choice or a non-obvious cause"),
                ("xhigh", "derivation, subtle reasoning or hard debugging")]),
    "kind": ("choice: What will the work this message asks for turn out to be?",
             [("chat", "a reply or discussion"), ("mechanical", "steps already spelled out"),
              ("build", "make or change a named deliverable"), ("discover", "find out what to do, then do it"),
              ("research", "open-ended experiments with an uncertain outcome")]),
    "jev_tier": ("choice: Reading only the message, which model tier does it look like it needs?",
                 [(t, "") for t in TIERS]),
    "jev_effort": ("choice: Reading only the message, how much reasoning effort does it look like it needs?",
                   [("low", ""), ("high", ""), ("xhigh", "")]),
}
LEVELS = {"tier": TIERS, "effort": EFFORTS, "kind": KINDS}


def soft(t, f):
    lv = LEVELS[f]
    g = np.zeros(len(lv))
    for who in ("opus", "sonnet"):
        if t.get(who):
            g[lv.index(t[who][f])] += 1
    return (g / g.sum()).tolist()


def examples(turns):
    ex = []
    for t in turns:
        state = foresight(t, head=1200, tail=300)
        for q, (text, opts) in Q.items():
            if q.startswith("jev_"):
                p = t["jev"][q[4:]]
                g = [p[o] for o, _ in opts]
                g = [v / (sum(g) or 1) for v in g]
            else:
                g = soft(t, q)
            ex.append({"id": t["id"], "q": q, "question": text, "options": opts, "state": state, "gold": g})
    return ex


class Enc:
    def __init__(self, path):
        self.tok = Tokenizer.from_file(str(Path(path) / "tokenizer.json"))
        self.tok.no_truncation(); self.tok.no_padding()
        self.cls, self.sep, self.mask, self.pad = (self.tok.token_to_id(t) for t in ("[CLS]", "[SEP]", "[MASK]", "[PAD]"))

    def ids(self, s):
        return self.tok.encode(s, add_special_tokens=False).ids

    def build(self, e):
        ids = [self.cls] + self.ids(e["question"]) + [self.sep]
        pos = []
        for name, desc in e["options"]:
            pos.append(len(ids))
            ids += [self.mask] + self.ids(f" {name}: {desc}" if desc else f" {name}")
        ids.append(self.sep)
        ids += self.ids(e["state"])[: MAX_LEN - len(ids) - 1] + [self.sep]
        return ids, pos


class Decider(nn.Module):
    def __init__(self, path):
        super().__init__()
        self.enc = AutoModel.from_pretrained(str(path), attn_implementation="sdpa")
        h = self.enc.config.hidden_size
        self.head = nn.Sequential(nn.Linear(h, h), nn.GELU(), nn.LayerNorm(h), nn.Linear(h, 1))

    def forward(self, ids, att, pb, pt):
        hs = self.enc(input_ids=ids, attention_mask=att).last_hidden_state
        return self.head(hs[pb, pt]).squeeze(-1)


class LoRALinear(nn.Module):
    def __init__(self, base):
        super().__init__()
        self.base, self.scale = base, ALPHA / RANK
        self.A = nn.Parameter(torch.empty(RANK, base.in_features)); self.B = nn.Parameter(torch.zeros(base.out_features, RANK))
        nn.init.kaiming_uniform_(self.A, a=math.sqrt(5))

    def forward(self, x):
        return self.base(x) + (x @ self.A.T @ self.B.T) * self.scale


def add_lora(model):
    for p in model.enc.parameters():
        p.requires_grad_(False)
    for _, mod in list(model.enc.named_modules()):
        for cn, ch in list(mod.named_children()):
            if isinstance(ch, nn.Linear) and cn in TARGETS:
                setattr(mod, cn, LoRALinear(ch))
    return model


def collate(batch, pad):
    L = max(len(b["ids"]) for b in batch)
    ids = torch.full((len(batch), L), pad, dtype=torch.long); att = torch.zeros((len(batch), L), dtype=torch.long)
    pb, pt, seg, gold = [], [], [], []
    for i, b in enumerate(batch):
        ids[i, : len(b["ids"])] = torch.tensor(b["ids"]); att[i, : len(b["ids"])] = 1
        pb += [i] * len(b["pos"]); pt += b["pos"]; seg.append(len(b["pos"])); gold += b["gold"]
    return ids, att, torch.tensor(pb), torch.tensor(pt), seg, torch.tensor(gold)


def chunks(data, bs, rng=None):
    idx = sorted(range(len(data)), key=lambda i: len(data[i]["ids"]))
    ch = [idx[i: i + bs] for i in range(0, len(idx), bs)]
    if rng:
        rng.shuffle(ch)
    return ch


@torch.no_grad()
def predict(model, data, pad):
    model.eval()
    out = [None] * len(data)
    for ch in chunks(data, 32):
        ids, att, pb, pt, seg, _ = collate([data[i] for i in ch], pad)
        z = model(ids, att, pb, pt)
        j = 0
        for i, k in zip(ch, seg):
            out[i] = torch.softmax(z[j: j + k], -1).tolist(); j += k
    return out


def main():
    path = snapshot_download(BASE, allow_patterns=["*.json", "*.bin", "*.safetensors"])
    tok = Enc(path)
    T = [t for t in load() if t.get("opus")]
    tr = [t for t in T if not is_test(t)]
    cut = sorted(t["ts"] for t in tr)[int(len(tr) * 0.8)]            # last fifth of the training period = validation
    sets = {"train": [t for t in tr if t["ts"] < cut] if TAG != "full" else tr,
            "val": [t for t in tr if t["ts"] >= cut], "test": [t for t in T if is_test(t)]}
    data = {}
    for k, v in sets.items():
        data[k] = examples(v)
        for e in data[k]:
            e["ids"], e["pos"] = tok.build(e)
    print({k: len(v) for k, v in data.items()}, "mean tokens", np.mean([len(e["ids"]) for e in data["train"]]), flush=True)
    model = add_lora(Decider(path))
    body = [p for p in model.enc.parameters() if p.requires_grad]
    print("trainable", sum(p.numel() for p in body) + sum(p.numel() for p in model.head.parameters()), flush=True)
    opt = torch.optim.AdamW([{"params": body, "lr": LR}, {"params": list(model.head.parameters()), "lr": LR * 1.6}], weight_decay=0.01)
    total = math.ceil(len(data["train"]) / BS) * EPOCHS
    warm = max(1, int(0.06 * total))
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1.0, (s + 1) / warm) * max(0.0, (total - s) / max(1, total - warm)))
    rng = random.Random(SEED)
    (HERE / "out").mkdir(exist_ok=True)
    t0 = time.time()
    for ep in range(EPOCHS):
        model.train()
        tot, nb = 0.0, 0
        for ch in chunks(data["train"], BS, rng):
            ids, att, pb, pt, seg, gold = collate([data["train"][i] for i in ch], tok.pad)
            z = model(ids, att, pb, pt)
            logp, j = [], 0
            for k in seg:
                logp.append(torch.log_softmax(z[j: j + k], -1)); j += k
            loss = -(gold * torch.cat(logp)).sum() / len(seg)
            opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0); opt.step(); sched.step()
            tot += loss.item(); nb += 1
            if nb % 25 == 0:
                print(f"ep {ep} batch {nb} loss {tot / nb:.3f} {time.time() - t0:.0f}s", flush=True)
        res = {"epoch": ep, "train_loss": tot / nb, "secs": time.time() - t0}
        for split in ("val", "test"):
            pr = predict(model, data[split], tok.pad)
            res[split] = [{"id": e["id"], "q": e["q"], "p": p} for e, p in zip(data[split], pr)]
        v = [(e, p) for e, p in zip(data["val"], predict(model, data["val"], tok.pad)) if e["q"] == "tier"]
        res["val_tier_ce"] = float(np.mean([-sum(g * math.log(max(q, 1e-9)) for g, q in zip(e["gold"], p)) for e, p in v]))
        print(f"epoch {ep} train_loss {res['train_loss']:.3f} val_tier_ce {res['val_tier_ce']:.3f} {res['secs']:.0f}s", flush=True)
        json.dump(res, open(HERE / "out" / f"ettin_{TAG}_s{SEED}_e{ep}.json", "w"))
        st = {n: p.detach() for n, p in model.named_parameters() if p.requires_grad}
        torch.save(st, HERE / "out" / f"ettin_{TAG}_s{SEED}.pt")


if __name__ == "__main__":
    main()
