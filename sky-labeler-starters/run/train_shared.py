"""Sky Labeler's v2 starters: one decision head shared by every label, and each starter a rank-2 LoRA alone.

    python3 -I run/train_shared.py [--only topic] [--epochs 10] [--threads 4] [--smoke]

sky-labeler-nested-rank found that a head trained on several labels and then frozen ties each label's own head,
and that rank 2 scores as well as rank 8 (Rounds 1 and 2 there). So:

1. The shared head (Linear 256x256, GELU, LayerNorm, Linear 256x1) trains on the base's [MASK] features for all
   five labels' training posts pooled, with no LoRA (sky-labeler-nested-rank run/shared_head.py's recipe: AdamW
   8e-4, wd 0.01, warmup then linear decay, 40 epochs, best epoch by mean validation KL over the labels). It is
   written once as out/v2/sky-head-v1.json + .bin (the head part of a packed spike) and never changed: a label
   trained against it scores only with it. A new head gets a new id.
2. Each label trains a fresh rank-2 LoRA against the frozen head (nested.py's train: AdamW 5e-4, wd 0.01,
   10 epochs, best epoch by validation KL), with the yes posts of a yes/no label repeated as in v1.
3. The packed LoRA (89,600 bytes) is written without the head, naming it in sm.sharedHead. Test accuracy is
   measured through adapter-library's LoraRef on the LoRA with the head attached, as the browser computes it.

The base is sky-labeler-nested-rank's torch rebuild of the shipped base31 (huggingface.co is refused from the
container this ran in, and the rebuild matches browser-decider's NumPy reference within 0.00007).

Writes out/v2/<label>.label.json (the extension's label format, v 2: the spike has no head and names it),
out/v2/starters.json (the list Sky Labeler 0.5 reads) and results/v2/<label>.json. out/starters.json and the
v1 label files are left as they were, for installs of 0.4.
"""
import argparse
import base64
import hashlib
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent.parent
EXP = HERE.parent
sys.path.insert(0, str(EXP / "sky-labeler-nested-rank" / "run"))
import nested as N  # noqa: E402
import shared_head as SH  # noqa: E402
from pack_system import LoraRef, Packer  # noqa: E402
from train_enc import fit_temps  # noqa: E402

DATA, OUT, RES = HERE / "data", HERE / "out" / "v2", HERE / "results" / "v2"
HEAD_ID = "sky-head-v1"
RANK = 2
MODS = [("attn.Wqkv", "Wqkv"), ("attn.Wo", "Wo"), ("mlp.Wi", "Wi"), ("mlp.Wo", "Wo_mlp")]


def pack_lora(st, n_layers):
    """pack_system.pack_spike without the head: B carries the scale (2), f16 records, 4-byte aligned."""
    P = Packer()
    layers = []
    for i in range(n_layers):
        L = {}
        for mod, key in MODS:
            A = st[f"layers.{i}.{mod}.A"].float().numpy()
            B = st[f"layers.{i}.{mod}.B"].float().numpy() * N.SCALE
            L[key] = {"A": P.add(A, np.float16), "B": P.add(B, np.float16), "r": A.shape[0], "K": A.shape[1], "N": B.shape[0]}
        layers.append(L)
    return {"layers": layers}, P.bytes()


def pack_head(head):
    P = Packer()
    h = {k: v.detach().float().numpy() for k, v in head.state_dict().items()}
    rec = {"w0": P.add(h["0.weight"], np.float16), "b0": P.add(h["0.bias"], np.float16),
           "ln_w": P.add(h["2.weight"], np.float16), "ln_b": P.add(h["2.bias"], np.float16),
           "w1": P.add(h["3.weight"].reshape(-1), np.float16), "b1": float(h["3.bias"][0])}
    return rec, P.bytes()


def with_head(part, lb, hrec, hb):
    """creator.js withHead: the head's records appended after the LoRA's, 4-byte aligned."""
    base = len(lb) + (-len(lb)) % 4
    head = {k: ({**r, "offset": r["offset"] + base} if isinstance(r, dict) else r) for k, r in hrec.items()}
    return {**part, "head": head}, lb + b"\0" * (base - len(lb)) + hb


