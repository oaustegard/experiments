"""Does a skimmer checkpoint still do its original job? Tool-output macro AUC on tool-output-skimmer's two test sets.

    python3 run/eval_tool.py NAME=PATH/best.pt [NAME=PATH ...]
    POOL=max python3 run/eval_tool.py NAME=PATH ...      # line score = max token logit instead of the trained mean

helium_test: 400 OpenHands outputs from held-out repositories, Gemini 4 Helium labels (in-domain for the skimmer).
cc150: 150 Claude Code outputs by other models, labels from both folds (out of domain; no arm here trains on them).
Same windowing (512 tokens) and metric code (tool-output-skimmer/run/common.py evaluate) as the original experiment.
Merges into results/tool_retention.json.
"""
import json, sys
from pathlib import Path
import torch

HERE = Path(__file__).resolve().parents[1]
T = HERE.parent / "tool-output-skimmer"
sys.path.insert(0, str(T / "run"))
from transformers import AutoTokenizer
from common import load, evaluate
from train import Skimmer, score

torch.set_num_threads(4)
import os
if os.environ.get("POOL") == "max":
    sys.path.insert(0, str(HERE / "run"))
    from score import set_pool
    set_pool("max")
NAME = "jhu-clsp/ettin-encoder-17m"
tok = AutoTokenizer.from_pretrained(NAME)


def labelled(data, label_files):
    S = {s["id"]: s for d in data for s in load(T / d)}
    out = []
    for lf in label_files:
        for r in load(T / lf):
            s = S.get(r["id"])
            if s and len(r["needed"]) == len(s["lines"]):
                out.append({**s, "y": r["needed"]})
    return out


SETS = {"helium_test": labelled(["data/rg0.jsonl.gz"], ["out/labels_helium_test.jsonl"]),
        "cc150": labelled(["data/cc150.jsonl.gz"], ["out/labels_cc_foldA.jsonl", "out/labels_cc_foldB.jsonl"])}
path = HERE / "results/tool_retention.json"
res = json.loads(path.read_text()) if path.exists() else {}
for spec in sys.argv[1:]:
    name, ck = spec.split("=", 1)
    m = Skimmer(NAME); m.load_state_dict(torch.load(ck, map_location="cpu")); m.eval()
    res[name] = {}
    for sname, S in SETS.items():
        sc = score(m, S, tok, 512, torch.device("cpu"))
        r = evaluate(S, sc)
        res[name][sname] = {k: round(float(v), 4) if isinstance(v, float) else v for k, v in r.items()}
        res[name][sname]["n"] = len(S)
        print(name, sname, res[name][sname], flush=True)
path.write_text(json.dumps(res, indent=1))
