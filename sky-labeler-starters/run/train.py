"""Train Sky Labeler's starter spikes on the teacher's labels and write label files the extension imports.

    python3 -I run/train.py [--only topic] [--epochs 10] [--smoke]

One rank-8 LoRA spike per label, trained as adapter-library trains its spikes (run/lora.py: LoRA on Wqkv,
attn Wo, Wi and mlp Wo plus the decision head; AdamW 5e-4, warmup then linear decay; best epoch by
validation KL; one temperature fitted on validation) against the base the extension ships: stock
Ettin-17m with its matmuls rounded to codes in +-31 per output column and its token table to 4 bits
(adapter-library web/models/base31, variant t4-w8L31). The prompt is the extension's, token for token
(decider-lora-creator creator.js build() and browser-decider train_enc.Enc.build are the same layout).

Posts split by a hash of their URI: 70% train, 10% validation, 20% test. Topic answers with several
topics train as an even split between them. Test accuracy is measured through adapter-library's LoraRef,
the NumPy spec the browser engine follows, on the packed spike and the shipped base31 weights, so it is
the accuracy the extension will see. Topic counts a test post right when the top topic is one of the
teacher's; the baseline always gives the most common answer (for Topic, the topic most answers include).

Writes out/<label>.label.json (the extension's export format: the label, the teacher's answers as its
cases, and the spike), out/starters.json (the list the extension's Starter button reads) and
results/<label>.json.
"""
import argparse
import base64
import hashlib
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent.parent
EXP = HERE.parent
sys.path.insert(0, str(EXP / "adapter-library" / "run"))
import lora  # noqa: E402
from lora import TARGETS, LoRALinear, adapter_state, add_lora, stock_path, train  # noqa: E402
from pack_system import LoraRef, pack_spike  # noqa: E402
from train_enc import Decider, Enc, fit_temps, predict, probs_at  # noqa: E402

BASE31 = EXP / "adapter-library" / "web" / "models" / "base31"
DATA, OUT, RES = HERE / "data", HERE / "out", HERE / "results"


