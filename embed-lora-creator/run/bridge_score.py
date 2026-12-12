"""Score a web/bridge_scifact.js result fetched from the GPU Bridge.

    python3 run/bridge_score.py out/bridge/<job id> [--data scifact] [--torch [run ...]]

The directory holds result.json (the stdout of `gpu_bridge.py fetch <id> --out <dir>`) and the arrays it saved.

nDCG@10 and hit@10 of each run from the top-10 lists the browser returned, against the base model's lists
from the same job. --torch also loads each returned adapter into the PyTorch reference (run/model.py),
embeds the same corpus and queries on the CPU and reports its nDCG@10 and how many top-10 lists agree.
Writes results/bridge_<data>.json.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "run"))

ap = argparse.ArgumentParser()
ap.add_argument("dir")
ap.add_argument("--data", default="scifact")
ap.add_argument("--torch", nargs="*", help="re-score these runs' adapters in PyTorch (no names: every run)")
ap.add_argument("--out")
a = ap.parse_args()
D = Path(a.dir)
res = json.loads((D / "result.json").read_text())
val = res["outputs"]
Q = json.loads((HERE / "out" / "bridge" / a.data / "queries.bin").read_text())["test"]
docs = [json.loads(line) for line in (HERE / "out" / "bridge" / a.data / "docs.bin").read_text().splitlines()]


def arr(key):
    return np.load(val[key]["npy"])


def score(top):
    top = np.asarray(top).reshape(len(Q), 10)
    nd, hit = [], []
    for i, q in enumerate(Q):
        rel = {int(k): v for k, v in q["rel"].items()}
        dcg = sum(rel.get(int(d), 0) / np.log2(j + 2) for j, d in enumerate(top[i]))
        ideal = sum(r / np.log2(j + 2) for j, r in enumerate(sorted(rel.values(), reverse=True)[:10]))
        nd.append(dcg / ideal if ideal else 0.0)
        hit.append(float(any(int(d) in rel for d in top[i])))
    return np.array(nd), np.array(hit)


def boot(d, n=10000, seed=0):
    r = np.random.default_rng(seed)
    m = d[r.integers(0, len(d), (n, len(d)))].mean(1)
    return [round(float(x), 4) for x in np.percentile(m, [2.5, 97.5])]


b_nd, b_hit = score(arr("top_base"))
out = {"job": D.name, "data": a.data, "device": res.get("device"), "ua": res.get("ua"), "sha": val.get("sha"), "n_docs": val["n_docs"],
       "model": val["model"], "setup": val.get("setup"), "embedBaseMs": val.get("embedBaseMs"),
       "base": {"ndcg@10": round(float(b_nd.mean()), 4), "hit@10": round(float(b_hit.mean()), 4), "before": val["before"]}, "runs": []}
if a.torch is not None:
    import torch
    from model import QUERY_PROMPT, Package, embed, encode, load_adapter
    pkg = Package(HERE / "out" / "e17c-t4-w8L63")
    tok = pkg.tokenizer()
    dseqs = [encode(tok, d["text"]) for d in docs]
    qseqs = [encode(tok, q["query"], QUERY_PROMPT) for q in Q]
for r in val["runs"]:
    o = {"name": r["name"], "seed": r.get("seed", val["cfg"].get("seed")), "run": r["run"], "msPerStep": r.get("msPerStep"), "trainMs": r.get("trainMs"), "embedMs": r.get("embedMs"), "after": r.get("after"), "error": r.get("error")}
    if "error" not in r or not r["error"]:
        nd, hit = score(arr(f"top_{r['name']}"))
        d = nd - b_nd
        o.update({"ndcg@10": round(float(nd.mean()), 4), "hit@10": round(float(hit.mean()), 4), "delta": round(float(d.mean()), 4), "delta_ci95": boot(d),
                  "better": int((d > 1e-9).sum()), "worse": int((d < -1e-9).sum())})
        losses = arr(f"losses_{r['name']}")
        o["loss_first10"], o["loss_last10"] = round(float(losses[:10].mean()), 4), round(float(losses[-10:].mean()), 4)
        ad = arr(f"adapter_{r['name']}").astype(np.uint8).tobytes()
        o["adapter_bytes"] = len(ad)
        if a.torch is not None and (not a.torch or r["name"] in a.torch):
            p = HERE / "out" / "bridge" / f"{D.name}_{r['name']}.lora"
            p.write_bytes(ad)
            model, _ = load_adapter(p, pkg)
            with torch.no_grad():
                Dv, Qv = embed(model, dseqs), embed(model, qseqs)
            top = (Qv @ Dv.T).topk(10, dim=1).indices.numpy()
            tn, _ = score(top)
            mine = arr(f"top_{r['name']}").reshape(len(Q), 10)
            o["torch"] = {"ndcg@10": round(float(tn.mean()), 4), "same_top1": int((top[:, 0] == mine[:, 0]).sum()),
                          "mean_top10_overlap": round(float(np.mean([len(set(top[i]) & set(mine[i])) for i in range(len(Q))])), 3)}
    out["runs"].append(o)
    print(json.dumps(o))
dst = Path(a.out) if a.out else HERE / "results" / f"bridge_{a.data}.json"
dst.write_text(json.dumps(out, indent=1))
print(json.dumps(out["base"]), "->", dst)
