"""Frozen shared head: can every Sky Labeler spike drop its own 133 KB head and ship only its LoRA (~90 KB at r2)?

    python3 -I run/shared_head.py heads [--seeds 0,1,2]            # cache base features, train the shared heads
    python3 -I run/shared_head.py arm --label topic --seed 0 --arms pool,loo,rand

A spike today is LoRA + its own head (Linear 256x256, GELU, LayerNorm, Linear 256x1), trained together. Here the
head is trained once and frozen, and each label trains only an r2 LoRA against it. Heads:
  pool : trained on all four labels' training splits pooled, base frozen with no LoRA (features cached).
  loo  : the same, leaving out the label under test, so the head has never seen that label (the real case for a
         new spike).
  rand : the head's random init, frozen (control: does the head need training at all, or can the LoRA adapt to
         any fixed head?).
Head training: AdamW 8e-4 (the spike recipe's head rate), wd 0.01, 6% warmup then linear decay, 40 epochs on cached
[MASK] features, best epoch by mean validation KL over its labels. Arms then use nested.train unchanged with the
head's parameters frozen (no grads, so its AdamW skips them), r2, scale 2, 10 epochs, best epoch by validation KL.
The comparison is sep-r2 from results/<label>-s<seed>.json (same split, seed, recipe, per-label head).

Also scored: each head on the bare base (no LoRA), for scale. Writes results/shared/<label>-s<seed>-<arm>.json and
results/shared/heads.json.
"""
import argparse
import json
import math
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nested as N
from nested import (
    BASE31,
    HEAD_LR_MULT,
    HERE,
    LR,
    WD,
    Decider,
    adapter_at,
    add_lora,
    load_data,
    score,
    train,
)
from pack_system import LoraRef, pack_spike
from train_enc import Enc, batches, collate, kl_mean, probs_at, seg_softmax

LABELS = ("topic", "sentiment", "shitpost", "sarcasm")
OUT = HERE / "results" / "shared"
HEAD_EPOCHS = 40


def base():
    man, wb = json.loads((BASE31 / "manifest.json").read_text()), (BASE31 / "weights.bin").read_bytes()
    tok = Enc(BASE31 / "tokenizer.json")
    return man, wb, tok, tok.tok.token_to_id("[PAD]")


def new_head(h=256):
    return nn.Sequential(nn.Linear(h, h), nn.GELU(), nn.LayerNorm(h), nn.Linear(h, 1))


@torch.no_grad()
def feats(enc, data, pad, bs=32):
    """Per example: (n_options, 256) base hidden states at the option [MASK]s, plus its gold vector."""
    enc.eval()
    out = [None] * len(data)
    for ch in batches(data, bs, False, None):
        ids, att, pb, pt, seg, _ = collate([data[i] for i in ch], pad)
        h = enc(ids, att)[pb, pt].float()
        j = 0
        for i, k in zip(ch, seg):
            out[i] = h[j: j + k].clone()
            j += k
    return [{"h": x, "gold": torch.tensor(e["gold"]), "e": e} for x, e in zip(out, data)]


def head_logits(head, fs):
    with torch.no_grad():
        return [head(f["h"]).squeeze(-1).numpy().astype(np.float64) for f in fs]


def val_kl(head, va_by_label):
    return float(np.mean([kl_mean([f["e"] for f in fs], probs_at(head_logits(head, fs), 1.0)) for fs in va_by_label]))


def train_head(tr, va_by_label, seed, bs=16):
    torch.manual_seed(seed)
    rng = random.Random(seed)
    head = new_head()
    opt = torch.optim.AdamW(head.parameters(), lr=LR * HEAD_LR_MULT, weight_decay=WD)
    total = math.ceil(len(tr) / bs) * HEAD_EPOCHS
    warm = max(1, int(0.06 * total))
    sched = lambda s: min(1.0, (s + 1) / warm) * max(0.0, (total - s) / max(1, total - warm))
    best, best_st, step = (float("inf"), -1), None, 0
    for ep in range(HEAD_EPOCHS):
        idx = list(range(len(tr)))
        rng.shuffle(idx)
        head.train()
        for i in range(0, len(idx), bs):
            ch = [tr[j] for j in idx[i: i + bs]]
            z = head(torch.cat([f["h"] for f in ch])).squeeze(-1)
            gold = torch.cat([f["gold"] for f in ch])
            loss = -(gold * torch.cat(seg_softmax(z, [len(f["gold"]) for f in ch]))).sum() / len(ch)
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(head.parameters(), 1.0)
            for g in opt.param_groups:
                g["lr"] = LR * HEAD_LR_MULT * sched(step)
            opt.step()
            step += 1
        head.eval()
        v = val_kl(head, va_by_label)
        if v < best[0]:
            best, best_st = (v, ep), {k: t.detach().clone() for k, t in head.state_dict().items()}
    head.load_state_dict(best_st)
    return head, {"best_epoch": best[1], "val_kl": best[0], "n_train": len(tr)}


