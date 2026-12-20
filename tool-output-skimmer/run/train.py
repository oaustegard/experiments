"""Fine-tune an Ettin encoder as a line skimmer: [CLS] query [SEP] line\\n line\\n ... [SEP].

Each token gets a logit from one linear layer; a line's score is the mean of its
tokens' logits; loss is class-balanced BCE per line. Outputs longer than the
window are cut into windows of whole lines, each repeating the query.

    python3 run/train.py --data data/X.jsonl.gz [--labels L.jsonl] --model jhu-clsp/ettin-encoder-17m \
        --steps 1000 --out out/run1   # writes metrics.json and test_scores.jsonl.gz
"""
import argparse, gzip, json, math, random, sys, time
from pathlib import Path
import numpy as np, torch
from transformers import AutoModel, AutoTokenizer
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load, evaluate

Q_MAX, LINE_MAX = 128, 48
AMP = False


def windows(s, tok, max_len):
    q = tok(s["query"], add_special_tokens=False)["input_ids"][-Q_MAX:]
    nl = tok("\n", add_special_tokens=False)["input_ids"]
    head = [tok.cls_token_id] + q + [tok.sep_token_id]
    budget = max_len - len(head) - 1
    enc = tok(s["lines"], add_special_tokens=False)["input_ids"]
    out, cur, spans, idx = [], [], [], []
    for i, ids in enumerate(enc):
        ids = ids[:LINE_MAX] + nl
        if cur and len(cur) + len(ids) > budget:
            out.append((head + cur + [tok.sep_token_id], spans, idx)); cur, spans, idx = [], [], []
        st = len(head) + len(cur)
        cur += ids; spans.append((st, st + len(ids))); idx.append(i)
    if cur:
        out.append((head + cur + [tok.sep_token_id], spans, idx))
    return out


class Skimmer(torch.nn.Module):
    def __init__(self, name):
        super().__init__()
        self.enc = AutoModel.from_pretrained(name)
        self.head = torch.nn.Linear(self.enc.config.hidden_size, 1)

    def forward(self, ids, mask):
        h = self.enc(input_ids=ids, attention_mask=mask).last_hidden_state
        return self.head(h).squeeze(-1)


def batchify(items, pad, dev):
    L = max(len(x[0]) for x in items)
    ids = torch.full((len(items), L), pad); mask = torch.zeros((len(items), L), dtype=torch.long)
    for b, (x, *_rest) in enumerate(items):
        ids[b, :len(x)] = torch.tensor(x); mask[b, :len(x)] = 1
    return ids.to(dev), mask.to(dev)


def line_logits(tok_logits, items):
    out = []
    for b, (_, spans, idx, *_r) in enumerate(items):
        out.append(torch.stack([tok_logits[b, a:e].mean() for a, e in spans]))
    return out


