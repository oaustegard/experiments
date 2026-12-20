"""Score the test outputs with a trained checkpoint at a chosen inference window length.

    python3 run/eval_model.py --ckpt out/arm5_lite1500/best.pt --max-len 512 --labels out/labels_helium_test.jsonl --out out/scores_arm5_w512.jsonl.gz
"""
import argparse, gzip, json, sys
from pathlib import Path
import torch
sys.path.insert(0, str(Path(__file__).resolve().parent))
from train import Skimmer, score
from common import load, evaluate
from transformers import AutoTokenizer

ap = argparse.ArgumentParser()
ap.add_argument("--ckpt", required=True); ap.add_argument("--model", default="jhu-clsp/ettin-encoder-17m")
ap.add_argument("--max-len", type=int, default=1024); ap.add_argument("--labels", required=True)
ap.add_argument("--data", default="data/rg0.jsonl.gz"); ap.add_argument("--out", required=True)
a = ap.parse_args()
torch.set_num_threads(4)
S = {s["id"]: s for s in load(a.data)}
T = [{**S[r["id"]], "y": r["needed"]} for r in load(a.labels) if r["id"] in S]
tok = AutoTokenizer.from_pretrained(a.model)
m = Skimmer(a.model); m.load_state_dict(torch.load(a.ckpt, map_location="cpu")); m.eval()
sc = score(m, T, tok, a.max_len, torch.device("cpu"))
with gzip.open(a.out, "wt") as f:
    for s, v in zip(T, sc):
        f.write(json.dumps({"id": s["id"], "scores": [round(float(x), 4) for x in v]}) + "\n")
print(a.max_len, json.dumps(evaluate(T, sc)))
