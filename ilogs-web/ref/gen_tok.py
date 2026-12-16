"""Write test/codec/vectors/tok_cases.json: fuzz strings and their ids from the PyPI `tokenizers` package with the
normalizer removed (gb.py:744-769), add_special_tokens=False. Run: python3 ref/gen_tok.py"""
import json
import os
import random

from tokenizers import AddedToken, Tokenizer

here = os.path.dirname(os.path.abspath(__file__))
model = os.path.join(here, "..", "model")
out_path = os.path.join(here, "..", "test", "codec", "vectors", "tok_cases.json")
N = 5000



def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


tj = json.loads(read(os.path.join(model, "tokenizer.json")))
tc = json.loads(read(os.path.join(model, "tokenizer_config.json")))
tok = Tokenizer.from_file(os.path.join(model, "tokenizer.json"))
tok.normalizer = None
# tokenizer_config's extra added tokens are matched by the HF encoder too (the reference's native.py:86)
added = [t["content"] for t in tj["added_tokens"]]
# (AutoTokenizer does the same on load: the config's ids 151665-151668 join the 22 of tokenizer.json)
extra = [t for t in tc["added_tokens_decoder"].values() if t["content"] not in added]
tok.add_tokens([AddedToken(t["content"], lstrip=t["lstrip"], rstrip=t["rstrip"], single_word=t["single_word"],
                           normalized=t["normalized"], special=t["special"]) for t in extra])
added += [t["content"] for t in extra]

rnd = random.Random(20261216)


def ranges(name):
    src = read(os.path.join(here, "..", "web", "codec", "tok_tables.js"))
    line = next(x for x in src.splitlines() if x.startswith(f"export const {name} "))
    v = [int(x) for x in line[line.index("[") + 1:line.index("]")].split(",")]
    return list(zip(v[0::2], v[1::2]))


LET, NUM, WS = ranges("LETTER"), ranges("NUMBER"), ranges("WHITESPACE")


def chr_ok(c):
    return chr(c) if not 0xD800 <= c <= 0xDFFF and c <= 0x10FFFF else "�"


def edges(rs):
    out = []
    for lo, hi in rs:
        out += [lo - 1, lo, hi, hi + 1]
    return [c for c in out if 0 <= c <= 0x10FFFF]


EDGE = edges(LET) + edges(NUM) + edges(WS)
WSCH = [chr(c) for lo, hi in WS for c in range(lo, hi + 1)]
ASCII = [chr(c) for c in range(32, 127)]
SCRIPT_DIGITS = [chr(c) for lo, hi in NUM for c in range(lo, min(hi, lo + 12) + 1)]
LETTERS = [chr(c) for lo, hi in LET[:60] for c in range(lo, min(hi, lo + 3) + 1)]
CONTR = ["'s", "'S", "'t", "'T", "'re", "'RE", "'Re", "'ve", "'VE", "'m", "'M", "'ll", "'LL", "'lL", "'d", "'D",
         "’s", "'ſ", "'ſt", "'r", "'rx", "'l", "'ll", "'e", "'", "''s", "'K"]
NEAR = ["<", "<|", "<|endoftext|", "<|endoftext|>", "<|ENDOFTEXT|>", "<|im_start|", "<tool_call", "<tool_call>",
        "</tool_call", "<tool_response>", "</tool_response>", "<think>", "</think>", "< |im_end|>", "<|im_end|",
        "<<|im_end|>>", "<|file_sep|>x<|file_sep|>", "<|fim_pad|>"] + added


def rchar(kind):
    if kind == 0:
        return rnd.choice(ASCII)
    if kind == 1:
        return rnd.choice(WSCH)
    if kind == 2:
        return chr_ok(rnd.choice(EDGE))
    if kind == 3:
        return rnd.choice(SCRIPT_DIGITS)
    if kind == 4:
        return rnd.choice(LETTERS)
    if kind == 5:
        return chr_ok(rnd.randrange(0x110000))
    return chr_ok(rnd.randrange(0x10000, 0x110000))


def gen():
    t = rnd.randrange(14)
    if t == 0:
        return "".join(rchar(rnd.randrange(7)) for _ in range(rnd.randrange(1, 40)))
    if t == 1:
        return "".join(rnd.choice(["\r", "\n", "\r\n", " ", "\t", "\u0085", " ", "a", "1", "!"]) for _ in range(rnd.randrange(1, 30)))
    if t == 2:
        return "".join(rnd.choice(WSCH + ["\r", "\n"]) for _ in range(rnd.randrange(1, 30))) + rnd.choice(["x", "", "1", "!"])
    if t == 3:
        return "".join(rnd.choice(CONTR + ["a", " ", "x ", "1"]) for _ in range(rnd.randrange(1, 12)))
    if t == 4:
        return "".join(rnd.choice(NEAR + [" ", "a", "\n", "1", "<"]) for _ in range(rnd.randrange(1, 10)))
    if t == 5:
        return "".join(rnd.choice(SCRIPT_DIGITS + ["a", " ", "."]) for _ in range(rnd.randrange(1, 25)))
    if t == 6:
        return rnd.choice(["a", " ", "\n", "!", "1", "é", "中", "\t", "="]) * rnd.randrange(1, 600)
    if t == 7:
        return "".join(chr_ok(rnd.choice(EDGE)) for _ in range(rnd.randrange(1, 8)))
    if t == 8:
        return "".join(rchar(rnd.choice([5, 6])) for _ in range(rnd.randrange(1, 30)))
    if t == 9:
        w = "".join(rnd.choice(ASCII) for _ in range(rnd.randrange(1, 15)))
        return (w + rnd.choice([" ", "\n", ""])) * rnd.randrange(1, 40)
    if t == 10:
        return " " * rnd.randrange(1, 300) + rnd.choice(["x", "\n", "", " ", "1"])
    if t == 11:
        return "".join(rnd.choice(["a", " ", "-", "_", ".", "1", "\n", "　", "S", "ſ", "'"]) for _ in range(rnd.randrange(1, 60)))
    if t == 12:
        return "".join(rnd.choice(["\U0001f600", "\U00010000", "\U0010ffff", "é", "‍", "﻿", "\u0000", "\x7f"] + ASCII[:30])
                       for _ in range(rnd.randrange(1, 25)))
    return rnd.choice(["", " ", "\n", "'", "<"]) + "".join(rnd.choice(ASCII) for _ in range(rnd.randrange(0, 80)))


cases = ["", " ", "\n", "\r\n", "'s", "'S", "ſ", "'ſ", "<|endoftext|>", "hello world", " 12345 ", "\r\n\r\n  \n"]
cases += ["'s" + a for a in ["", " ", "x"]]
while len(cases) < N:
    cases.append(gen())

ids = [tok.encode(c, add_special_tokens=False).ids for c in cases]
with open(out_path, "w", encoding="utf-8") as f:
    json.dump({"tokenizers": __import__("tokenizers").__version__, "cases": cases, "ids": ids}, f, ensure_ascii=True,
              separators=(",", ":"))
print(len(cases), os.path.getsize(out_path))