@torch.no_grad()
def score(model, S, tok, max_len, dev, bs=16):
    model.eval()
    W = [(w, k) for k, s in enumerate(S) for w in windows(s, tok, max_len)]
    W.sort(key=lambda x: len(x[0][0]))
    res = [np.zeros(len(s["lines"])) for s in S]
    for i in range(0, len(W), bs):
        chunk = W[i:i + bs]; items = [w for w, _ in chunk]
        ids, mask = batchify(items, tok.pad_token_id, dev)
        with torch.autocast(dev.type, dtype=torch.bfloat16, enabled=AMP):
            tl = model(ids, mask).float()
        for (w, k), ll in zip(chunk, line_logits(tl, items)):
            res[k][w[2]] = ll.cpu().numpy()
    model.train()
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--train-labels", required=True, help="comma-separated label files (or 'silver:IDS.txt')")
    ap.add_argument("--val-labels", required=True); ap.add_argument("--test-labels", required=True)
    ap.add_argument("--val-n", type=int, default=200)
    ap.add_argument("--model", default="jhu-clsp/ettin-encoder-17m")
    ap.add_argument("--max-len", type=int, default=1024); ap.add_argument("--bs", type=int, default=8)
    ap.add_argument("--steps", type=int, default=1000); ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--eval-every", type=int, default=250); ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--max-train", type=int, default=0); ap.add_argument("--max-eval", type=int, default=600)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    random.seed(a.seed); np.random.seed(a.seed); torch.manual_seed(a.seed)
    dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    global AMP
    AMP = dev.type == "cuda" and torch.cuda.get_device_capability()[0] >= 8      # bf16 autocast only where it is native (not a T4)
    if dev.type == "cpu":
        torch.set_num_threads(4)
    S = {}
    for dp in a.data.split(","):                      # several data files may be merged (ids are unique across them)
        S.update({s["id"]: s for s in load(dp)})

    def labelled(spec):
        out, rep = {}, {}
        for part in spec.split(","):
            path, _, k = part.partition("@")          # "file@4" repeats that file's items 4 times
            if path.startswith("silver:"):
                for i in Path(path[7:]).read_text().split():
                    if i in S and i not in out:
                        out[i] = S[i]["silver"]; rep[i] = int(k or 1)
            else:
                for r in load(path):
                    out[r["id"]] = r["needed"]; rep[r["id"]] = int(k or 1)
        return [{**S[i], "y": y} for i, y in out.items() if i in S and len(y) == len(S[i]["lines"]) for _ in range(rep[i])]
    tr = labelled(a.train_labels)
    va = labelled(a.val_labels)[:a.val_n]
    te = labelled(a.test_labels)
    held = {s["id"] for s in va} | {s["id"] for s in te}
    tr = [s for s in tr if s["id"] not in held]
    assert not ({s["repo"] for s in tr} & {s["repo"] for s in te}), "train and test share a repository"
    if a.max_train:
        random.Random(a.seed).shuffle(tr); tr = tr[:a.max_train]
    tok = AutoTokenizer.from_pretrained(a.model)
    model = Skimmer(a.model).to(dev)
    items = [(*w, [s["y"][i] for i in w[2]]) for s in tr for w in windows(s, tok, a.max_len)]
    pos = sum(sum(x[3]) for x in items); tot = sum(len(x[3]) for x in items)
    pw = torch.tensor((tot - pos) / max(pos, 1), device=dev)
    print(f"train {len(tr)} outputs / {len(items)} windows, pos rate {pos/tot:.3f}; val {len(va)}; test {len(te)}; dev {dev}", flush=True)
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=0.01)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda t: min(1, t / 100) * max(0.0, 1 - t / a.steps))
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    log, t0, step, best = [], time.time(), 0, (-1, None)
    while step < a.steps:
        random.shuffle(items)
        for i in range(0, len(items) - a.bs + 1, a.bs):
            b = items[i:i + a.bs]
            ids, mask = batchify(b, tok.pad_token_id, dev)
            with torch.autocast(dev.type, dtype=torch.bfloat16, enabled=AMP):
                tl = model(ids, mask).float()
            ll = torch.cat(line_logits(tl, b)); y = torch.tensor([v for x in b for v in x[3]], dtype=torch.float, device=dev)
            loss = torch.nn.functional.binary_cross_entropy_with_logits(ll, y, pos_weight=pw)
            loss.backward(); torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step(); sched.step(); opt.zero_grad(); step += 1
            if step % 50 == 0:
                print(f"step {step} loss {loss.item():.4f} {time.time()-t0:.0f}s", flush=True)
            if step % a.eval_every == 0 or step == a.steps:
                m = evaluate(va, score(model, va, tok, a.max_len, dev))
                log.append({"step": step, "val": m, "secs": time.time() - t0}); print(json.dumps(log[-1]), flush=True)
                if m["macro_auc"] > best[0]:
                    best = (m["macro_auc"], step); torch.save(model.state_dict(), out / "best.pt")
            if step >= a.steps:
                break
    model.load_state_dict(torch.load(out / "best.pt"))
    sc = score(model, te, tok, a.max_len, dev)
    res = {"args": vars(a), "best_step": best[1], "log": log, "test": evaluate(te, sc), "n_test": len(te)}
    (out / "metrics.json").write_text(json.dumps(res, indent=1))
    with gzip.open(out / "test_scores.jsonl.gz", "wt") as f:
        for s, v in zip(te, sc):
            f.write(json.dumps({"id": s["id"], "scores": [round(float(x), 4) for x in v]}) + "\n")
    print(json.dumps(res["test"]))


if __name__ == "__main__":
    main()