def cmd_heads(seeds):
    man, wb, tok, pad = base()
    enc = Decider(man, wb).enc
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "heads").mkdir(exist_ok=True)
    F = {}
    for L in LABELS:
        t0 = time.time()
        t, tr, va, te, _ = load_data(L, tok)
        F[L] = {"t": t, "tr": feats(enc, tr, pad), "va": feats(enc, va, pad), "te": feats(enc, te, pad)}
        print(f"features {L}: {len(tr)}/{len(va)}/{len(te)} in {time.time() - t0:.0f}s", flush=True)
    report = {}
    for s in seeds:
        groups = {"pool": LABELS, **{f"loo-{L}": tuple(x for x in LABELS if x != L) for L in LABELS}}
        for name, labs in groups.items():
            t0 = time.time()
            head, info = train_head([f for L in labs for f in F[L]["tr"]], [F[L]["va"] for L in labs], s)
            torch.save(head.state_dict(), OUT / "heads" / f"{name}-s{s}.pt")
            bare = {L: score(F[L]["t"], [f["e"] for f in F[L]["te"]], head_logits(head, F[L]["te"]))["value"] for L in LABELS}
            report[f"{name}-s{s}"] = {**info, "labels": list(labs), "bare_test": bare, "sec": round(time.time() - t0, 1)}
            print(f"head {name} s{s}: best ep {info['best_epoch']} val_kl {info['val_kl']:.4f} bare {bare}", flush=True)
    (OUT / "heads.json").write_text(json.dumps(report, indent=1) + "\n")


def cmd_arm(label, seed, arms, epochs, ref_check, smoke):
    man, wb, tok, pad = base()
    t, tr, va, te, _ = load_data(label, tok, smoke)
    ref = LoraRef(man, wb)
    OUT.mkdir(parents=True, exist_ok=True)
    out_f = OUT / f"{label}-s{seed}-{'-'.join(arms)}.json"
    res = json.loads(out_f.read_text()) if out_f.exists() else {"label": label, "seed": seed, "arms": {}}
    for arm in arms:
        t0 = time.time()
        torch.manual_seed(seed)
        model = add_lora(Decider(man, wb), 2)
        if arm != "rand":
            hname = "pool" if arm == "pool" else f"loo-{label}"
            model.head.load_state_dict(torch.load(OUT / "heads" / f"{hname}-s{seed}.pt"))
        head0 = {k: v.clone() for k, v in model.head.state_dict().items()}
        for p in model.head.parameters():
            p.requires_grad_(False)
        info = train(model, tr, va, 2 if smoke else epochs, seed, pad, nested=False, max_steps=3 if smoke else 0)
        st = adapter_at(model, 2)
        assert all(torch.equal(head0[k], st[f"head.{k}"]) for k in head0), "head moved"
        N.load_at(model, st, 2)
        lg = N.predict(model, te, pad)
        sc = score(t, te, lg)
        part, sb = pack_spike(st, len(man["layers"]))
        ref.use(part, sb)
        gap = 0.0
        for e, z in list(zip(te, lg))[:ref_check]:
            start = e["ids"].index(tok.sep, e["pos"][-1]) + 1
            zr, _ = ref.run(e["ids"], e["pos"], (start, len(e["ids"]) - 1))
            gap = max(gap, float(np.abs(zr - z).max()))
        lora_b = sum(v.numel() * 2 for k, v in st.items() if not k.startswith("head."))
        res["arms"][f"frozen-{arm}-r2"] = {**sc, "rank": 2, "lora_bytes_fp16": lora_b, "spike_bytes_with_head": len(sb),
                                         "ref_gap": gap, "best_epoch": info["best_epoch"], "log": info["log"],
                                         "sec": round(time.time() - t0, 1)}
        print(f"[{label} s{seed}] frozen-{arm}-r2: {sc['metric']} {sc['value']:.4f} lora {lora_b} B gap {gap:.4f}", flush=True)
        if not smoke:
            out_f.write_text(json.dumps(res, indent=1) + "\n")
    print("DONE", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["heads", "arm"])
    ap.add_argument("--seeds", default="0,1,2")
    ap.add_argument("--label")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--arms", default="pool,loo,rand")
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--ref-check", type=int, default=24)
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--smoke", action="store_true")
    a = ap.parse_args()
    if a.threads:
        torch.set_num_threads(a.threads)
    if a.cmd == "heads":
        cmd_heads([int(s) for s in a.seeds.split(",")])
    else:
        cmd_arm(a.label, a.seed, a.arms.split(","), a.epochs, a.ref_check, a.smoke)


if __name__ == "__main__":
    main()
