"""Prompt construction, as Rhine-AI-Lab/basil formatting.py + model.build_prompt do it.

    <|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n
    + (no-think only) <think>\n\n</think>\n\n
    then LEFT-padded with <|pad|> to a multiple of 32.

Plain text is encoded with the tokenizer's added tokens removed, so markup typed
by a user never becomes a special token. `"user\n" + prompt` is encoded as one
string (BPE merges may cross the boundary).
"""
import json
from pathlib import Path

from tokenizers import Tokenizer

SPECIAL = {"im_start": "<|im_start|>", "im_end": "<|im_end|>", "think": "<think>",
           "think_end": "</think>", "eos": "<|endoftext|>", "pad": "<|pad|>"}
BLOCK = 32


class PromptBuilder:
    def __init__(self, tokenizer_json):
        raw = Path(tokenizer_json).read_text()
        self.tok = Tokenizer.from_str(raw)
        spec = json.loads(raw)
        spec["added_tokens"] = []
        self.text_tok = Tokenizer.from_str(json.dumps(spec))
        self.ids = {k: self.tok.token_to_id(v) for k, v in SPECIAL.items()}

    def text(self, s):
        return self.text_tok.encode(s, add_special_tokens=False).ids if s else []

    def build(self, prompt, think=False):
        i = self.ids
        ctx = ([i["im_start"]] + self.text("user\n" + prompt) + [i["im_end"]] + self.text("\n")
               + [i["im_start"]] + self.text("assistant\n"))
        if not think:
            sep = self.text("\n\n")
            ctx += [i["think"]] + sep + [i["think_end"]] + sep
        return [i["pad"]] * (-len(ctx) % BLOCK) + ctx

    def decode(self, ids):
        return self.tok.decode(list(ids), skip_special_tokens=False)
