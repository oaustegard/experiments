"""Write the detokenizer table and the prompt-id table the page uses.

    python3 run/vocab.py --out out/vocab.json

vocab.json: {"bpe": [token string per id, GPT-2 byte-level characters], "added": {id: content},
             "prompts": {"<doclang> [<ocr>, <table>]": [ids...], ...}, "ids": {named special ids}}
Prompts are every subset of the seven tasks in one fixed order, tokenized by the model's own tokenizer
(some task names, such as <detailed>, are plain text whose BPE merges depend on their neighbours).
"""
import argparse
import itertools
import json
from pathlib import Path

from transformers import AutoTokenizer

HF = Path("/home/user/hf")
TASKS = ["<ocr>", "<table>", "<formula>", "<picture>", "<code>", "<layout>", "<detailed>"]
ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
a = ap.parse_args()
t = json.loads((HF / "tokenizer.json").read_text())
tk = AutoTokenizer.from_pretrained(HF)
V = 133800
bpe = [""] * V
for s, i in t["model"]["vocab"].items():
    bpe[i] = s
added = {a["id"]: a["content"] for a in t["added_tokens"]}
for i in added:
    bpe[i] = ""
prompts = {}
for k in range(len(TASKS) + 1):
    for sub in itertools.combinations(TASKS, k):
        p = "<doclang>" + (" [" + ", ".join(sub) + "]" if sub else "")
        prompts[p] = tk(p, add_special_tokens=False)["input_ids"]
ids = {n: tk.convert_tokens_to_ids(n) for n in ["<|start_of_role|>", "<|end_of_role|>", "<|end_of_text|>",
                                                 "<fake_token_around_image>", "<image>", "<global-img>"]}
ids["user"] = tk("user", add_special_tokens=False)["input_ids"]
ids["assistant"] = tk("assistant", add_special_tokens=False)["input_ids"]
ids["nl"] = tk("\n", add_special_tokens=False)["input_ids"]
ids["nl2"] = tk("\n\n", add_special_tokens=False)["input_ids"]
ids["row_col"] = [[tk.convert_tokens_to_ids(f"<row_{r}_col_{c}>") for c in range(1, 17)] for r in range(1, 17)]
Path(a.out).write_text(json.dumps({"bpe": bpe, "added": added, "prompts": prompts, "ids": ids, "tasks": TASKS},
                                  ensure_ascii=False, separators=(",", ":")))
print(a.out, Path(a.out).stat().st_size)