def head_from_file(hrec, hb):
    """The packed (f16) head back as a torch module, so training uses exactly the weights the browser has."""
    t = lambda r: torch.from_numpy(np.frombuffer(hb, dtype=np.float16, count=r["length"] // 2, offset=r["offset"])
                                   .reshape(r["dims"]).astype(np.float32))
    head = SH.new_head()
    head.load_state_dict({"0.weight": t(hrec["w0"]), "0.bias": t(hrec["b0"]), "2.weight": t(hrec["ln_w"]),
                          "2.bias": t(hrec["ln_b"]), "3.weight": t(hrec["w1"]).reshape(1, -1),
                          "3.bias": torch.tensor([hrec["b1"]], dtype=torch.float32)})
    return head


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--smoke", action="store_true", help="60 posts, 3 steps: checks the pipeline end to end")
    a = ap.parse_args()
    if a.threads:
        torch.set_num_threads(a.threads)
    templates = json.loads((DATA / "templates.json").read_text())
    ids = [t["id"] for t in templates]
    man, wb, tok, pad = SH.base()
    out, res_dir = (HERE / "out" / "smoke", HERE / "results" / "smoke") if a.smoke else (OUT, RES)
    out.mkdir(parents=True, exist_ok=True)
    res_dir.mkdir(parents=True, exist_ok=True)
    data = {L: N.load_data(L, tok, a.smoke) for L in ids}       # (t, train with yes repeats, val, test, repeat)
    n_posts = len({e["id"] for L in ids for part in data[L][1:4] for e in part})

    # 1. the shared head, once
    hj, hbin = out / f"{HEAD_ID}.json", out / f"{HEAD_ID}.bin"
    if not hj.exists():
        t0 = time.time()
        enc = N.Decider(man, wb).enc
        F = {L: {"tr": SH.feats(enc, data[L][1], pad), "va": SH.feats(enc, data[L][2], pad), "te": SH.feats(enc, data[L][3], pad)} for L in ids}
        SH.HEAD_EPOCHS = 2 if a.smoke else SH.HEAD_EPOCHS
        head, info = SH.train_head([f for L in ids for f in F[L]["tr"]], [F[L]["va"] for L in ids], 0)
        bare = {L: N.score(data[L][0], [f["e"] for f in F[L]["te"]], SH.head_logits(head, F[L]["te"])) for L in ids}
        hrec, hb = pack_head(head)
        hj.write_text(json.dumps({"id": HEAD_ID, "head": hrec, "base": "base31", "labels": ids, "posts": n_posts,
                                  "teacher": "claude sonnet (claude -p)", "best_epoch": info["best_epoch"], "val_kl": info["val_kl"],
                                  "bare_test": {L: bare[L]["value"] for L in ids}}, indent=1) + "\n")
        hbin.write_bytes(hb)
        print(f"head {HEAD_ID}: best epoch {info['best_epoch']} val_kl {info['val_kl']:.4f} bare {[(L, round(bare[L]['value'], 3)) for L in ids]} "
              f"{time.time() - t0:.0f}s", flush=True)
    hmeta = json.loads(hj.read_text())
    hrec, hb = hmeta["head"], hbin.read_bytes()
    ref = LoraRef(man, wb)

    # 2. a rank-2 LoRA per label against the frozen head
    for t in templates:
        L = t["id"]
        if a.only and L != a.only:
            continue
        t0 = time.time()
        _, tr, va, te, rep = data[L]
        torch.manual_seed(0)
        model = N.add_lora(N.Decider(man, wb), RANK)
        model.head = head_from_file(hrec, hb)
        for p in model.head.parameters():
            p.requires_grad_(False)
        h0 = {k: v.clone() for k, v in model.head.state_dict().items()}
        info = N.train(model, tr, va, 2 if a.smoke else a.epochs, 0, pad, nested=False, max_steps=3 if a.smoke else 0)
        assert all(torch.equal(h0[k], v) for k, v in model.head.state_dict().items()), "head moved"
        st = N.adapter_at(model, RANK)
        temps = fit_temps(va, N.predict(model, va, pad)) if va else {}
        part, lb = pack_lora(st, len(man["layers"]))
        questions = {L: {"type": t["type"], "instructions": t["instructions"], "criteria": t["criteria"]}}
        sm = {**part, "sharedHead": HEAD_ID, "temps": temps, "id": L, "description": t["name"], "questions": questions, "base": "base31",
              "starter": {"teacher": "claude sonnet (claude -p)", "posts": n_posts, "epochs": a.epochs, "best_epoch": info["best_epoch"], "rank": RANK}}
        # 3. test through LoraRef, the LoRA with the head attached
        full_sm, full_b = with_head(sm, lb, hrec, hb)
        ref.use(full_sm, full_b)
        names = [o for o, _ in N.opts(t)]
        tz = N.predict(model, te, pad)
        zs, dev = [], 0.0
        for e, z_t in zip(te, tz):
            start = e["ids"].index(tok.sep, e["pos"][-1]) + 1
            z, _ = ref.run(e["ids"], e["pos"], (start, len(e["ids"]) - 1))
            dev = max(dev, float(np.abs(z - z_t).max()))
            zs.append(np.asarray(z, dtype=np.float64))
        sc = N.score(t, te, zs)
        hits = [(names[int(np.argmax(z))] in e["answer"]) if t.get("multi") else names[int(np.argmax(z))] == e["answer"][0] for e, z in zip(te, zs)]
        count = {}
        for e in {x["id"]: x for x in tr + va}.values():
            for o in (e["answer"] if t.get("multi") else e["answer"][:1]):
                count[o] = count.get(o, 0) + 1
        common = max(count, key=count.get)
        prior = float(np.mean([common in e["answer"] if t.get("multi") else common == e["answer"][0] for e in te]))
        vz = N.predict(model, va, pad)
        vacc = float(np.mean([(names[int(np.argmax(z))] in e["answer"]) if t.get("multi") else names[int(np.argmax(z))] == e["answer"][0] for z, e in zip(vz, va)])) if va else None
        n_tr = len({e["id"] for e in tr})
        ms = int((time.time() - t0) * 1000)
        stats = {"test": float(np.mean(hits)), "nTest": len(hits), "prior": prior, "val": vacc, "nTrain": n_tr, "nVal": len(va),
                 "bestEpoch": info["best_epoch"], "mode": "LoRA r2, shared head", "starter": True, "teacher": "Sonnet", "ms": ms, "at": int(time.time() * 1000)}
        r = {**stats, "label": L, "metric": sc["metric"], "value": sc["value"], **({"auc": sc["value"], "said_yes": sc["said_yes"], "n_yes_test": sc["n_yes"]} if t["type"] == "noul" else {}),
             "lora_bytes": len(lb), "max_logit_gap_torch_vs_ref": dev, "temps": temps, "common": common, "counts": count, "yes_repeat": rep, "log": info["log"]}
        (res_dir / f"{L}.json").write_text(json.dumps(r, indent=1) + "\n")
        print(f"[{L}] test {stats['test']:.3f} vs prior {prior:.3f} on {len(hits)} ({sc['metric']} {sc['value']:.3f}); val {vacc}; "
              f"best epoch {info['best_epoch']}; lora {len(lb)} B; torch-vs-ref gap {dev:.4f}; {ms / 1000:.0f}s", flush=True)
        cases = []
        for split, part_ in (("train", tr), ("val", va), ("test", te)):
            for e in {x["id"]: x for x in part_}.values():
                g = e["answer"][0] if len(e["answer"]) == 1 else {o: 1 for o in e["answer"]}
                c = {"id": e["id"], "state": e["state"], "gold": {L: g}, "source": "teacher"}
                if split == "test":
                    c["split"] = "test"
                cases.append(c)
        lab = {"id": L, "name": t["name"], "type": t["type"], "instructions": t["instructions"], "criteria": t["criteria"],
               **({"multi": True} if t.get("multi") else {}), **({"gatedBy": t["gatedBy"]} if t.get("gatedBy") else {}),
               "cases": cases, "ver": 0, "stats": stats, "newSince": 0, "nAdded": len(cases)}
        doc = {"format": "sky-labeler-label", "v": 2, "label": lab, "spike": {"sm": sm, "bin": base64.b64encode(lb).decode()}}
        (out / f"{L}.label.json").write_text(json.dumps(doc))
    write_index(templates, out, hmeta)


def write_index(templates, out, hmeta):
    """out/v2/starters.json: the head, then one entry per label file, versioned by its content."""
    labs = []
    for t in templates:
        f = out / f"{t['id']}.label.json"
        if not f.exists():
            continue
        b = f.read_bytes()
        st = json.loads(b)["label"]["stats"]
        labs.append({"id": t["id"], "file": f.name, "version": hashlib.sha256(b).hexdigest()[:12], "posts": st["nTrain"] + st["nVal"] + st["nTest"],
                     "test": st["test"], "nTest": st["nTest"], "prior": st["prior"]})
    hb = (out / f"{HEAD_ID}.bin").read_bytes()
    head = {"id": hmeta["id"], "json": f"{HEAD_ID}.json", "bin": f"{HEAD_ID}.bin", "sha256": hashlib.sha256(hb).hexdigest()}
    (out / "starters.json").write_text(json.dumps({"teacher": "claude sonnet", "head": head, "labels": labs}, indent=1) + "\n")


if __name__ == "__main__":
    main()