@torch.no_grad()
def fake_quant31(model):
    """lora.fake_quant with codes in +-31, the base31 variant: int8 per output column for every
    Wqkv/Wo/Wi/Wo_mlp, the token table to 4 bits in groups of 32 with an fp16 scale."""
    for _, mod in model.enc.named_modules():
        for cn, ch in mod.named_children():
            lin = ch.base if isinstance(ch, LoRALinear) else ch
            if cn in TARGETS and isinstance(lin, torch.nn.Linear):
                W = lin.weight
                sc = W.abs().amax(1, keepdim=True) / 31 + 1e-12
                lin.weight.copy_(torch.clamp(torch.round(W / sc), -31, 31) * sc)
    T = model.enc.embeddings.tok_embeddings.weight
    V, H = T.shape
    g = T.view(V, H // 32, 32)
    sc = g.abs().amax(2, keepdim=True) / 7 + 1e-12
    q = torch.clamp(torch.round(g / sc), -8, 7)
    T.copy_((q * sc.half().float()).view(V, H))
    return model


def opts(t):
    return list(t["criteria"].items()) if t["type"] == "choice" else [("true", t["criteria"]["true"]), ("false", t["criteria"]["false"])]


def answer_set(t, a):
    return a if isinstance(a, list) else [a]


def gold_vec(t, a):
    names, s = [o for o, _ in opts(t)], answer_set(t, a)
    return [1.0 / len(s) if o in s else 0.0 for o in names]


def split_of(uri):
    h = int(hashlib.sha256(uri.encode()).hexdigest()[:8], 16) % 100
    return "test" if h < 20 else "val" if h < 30 else "train"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--smoke", action="store_true", help="2 steps, 40 posts: checks the pipeline end to end")
    a = ap.parse_args()
    torch.manual_seed(0)
    templates = json.loads((DATA / "templates.json").read_text())
    posts = {p["id"]: p for p in map(json.loads, open(DATA / "posts.jsonl"))}
    labels = [r for r in map(json.loads, open(DATA / "labels.jsonl")) if r["id"] in posts]
    if a.smoke:
        labels = labels[:40]
    tok = Enc(Path(stock_path()) / "tokenizer.json")
    lora.PAD = tok.tok.token_to_id("[PAD]")
    man31, w31 = json.loads((BASE31 / "manifest.json").read_text()), (BASE31 / "weights.bin").read_bytes()
    ref = LoraRef(man31, w31)
    OUT.mkdir(exist_ok=True); RES.mkdir(exist_ok=True)
    for t in templates:
        if a.only and t["id"] != a.only:
            continue
        t0 = time.time()
        q = f"{t['type']}: {t['instructions']}"
        data = {"train": [], "val": [], "test": []}
        for r in labels:
            e = {"id": r["id"], "type": t["type"], "question": q, "options": opts(t), "state": posts[r["id"]]["state"],
                 "gold": gold_vec(t, r["labels"][t["id"]]), "answer": answer_set(t, r["labels"][t["id"]])}
            e["ids"], e["pos"] = tok.build(e)
            data[split_of(r["id"])].append(e)
        tr = data["train"]
        if t["type"] == "noul":
            # yes is rare (rage bait: 15 of 1,097), and on the plain data the spike learns to say no; repeat the
            # yes posts so they are a third of what it trains on
            pos = [e for e in tr if e["answer"][0] == "true"]
            k = max(0, round((len(tr) - len(pos)) / (2 * max(1, len(pos)))) - 1)
            tr = tr + pos * k
        model = add_lora(Decider(stock_path()))
        fake_quant31(model)
        log = train(model, "lora", tr, a.epochs, 0, bs=16, va=data["val"], max_steps=2 if a.smoke else 0)
        temps = fit_temps(data["val"], predict(model, data["val"], lora.PAD)) if data["val"] else {}
        part, sb = pack_spike(adapter_state(model), len(man31["layers"]))
        questions = {t["id"]: {"type": t["type"], "instructions": t["instructions"], "criteria": t["criteria"]}}
        sm = {**part, "temps": temps, "id": t["id"], "description": t["name"], "questions": questions, "base": "base31",
              "starter": {"teacher": "claude sonnet (claude -p)", "posts": len(labels), "epochs": a.epochs, "best_epoch": log["best_epoch"]}}
        # test through LoraRef: the packed spike on the shipped base, as the browser computes it
        ref.use(sm, sb)
        names = [o for o, _ in opts(t)]
        tz = predict(model, data["test"], lora.PAD)
        hits, dev, pyes = [], 0.0, []
        for e, z_torch in zip(data["test"], tz):
            start = e["ids"].index(tok.sep, e["pos"][-1]) + 1
            z, _ = ref.run(e["ids"], e["pos"], (start, len(e["ids"]) - 1))
            dev = max(dev, float(np.abs(z - z_torch).max()))
            if t["type"] == "noul":
                pz = np.exp(z / temps.get("noul", 1.0) - (z / temps.get("noul", 1.0)).max()); pyes.append(float(pz[0] / pz.sum()))
            hits.append(names[int(np.argmax(z))] in e["answer"] if t.get("multi") else names[int(np.argmax(z))] == e["answer"][0])
        count = {}
        for e in data["train"] + data["val"]:
            for o in (e["answer"] if t.get("multi") else e["answer"][:1]):
                count[o] = count.get(o, 0) + 1
        common = max(count, key=count.get)
        prior = float(np.mean([common in e["answer"] if t.get("multi") else common == e["answer"][0] for e in data["test"]]))
        vacc = None
        if data["val"]:
            vz = predict(model, data["val"], lora.PAD)
            vacc = float(np.mean([(names[int(np.argmax(z))] in e["answer"]) if t.get("multi") else names[int(np.argmax(z))] == e["answer"][0] for z, e in zip(vz, data["val"])]))
        ms = int((time.time() - t0) * 1000)
        stats = {"test": float(np.mean(hits)), "nTest": len(hits), "prior": prior, "val": vacc, "nTrain": len(data["train"]),
                 "nVal": len(data["val"]), "bestEpoch": log["best_epoch"], "mode": "LoRA", "starter": True, "teacher": "Sonnet", "ms": ms,
                 "at": int(time.time() * 1000)}
        extra = {}
        if t["type"] == "noul":
            y = np.array([e["answer"][0] == "true" for e in data["test"]]); pr = np.array(pyes)
            said = pr >= 0.5
            rec1 = float((said & y).sum() / max(1, y.sum())); rec0 = float((~said & ~y).sum() / max(1, (~y).sum()))
            pos_, neg_ = pr[y], pr[~y]
            auc = float(np.mean([(p > n) + 0.5 * (p == n) for p in pos_ for n in neg_])) if len(pos_) and len(neg_) else None
            extra = {"n_yes_test": int(y.sum()), "said_yes": int(said.sum()), "recall_yes": rec1, "recall_no": rec0, "balanced_acc": (rec1 + rec0) / 2, "auc": auc,
                     "train_yes_repeat": k + 1}
            print(f"[{t['id']}] yes posts in test {int(y.sum())}, said yes {int(said.sum())}, recall yes {rec1:.2f} / no {rec0:.2f}, AUC {auc}", flush=True)
        res = {**stats, **extra, "label": t["id"], "max_logit_gap_torch_vs_ref": dev, "temps": temps, "common": common, "counts": count, "log": log["log"]}
        (RES / f"{t['id']}.json").write_text(json.dumps(res, indent=1) + "\n")
        print(f"[{t['id']}] test {stats['test']:.3f} vs prior {prior:.3f} on {len(hits)}; val {vacc}; best epoch {log['best_epoch']}; "
              f"torch-vs-ref gap {dev:.4f}; {ms / 1000:.0f}s", flush=True)
        cases = []
        for split in ("train", "val", "test"):
            for e in data[split]:
                g = e["answer"][0] if len(e["answer"]) == 1 else {o: 1 for o in e["answer"]}
                c = {"id": e["id"], "state": e["state"], "gold": {t["id"]: g}, "source": "teacher"}
                if split == "test":
                    c["split"] = "test"
                cases.append(c)
        L = {"id": t["id"], "name": t["name"], "type": t["type"], "instructions": t["instructions"], "criteria": t["criteria"],
             **({"multi": True} if t.get("multi") else {}), **({"gatedBy": t["gatedBy"]} if t.get("gatedBy") else {}),
             "cases": cases, "ver": 0, "stats": stats, "newSince": 0, "nAdded": len(cases)}
        doc = {"format": "sky-labeler-label", "v": 1, "label": L, "spike": {"sm": sm, "bin": base64.b64encode(sb).decode()}}
        (OUT / f"{t['id']}.label.json").write_text(json.dumps(doc))
    write_index(templates)


def write_index(templates):
    """out/starters.json, the list the extension reads: one entry per label file, versioned by its content."""
    out = []
    for t in templates:
        f = OUT / f"{t['id']}.label.json"
        if not f.exists():
            continue
        b = f.read_bytes()
        st = json.loads(b)["label"]["stats"]
        out.append({"id": t["id"], "file": f.name, "version": hashlib.sha256(b).hexdigest()[:12], "posts": st["nTrain"] + st["nVal"] + st["nTest"],
                    "test": st["test"], "nTest": st["nTest"], "prior": st["prior"]})
    (OUT / "starters.json").write_text(json.dumps({"teacher": "claude sonnet", "labels": out}, indent=1) + "\n")


if __name__ == "__main__":
    main()
