#!/usr/bin/env python3
"""Round 2 of the Ettin router: two ideas from jina-decision-v1 (arXiv 2612.23866).

1. A distance-aware auxiliary loss. Tier and effort are ordered, and under-calling is the costly error, so the
   loss adds lambda * ranked probability score (squared error between predicted and gold cumulative
   distributions) on ordinal questions and lambda * multiclass Brier on the rest, to the cross-entropy.
2. Weight averaging. Several runs that share the head's initial weights are trained with different data order,
   LoRA init or target modules, and their dense B.A deltas and heads are averaged (soup.py does the merge).

    python3 ettin2.py --loss ord --seed 1 --targets all --epochs 4 [--base jhu-clsp/ettin-encoder-17m]

Writes out/ettin_<tag>_e<ep>.json per epoch (the format evaluate.py reads) and out/state_<tag>.pt: the dense
delta of every adapted linear and the head's state, for soup.py.
"""
import argparse, json, math, random, sys, time
import numpy as np
import torch, torch.nn as nn
from huggingface_hub import snapshot_download

_argv, sys.argv = sys.argv, sys.argv[:1]
import ettin as E  # noqa: E402  reuses the round-1 layout, encoder, head and collation unchanged
sys.argv = _argv
from common import HERE, load, is_test  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--loss", choices=["ce", "ord"], default="ce")
ap.add_argument("--lam", type=float, default=0.85)
ap.add_argument("--seed", type=int, default=0)
ap.add_argument("--init-seed", type=int, default=0, help="shared by every run of a soup: the head starts identical")
ap.add_argument("--targets", choices=["all", "attn", "mlp"], default="all")
ap.add_argument("--epochs", type=int, default=4)
ap.add_argument("--base", default="jhu-clsp/ettin-encoder-17m")
ap.add_argument("--lr", type=float, default=5e-4)
ap.add_argument("--bs", type=int, default=16)
ap.add_argument("--threads", type=int, default=4)
ap.add_argument("--tag", default=None)
args = ap.parse_args()
torch.set_num_threads(args.threads)
SIZE = args.base.rsplit("-", 1)[-1]
TAG = args.tag or f"{SIZE}_{args.loss}_{args.targets}_s{args.seed}"
ORDINAL = {"tier", "effort", "jev_tier", "jev_effort"}
TARGETS = {"all": {"attn.Wqkv", "attn.Wo", "mlp.Wi", "mlp.Wo"}, "attn": {"attn.Wqkv", "attn.Wo"},
           "mlp": {"mlp.Wi", "mlp.Wo"}}[args.targets]


def add_lora(model):
    for p in model.enc.parameters():
        p.requires_grad_(False)
    names = []
    for mn, mod in list(model.enc.named_modules()):
        for cn, ch in list(mod.named_children()):
            qual = f"{mn.rsplit('.', 1)[-1]}.{cn}" if mn else cn
            if isinstance(ch, nn.Linear) and qual in TARGETS:
                setattr(mod, cn, E.LoRALinear(ch)); names.append(f"{mn}.{cn}")
    return names


def aux(p, g, q):
    if q in ORDINAL:
        return ((p.cumsum(-1) - g.cumsum(-1))[:-1] ** 2).sum()
    return ((p - g) ** 2).sum()


def main():
    path = snapshot_download(args.base, allow_patterns=["*.json", "*.bin", "*.safetensors"])
    tok = E.Enc(path)
    T = [t for t in load() if t.get("opus") and t.get("jev") and "tier" in t["jev"] and "effort" in t["jev"]]
    tr = [t for t in T if not is_test(t)]
    cut = sorted(t["ts"] for t in tr)[int(len(tr) * 0.8)]
    sets = {"train": [t for t in tr if t["ts"] < cut], "val": [t for t in tr if t["ts"] >= cut],
            "test": [t for t in T if is_test(t)]}
    data = {}
    for k, v in sets.items():
        data[k] = E.examples(v)
        for e in data[k]:
            e["ids"], e["pos"] = tok.build(e)
    print(TAG, {k: len(v) for k, v in data.items()}, flush=True)
    torch.manual_seed(args.init_seed)
    model = E.Decider(path)                      # head init depends on init-seed only
    torch.manual_seed(1000 + args.seed)
    names = add_lora(model)                      # LoRA A init depends on the run seed (B starts at zero)
    body = [p for p in model.enc.parameters() if p.requires_grad]
    opt = torch.optim.AdamW([{"params": body, "lr": args.lr}, {"params": list(model.head.parameters()), "lr": args.lr * 1.6}],
                            weight_decay=0.01)
    total = math.ceil(len(data["train"]) / args.bs) * args.epochs
    warm = max(1, int(0.06 * total))
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1.0, (s + 1) / warm) * max(0.0, (total - s) / max(1, total - warm)))
    rng = random.Random(args.seed)
    t0 = time.time()
    for ep in range(args.epochs):
        model.train()
        tot, nb = 0.0, 0
        for ch in E.chunks(data["train"], args.bs, rng):
            batch = [data["train"][i] for i in ch]
            ids, att, pb, pt, seg, gold = E.collate(batch, tok.pad)
            z = model(ids, att, pb, pt)
            loss, j = 0.0, 0
            for e, k in zip(batch, seg):
                lp = torch.log_softmax(z[j: j + k], -1); g = gold[j: j + k]
                loss = loss - (g * lp).sum()
                if args.loss == "ord":
                    loss = loss + args.lam * aux(lp.exp(), g, e["q"])
                j += k
            loss = loss / len(seg)
            opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0); opt.step(); sched.step()
            tot += loss.item(); nb += 1
        res = {"epoch": ep, "train_loss": tot / nb, "secs": time.time() - t0, "args": vars(args)}
        for split in ("val", "test"):
            pr = E.predict(model, data[split], tok.pad)
            res[split] = [{"id": e["id"], "q": e["q"], "p": p} for e, p in zip(data[split], pr)]
        v = [(e, x["p"]) for e, x in zip(data["val"], res["val"]) if e["q"] == "tier"]
        res["val_tier_ce"] = float(np.mean([-sum(g * math.log(max(q, 1e-9)) for g, q in zip(e["gold"], p)) for e, p in v]))
        print(f"{TAG} epoch {ep} train_loss {res['train_loss']:.3f} val_tier_ce {res['val_tier_ce']:.3f} {res['secs']:.0f}s", flush=True)
        json.dump(res, open(HERE / "out" / f"ettin_{TAG}_e{ep}.json", "w"))
    delta = {}
    for n in names:
        m = model.enc.get_submodule(n)
        delta[n] = (m.B @ m.A).detach() * m.scale
    torch.save({"delta": delta, "head": {k: v.detach().clone() for k, v in model.head.state_dict().items()},
                "args": vars(args)}, HERE / "out" / f"state_{TAG}.pt")


if __name__ == "__main__":
    main()
