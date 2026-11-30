"""Why does Olmicro 275M Base loop on the page, and which weight format / decode setting loops least?

  python3 olmicro-wgsl/run/loops.py prompts                 # results/loops_prompts.json (fixed prompt set + split)
  python3 olmicro-wgsl/run/loops.py gen ARM SETTING [--split all|dev|test] [--edit SPEC.json]
                                                            # results/loops_gen/ARM__SETTING[__split].json
  python3 olmicro-wgsl/run/loops.py summarize               # results/loops.json

Arms (weights): release (bf16 upcast), shipped (gq4 layers + gq4 lm_head + int8 embed, the page's .bin
decoded), rtn8 (int8 per row everywhere incl. lm_head and embed), gq4_head8 (gq4 layers + int8 lm_head + int8 embed).
Settings: greedy, page (T 0.7, top-k 40, rep 1.1 over the generated tokens, as web/app.js does) and the
decode-side variants in SETTINGS. Sampling seeds are per prompt (seed = 1000 + prompt index), so a row is
reproducible regardless of batch composition.

The model here is run/olmicro.py's math, batched for decode: each prompt is prefilled alone (B = 1, exact),
the states are stacked with the attention caches left-padded and masked (Olmicro has no positions, so
left-padding under a mask is exact), and decode runs B rows per step. An optional edit removes a unit
direction u from the post-norm output of chosen sub-blocks: y <- y - alpha (y.u) u before y joins the residual.

Loop (primary, `loop`): some 8-token n-gram occurs >= 3 times in the last 256 generated tokens.
Secondary (`terminal`, Monad's rule): the generation ends in one block of 1-85 tokens repeated >= 3 times
covering >= 24 tokens. Onset: the first position of the first 8-gram to reach its third occurrence.
"""
import json
import math
import os
import sys
import time
from pathlib import Path

import torch
import torch.nn.functional as F

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from olmicro import config, load_weights, rms, l2norm  # noqa: E402

RES = ROOT / "results"
GEN_DIR = RES / "loops_gen"
OUT = ROOT / "out"
MODEL = Path(os.environ.get("OLMICRO_DIR", "/home/user/olmicro-dl"))
EOS = 100257
NEW = int(os.environ.get("LOOP_NEW", 384))
BATCH = int(os.environ.get("LOOP_BATCH", 40))
THREADS = int(os.environ.get("LOOP_THREADS", 2))

SETTINGS = {
    "greedy": {"temp": 0.0},
    "page": {"temp": 0.7, "topk": 40, "rep": 1.1},
    "rep1.2": {"temp": 0.7, "topk": 40, "rep": 1.2},
    "rep1.3": {"temp": 0.7, "topk": 40, "rep": 1.3},
    "ngram4": {"temp": 0.7, "topk": 40, "rep": 1.1, "no_repeat": 4},
    "freqpres": {"temp": 0.7, "topk": 40, "rep": 1.0, "freq": 0.3, "pres": 0.3},
    "t0.8p0.9": {"temp": 0.8, "topp": 0.9, "rep": 1.1},
    "t1.0p0.9": {"temp": 1.0, "topp": 0.9, "rep": 1.1},
    "page1000": {"temp": 0.7, "topk": 40, "rep": 1.1, "new": 1000},   # the page run Oskar saw (1,000 new tokens)
    "rep1.2x1000": {"temp": 0.7, "topk": 40, "rep": 1.2, "new": 1000},   # the candidate fixes at the page1000 length
    "rep1.3x1000": {"temp": 0.7, "topk": 40, "rep": 1.3, "new": 1000},
}


# ---------------------------------------------------------------- prompts

STORY = [
    "Once upon a time", "Once upon a time, in a small village by the sea, there lived an old fisherman",
    "The rain had not stopped for three days when Maria finally opened the letter.",
    "It was the last day of summer, and the children ran down to the river",
    "Tom woke up to the sound of someone knocking on the door.", "The dragon was smaller than anyone expected.",
    "My grandmother kept a box of photographs under her bed.", "The train pulled into the empty station just after midnight.",
    "When the lights went out, everyone in the theater fell silent.", "She sat by the window and watched the snow fall.",
    "The robot had been alone on the planet for a hundred years.", "In the beginning, the city was only a crossroads",
    "The detective looked at the body and frowned.", "Every morning, the baker opened his shop at five o'clock.",
    "There was once a king who had three daughters.", "Long ago, before the mountains had names,",
    "The ship's captain called the crew to the deck.", "Anna had never seen the ocean before.",
    "The old house at the end of the street had been empty for years.", "He opened the door and stepped into the garden.",
    "The cat sat on the fence and watched the birds.", "On the morning of her tenth birthday, Lily found a key",
    "The war had ended, but nobody in the town believed it yet.", "A small boy named Jack lived with his mother",
    "The wind howled through the trees as the travelers made camp.", "It was a dark and stormy night.",
    "The teacher wrote a single word on the blackboard:", "Nobody knew where the stranger had come from.",
    "The farmer looked at the sky and knew the storm was coming.", "Sarah picked up the phone and heard her brother's voice.",
    "Deep in the forest, there was a clearing where no birds sang.", "The spaceship landed in the middle of the field.",
    "Her mother said: \"Don't go into the woods after dark.\"", "The little mouse was very hungry.",
    "In 1923, a young engineer arrived in Chicago", "The two friends had not spoken in ten years.",
    "When I was a child, my father told me a story about", "The festival began at sunset.",
    "The princess climbed to the top of the tower", "He had walked for hours before he saw the lights of the town.",
]
FACT = [
    "The capital of France is", "Water boils at", "The Great Wall of China", "Photosynthesis is the process by which",
    "The French Revolution began in", "The human heart has four chambers:", "Albert Einstein was born in",
    "The Amazon River is", "Mount Everest is the highest", "The theory of evolution by natural selection",
    "Jupiter is the largest planet in the solar system.", "The Roman Empire", "DNA, or deoxyribonucleic acid,",
    "The Industrial Revolution was a period", "Shakespeare wrote", "The speed of light in a vacuum is",
    "The United Nations was founded in", "Volcanoes form when", "The Pacific Ocean is", "Isaac Newton is known for",
    "The moon orbits the Earth", "Antibiotics are medicines that", "The printing press was invented by",
    "The Sahara is the largest hot desert", "Electricity is the flow of", "The first World War began in",
    "Tokyo is the capital of Japan and", "The periodic table organizes", "Honey bees live in colonies",
    "The Eiffel Tower was built", "Climate change refers to", "The human brain contains about",
    "Ancient Egypt was a civilization", "Gravity is the force that", "The Olympic Games originated in",
]
HOWTO = [
    "How to make a cup of tea:\n1.", "Here are five tips for better sleep:\n\n1.", "To bake bread at home, you will need",
    "Steps to change a flat tire:\n", "The ingredients for pancakes are:\n-", "How to plant a tree:\nFirst,",
    "Ten things to do in Paris:\n1.", "A simple guide to saving money:\n\n", "To learn a new language quickly, you should",
    "Shopping list:\n- milk\n-", "How to write a good essay:\n1.", "Benefits of regular exercise include:\n\n-",
    "The rules of chess are simple. First,", "To set up a fish tank,", "Packing list for a camping trip:\n1.",
    "How do you make a paper airplane? Start by", "Here is a recipe for tomato soup.\n\nIngredients:\n",
    "Top 10 most popular dog breeds:\n1.", "Instructions for assembling the table:\nStep 1:",
    "How to care for a houseplant:\n", "Reasons to visit Norway:\n1.", "The best way to study for an exam is",
    "Five common mistakes new drivers make:\n1.", "To clean a cast iron pan,", "Morning routine checklist:\n- Wake up at",
]
QA_PRE = ("Q: What is the capital of Japan?\nA: Tokyo.\n\nQ: How many days are in a week?\nA: Seven.\n\n"
          "Q: Who painted the Mona Lisa?\nA: Leonardo da Vinci.\n\nQ: What is the chemical symbol for water?\n"
          "A: H2O.\n\nQ: Which planet is closest to the Sun?\nA: Mercury.\n\n")
QA = [
    "What is the largest ocean on Earth?", "Who wrote Romeo and Juliet?", "What is the boiling point of water in Celsius?",
    "How many legs does a spider have?", "What is the capital of Italy?", "Who was the first president of the United States?",
    "What gas do plants absorb from the air?", "What is the tallest mountain in the world?", "How many continents are there?",
    "What language is spoken in Brazil?", "Who discovered penicillin?", "What is the largest mammal?",
    "What is the square root of 64?", "In which country are the pyramids of Giza?", "What is the currency of the United Kingdom?",
    "Who invented the telephone?", "What is the freezing point of water in Fahrenheit?", "How many hours are in a day?",
    "What is the main ingredient of guacamole?", "Which planet is known as the Red Planet?",
    "Who wrote The Origin of Species?", "What is the capital of Australia?", "How many sides does a hexagon have?",
    "What do bees make?", "What is the hardest natural substance?",
]
CODE = [
    "def fibonacci(n):", "def is_prime(n):\n    \"\"\"Return True if n is prime.\"\"\"\n", "import numpy as np\n\n",
    "class Stack:\n    def __init__(self):", "# Sort a list of numbers in Python\n", "function add(a, b) {",
    "#include <stdio.h>\n\nint main() {", "SELECT name, age FROM users WHERE", "def read_file(path):\n",
    "for i in range(10):", "<html>\n<head>\n<title>", "def quicksort(arr):", "import os\nimport sys\n\ndef main():",
    "public class HelloWorld {", "def binary_search(arr, target):", "# A function that reverses a string\ndef reverse(s):",
    "const express = require('express');\n", "def factorial(n):\n    if n == 0:", "x = [1, 2, 3, 4, 5]\n",
    "class Animal:\n    def __init__(self, name):", "def merge(a, b):\n    result = []", "#!/bin/bash\n",
    "import pandas as pd\n\ndf = pd.read_csv(", "def count_words(text):", "let numbers = [3, 1, 4, 1, 5, 9];\n",
]


def stage_prompts():
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
    rows = []
    for cat, items in (("story", STORY), ("fact", FACT), ("howto", HOWTO), ("qa", QA), ("code", CODE)):
        for j, t in enumerate(items):
            text = QA_PRE + "Q: " + t + "\nA:" if cat == "qa" else t
            rows.append({"cat": cat, "text": text})
    for i, r in enumerate(rows):
        r["idx"] = i
        r["ids"] = tok.encode(r["text"], add_special_tokens=False).ids
    # split: alternate within each category, so dev and test have the same mix
    seen = {}
    for r in rows:
        k = seen.get(r["cat"], 0)
        r["split"] = "dev" if k % 2 == 0 else "test"
        seen[r["cat"]] = k + 1
    RES.mkdir(exist_ok=True)
    (RES / "loops_prompts.json").write_text(json.dumps({"new_tokens": NEW, "prompts": rows}, indent=0))
    print(len(rows), "prompts", {c: sum(r["cat"] == c for r in rows) for c in seen},
          {s: sum(r["split"] == s for r in rows) for s in ("dev", "test")})


def load_prompts(split="all"):
    rows = json.loads((RES / "loops_prompts.json").read_text())["prompts"]
    return [r for r in rows if split == "all" or r["split"] == split]


# ---------------------------------------------------------------- loop metric

def loop_info(g, n=8, reps=3, window=256):
    """g: generated ids. Returns dict(loop, terminal, onset, period)."""
    tail = g[-window:]
    cnt = {}
    for i in range(len(tail) - n + 1):
        k = tuple(tail[i:i + n])
        cnt[k] = cnt.get(k, 0) + 1
    loop = any(c >= reps for c in cnt.values())
    onset = None
    if loop:
        first, c2 = {}, {}
        for i in range(len(g) - n + 1):
            k = tuple(g[i:i + n])
            first.setdefault(k, i)
            c2[k] = c2.get(k, 0) + 1
            if c2[k] >= reps:
                onset = first[k]
                break
    term, period = False, None
    L = len(g)
    for p in range(1, 86):
        if 3 * p > L:
            break
        k = 1
        while (k + 1) * p <= L and g[L - (k + 1) * p:L - k * p] == g[L - p:]:
            k += 1
        if k >= 3 and k * p >= 24:
            term, period = True, p
            break
    return {"loop": loop, "terminal": term, "onset": onset, "period": period}


def wilson(k, n, z=1.96):
    if n == 0:
        return [None, None]
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(c - h, 4), round(c + h, 4)]


def mcnemar(a, b):
    """Exact two-sided McNemar on paired booleans. Returns (b_only, a_only, p)."""
    n01 = sum(1 for x, y in zip(a, b) if not x and y)
    n10 = sum(1 for x, y in zip(a, b) if x and not y)
    n = n01 + n10
    if n == 0:
        return n01, n10, 1.0
    k = min(n01, n10)
    p = sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n
    return n01, n10, min(1.0, 2 * p)


# ---------------------------------------------------------------- weights

def arm_weights(arm):
    if arm == "release":
        return load_weights()
    if arm == "shipped":
        return load_weights(OUT / "olmicro-gq4-head_gq4-embed_int8-deq.safetensors")
    import quant  # run/quant.py, used read-only for its quantizers
    torch.set_num_threads(THREADS)
    if arm == "rtn8":
        W = load_weights()
        names = quant.layer_matrix_names(W) + ["lm_head.weight", "model.embed_tokens.weight"]
        for n in names:
            W[n] = quant.deq_int8(*quant.q_int8(W[n]))
        return W
    if arm == "gq4_head8":
        W = load_weights(OUT / "olmicro-gq4-head_gq4-embed_int8-deq.safetensors")   # gq4 layers, int8 embed
        rel = load_weights()
        W["lm_head.weight"] = quant.deq_int8(*quant.q_int8(rel["lm_head.weight"]))
        del rel
        return W
    raise ValueError(arm)


# ---------------------------------------------------------------- batched model

class BModel:
    """run/olmicro.py's math over [B, T]. edit: {"u": [640] unit, "blocks": {(layer, "attn"|"mlp"): alpha}}."""

    def __init__(self, W, cfg=None, edit=None):
        self.W, self.c = W, cfg or config()
        self.edit = None
        if edit:
            self.set_edit(edit)

    def set_edit(self, edit):
        if not edit:
            self.edit = None
            return
        u = torch.as_tensor(edit["u"], dtype=torch.float32)
        ul = edit.get("u_by_layer")
        if ul is not None:
            ul = torch.as_tensor(ul, dtype=torch.float32)
            ul = ul / ul.norm(dim=-1, keepdim=True)
        self.edit = {"u": u / u.norm(), "u_by_layer": ul, "blocks": {tuple(k) if not isinstance(k, tuple) else k: a
                                                   for k, a in edit["blocks"].items()}}

    def new_state(self, B, cap):
        c = self.c
        st = []
        for kind in c["layer_types"]:
            if kind == "linear_attention":
                st.append({"cq": torch.zeros(B, 3, 1024), "ck": torch.zeros(B, 3, 1024), "cv": torch.zeros(B, 3, 2048),
                           "S": torch.zeros(B, 8, 128, 256)})
            else:
                st.append({"K": torch.zeros(B, 8, cap, 128), "V": torch.zeros(B, 8, cap, 128)})
        return {"layers": st, "pos": 0, "valid": torch.zeros(B, cap, dtype=torch.bool)}

    def conv(self, x, w, tail):
        xin = torch.cat([tail, x], 1)
        T = x.shape[1]
        out = sum(w[:, 0, j] * xin[:, j:j + T] for j in range(4))
        return F.silu(out), xin[:, -3:].clone()

    def delta_net(self, i, x, s):
        W, p = self.W, f"model.layers.{i}.linear_attn."
        B, T, _ = x.shape
        q, s["cq"] = self.conv(x @ W[p + "q_proj.weight"].T, W[p + "q_conv1d.weight"], s["cq"])
        k, s["ck"] = self.conv(x @ W[p + "k_proj.weight"].T, W[p + "k_conv1d.weight"], s["ck"])
        v, s["cv"] = self.conv(x @ W[p + "v_proj.weight"].T, W[p + "v_conv1d.weight"], s["cv"])
        q, k, v = q.view(B, T, 8, 128), k.view(B, T, 8, 128), v.view(B, T, 8, 256)
        beta = 2.0 * torch.sigmoid(x @ W[p + "b_proj.weight"].T)
        g = -W[p + "A_log"].exp() * F.softplus(x @ W[p + "a_proj.weight"].T + W[p + "dt_bias"])
        q = l2norm(q) * 128 ** -0.5
        k = l2norm(k)
        S = s["S"].reshape(B * 8, 128, 256)          # updated in place: decay, kv = S^T k, rank-1 write, read
        out = torch.empty(B, T, 8, 256)
        dec = g.exp()
        for t in range(T):
            S.mul_(dec[:, t].reshape(B * 8, 1, 1))
            kt = k[:, t].reshape(B * 8, 1, 128)
            kv = torch.bmm(kt, S)                                                  # [B*8, 1, 256]
            delta = (v[:, t].reshape(B * 8, 1, 256) - kv) * beta[:, t].reshape(B * 8, 1, 1)
            S.baddbmm_(kt.transpose(1, 2), delta)
            out[:, t] = torch.bmm(q[:, t].reshape(B * 8, 1, 128), S).view(B, 8, 256)
        s["S"] = S.view(B, 8, 128, 256)
        z = (x @ W[p + "g_proj.weight"].T).view(B, T, 8, 256)
        o = rms(out, W[p + "o_norm.weight"], 1e-5) * F.silu(z)
        return o.reshape(B, T, 2048) @ W[p + "o_proj.weight"].T

    def attention(self, i, x, s, pos, valid):
        W, p, eps = self.W, f"model.layers.{i}.self_attn.", self.c["rms_norm_eps"]
        B, T, _ = x.shape
        q = rms((x @ W[p + "q_proj.weight"].T).view(B, T, 8, 128), W[p + "q_norm.weight"], eps)
        k = rms((x @ W[p + "k_proj.weight"].T).view(B, T, 8, 128), W[p + "k_norm.weight"], eps)
        v = (x @ W[p + "v_proj.weight"].T).view(B, T, 8, 128)
        s["K"][:, :, pos:pos + T] = k.transpose(1, 2)
        s["V"][:, :, pos:pos + T] = v.transpose(1, 2)
        K, V = s["K"][:, :, :pos + T], s["V"][:, :, :pos + T]
        sc = (q.transpose(1, 2) @ K.transpose(2, 3)) * 128 ** -0.5                     # [B, 8, T, L]
        L = pos + T
        causal = torch.arange(L)[None, :] <= (pos + torch.arange(T))[:, None]          # [T, L]
        allowed = causal[None, None] & valid[:, None, None, :L]
        o = torch.softmax(sc.masked_fill(~allowed, float("-inf")), -1) @ V             # [B, 8, T, 128]
        o = o.transpose(1, 2).reshape(B, T, 1024) * torch.sigmoid(x @ W[p + "attn_gate.weight"].T)
        return o @ W[p + "o_proj.weight"].T

    def mlp(self, i, x):
        W, p = self.W, f"model.layers.{i}.mlp."
        return (F.silu(x @ W[p + "gate_proj.weight"].T) * (x @ W[p + "up_proj.weight"].T)) @ W[p + "down_proj.weight"].T

    def _edit(self, i, sub, y):
        if self.edit is None:
            return y
        a = self.edit["blocks"].get((i, sub))
        if not a:
            return y
        u = self.edit["u"] if self.edit["u_by_layer"] is None else self.edit["u_by_layer"][i]
        return y - a * (y @ u)[..., None] * u

    @torch.no_grad()
    def forward(self, ids, st, all_logits=False, collect=None, logits=True):
        """ids [B, T] long. Marks positions pos..pos+T valid. collect (dict) gets resid [L+1, B, T, 640]
        (after the embedding and each layer) and sub [L, 2, B, T, 640] (post-norm attn / mlp outputs)."""
        c, W, eps = self.c, self.W, self.c["rms_norm_eps"]
        B, T = ids.shape
        pos = st["pos"]
        st["valid"][:, pos:pos + T] = True
        x = W["model.embed_tokens.weight"][ids] * c["embed_scale"]
        x = rms(x, W["model.embed_norm.weight"], c["embedding_norm_eps"])
        res, subs = ([x], []) if collect is not None else (None, None)
        for i, kind in enumerate(c["layer_types"]):
            p = f"model.layers.{i}."
            h = rms(x, W[p + "input_layernorm.weight"], eps)
            h = self.delta_net(i, h, st["layers"][i]) if kind == "linear_attention" else \
                self.attention(i, h, st["layers"][i], pos, st["valid"])
            ya = self._edit(i, "attn", rms(h, W[p + "post_attention_layernorm.weight"], eps))
            x = x + ya
            h = self.mlp(i, rms(x, W[p + "ffn_layernorm.weight"], eps))
            ym = self._edit(i, "mlp", rms(h, W[p + "post_feedforward_layernorm.weight"], eps))
            x = x + ym
            if collect is not None:
                res.append(x)
                subs.append(torch.stack([ya, ym]))
        st["pos"] = pos + T
        if collect is not None:
            collect["resid"] = torch.stack(res)
            collect["sub"] = torch.stack(subs)
        if not logits:
            return None
        x = rms(x, W["model.norm.weight"], eps)
        return (x if all_logits else x[:, -1]) @ W["lm_head.weight"].T

    def prefill_batch(self, prompts, cap):
        """Prefill each prompt alone, then stack: attention caches left-padded to the longest prompt."""
        P = max(len(p) for p in prompts)
        B = len(prompts)
        st = self.new_state(B, cap)
        last = []
        for b, ids in enumerate(prompts):
            s1 = self.new_state(1, len(ids))
            last.append(self.forward(torch.tensor([ids]), s1)[0])
            off = P - len(ids)
            for L, L1 in zip(st["layers"], s1["layers"]):
                if "S" in L:
                    for k in ("cq", "ck", "cv", "S"):
                        L[k][b] = L1[k][0]
                else:
                    L["K"][b, :, off:P] = L1["K"][0]
                    L["V"][b, :, off:P] = L1["V"][0]
            st["valid"][b, off:P] = True
        st["pos"] = P
        return torch.stack(last), st


# ---------------------------------------------------------------- sampling

def pick(logits, gens, counts, cfg, gens_rng):
    """logits [B, V] (modified in place). counts [B, V] float: occurrences of each id among generated tokens."""
    rep, freq, pres = cfg.get("rep", 1.0), cfg.get("freq", 0.0), cfg.get("pres", 0.0)
    seen = counts > 0
    if rep != 1.0:
        logits = torch.where(seen, torch.where(logits > 0, logits / rep, logits * rep), logits)
    if freq or pres:
        logits = logits - freq * counts - pres * seen.float()
    n = cfg.get("no_repeat")
    if n:
        for b, g in enumerate(gens):
            if len(g) >= n - 1:
                pre = tuple(g[len(g) - n + 1:])
                ban = [g[i + n - 1] for i in range(len(g) - n + 1) if tuple(g[i:i + n - 1]) == pre]
                if ban:
                    logits[b, ban] = float("-inf")
    T = cfg.get("temp", 0.0)
    if T <= 0:
        return logits.argmax(-1)
    if cfg.get("topk"):
        v, idx = logits.topk(cfg["topk"], -1)
        probs = torch.softmax(v / T, -1)
    else:
        v, idx = logits.sort(-1, descending=True)
        probs = torch.softmax(v / T, -1)
        cum = probs.cumsum(-1)
        keep = (cum - probs) < cfg["topp"]
        probs = probs * keep
        probs = probs / probs.sum(-1, keepdim=True)
    out = torch.empty(len(gens), dtype=torch.long)
    for b in range(len(gens)):
        out[b] = idx[b, torch.multinomial(probs[b], 1, generator=gens_rng[b])[0]]
    return out


def generate(model, rows, cfg, new=NEW, log=None):
    """rows: prompt dicts. Returns list of generated id lists (stops at EOS, EOS not included)."""
    prompts = [r["ids"] for r in rows]
    B = len(rows)
    rngs = [torch.Generator().manual_seed(1000 + r["idx"]) for r in rows]
    t0 = time.time()
    lg, st = model.prefill_batch(prompts, max(len(p) for p in prompts) + new + 1)
    tp = time.time() - t0
    gens = [[] for _ in range(B)]
    done = [False] * B
    counts = torch.zeros(B, lg.shape[-1])
    for step in range(new):
        nxt = pick(lg, gens, counts, cfg, rngs)
        for b in range(B):
            if done[b]:
                continue
            t = int(nxt[b])
            if t == EOS:
                done[b] = True
                continue
            gens[b].append(t)
            counts[b, t] += 1
        if all(done) or step == new - 1:
            break
        nxt = torch.where(torch.tensor(done), torch.zeros_like(nxt), nxt)   # finished rows feed a dummy id
        lg = model.forward(nxt[:, None], st)
        if log and step % 64 == 0:
            log(f"  step {step} {time.time() - t0:.0f}s")
    return gens, {"prefill_s": round(tp, 1), "total_s": round(time.time() - t0, 1)}


def run_gen(model, rows, setting, out_path, tag, log=print):
    cfg = SETTINGS[setting] if isinstance(setting, str) else setting
    res = json.loads(out_path.read_text()) if out_path.exists() else {"tag": tag, "cfg": cfg, "rows": {}}
    todo = [r for r in rows if str(r["idx"]) not in res["rows"]]
    for i in range(0, len(todo), BATCH):
        chunk = todo[i:i + BATCH]
        t0 = time.time()
        gens, tm = generate(model, chunk, cfg, new=cfg.get("new", NEW), log=log)
        for r, g in zip(chunk, gens):
            res["rows"][str(r["idx"])] = {"gen": g, **loop_info(g)}
        out_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = out_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(res))
        tmp.replace(out_path)
        log(f"{tag}: {len(res['rows'])}/{len(rows) + len(res['rows']) - len(todo)} rows, batch {len(chunk)} "
            f"in {time.time() - t0:.0f}s ({tm})")
    return res


def rate(res, idxs, key="loop"):
    v = [res["rows"][str(i)][key] for i in idxs]
    k = sum(v)
    on = [res["rows"][str(i)]["onset"] for i in idxs if res["rows"][str(i)]["loop"]]
    on = sorted(o for o in on if o is not None)
    return {"n": len(v), "k": k, "rate": round(k / len(v), 4) if v else None, "ci95": wilson(k, len(v)),
            "onset_median": on[len(on) // 2] if on else None}


def stage_summarize():
    rows = load_prompts()
    cat = {r["idx"]: r["cat"] for r in rows}
    split = {r["idx"]: r["split"] for r in rows}
    out = {"definition": {"loop": "some 8-gram occurs >= 3 times in the last 256 generated tokens",
                          "terminal": "generation ends in one block of 1-85 tokens repeated >= 3 times, >= 24 tokens",
                          "onset": "first position of the first 8-gram to reach 3 occurrences (median over looping rows)",
                          "zlib": "zlib-9 compressed / raw bytes of the decoded last 256 tokens; lt035 = share of rows below 0.35 "
                                  "(rows < 64 tokens count as not repetitive). Not defeated by token n-gram blocking.",
                          "new_tokens": NEW, "ci": "Wilson 95%", "paired": "exact two-sided McNemar",
                          "settings": SETTINGS},
           "prompts": {"n": len(rows), "by_cat": {c: sum(1 for r in rows if r["cat"] == c) for c in sorted(set(cat.values()))},
                       "dev": sum(1 for r in rows if r["split"] == "dev"), "test": sum(1 for r in rows if r["split"] == "test")},
           "formats": {}, "decode": {}, "edit": {}}
    runs = {p.stem: json.loads(p.read_text()) for p in sorted(GEN_DIR.glob("*.json"))}

    import zlib
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(str(MODEL / "tokenizer.json"))

    def zr(g):
        if len(g) < 64:
            return None
        b = tok.decode(g[-256:]).encode()
        return len(zlib.compress(b, 9)) / len(b)

    def summ(res, idxs):
        idxs = [i for i in idxs if str(i) in res["rows"]]
        d = {"loop": rate(res, idxs), "terminal": rate(res, idxs, "terminal")}
        z = [zr(res["rows"][str(i)]["gen"]) for i in idxs]
        zk = sum(1 for v in z if v is not None and v < 0.35)
        zz = [v for v in z if v is not None]
        d["zlib"] = {"lt035": round(zk / len(idxs), 4), "k": zk, "ci95": wilson(zk, len(idxs)),
                     "mean": round(sum(zz) / len(zz), 4) if zz else None}
        d["by_cat"] = {c: rate(res, [i for i in idxs if cat[i] == c])["rate"] for c in out["prompts"]["by_cat"]}
        nn = res.get("cfg", {}).get("new", NEW)
        d["eos_rate"] = round(sum(len(res["rows"][str(i)]["gen"]) < nn for i in idxs) / len(idxs), 4)
        return d

    def paired(a, b, idxs, key="loop"):
        idxs = [i for i in idxs if str(i) in a["rows"] and str(i) in b["rows"]]
        x = [a["rows"][str(i)][key] for i in idxs]
        y = [b["rows"][str(i)][key] for i in idxs]
        n01, n10, p = mcnemar(x, y)
        return {"n": len(idxs), "a_rate": round(sum(x) / len(x), 4), "b_rate": round(sum(y) / len(y), 4),
                "b_only": n01, "a_only": n10, "p": round(p, 5)}

    all_idx = [r["idx"] for r in rows]
    test_idx = [r["idx"] for r in rows if r["split"] == "test"]
    for name, res in runs.items():
        parts = name.split("__")
        arm, setting = parts[0], parts[1]
        idxs = test_idx if len(parts) > 2 and parts[2] == "test" else all_idx
        s = summ(res, idxs)
        if setting in ("greedy", "page") and len(parts) == 2:
            out["formats"].setdefault(arm, {})[setting] = s
            if arm != "release" and f"release__{setting}" in runs:
                s["vs_release"] = paired(runs[f"release__{setting}"], res, all_idx)
                s["vs_release_terminal"] = paired(runs[f"release__{setting}"], res, all_idx, "terminal")
            if arm == "shipped":
                s["test_split"] = summ(res, test_idx)
        else:
            out["decode"][name] = s
            if f"shipped__page" in runs:
                s["vs_shipped_page"] = paired(runs["shipped__page"], res, idxs)
                s["shipped_page_same_prompts"] = rate(runs["shipped__page"], idxs)
            p1k = [k for k in runs if k.startswith(f"{arm}__page1000")]
            if "x1000" in setting and p1k:   # same 1,000-token length: pair against the page setting at 1,000
                s["vs_page1000"] = paired(runs[p1k[0]], res, idxs)
    edir = RES / "loops_edit"
    for p in sorted(edir.glob("*.json")) if edir.exists() else []:
        res = json.loads(p.read_text())
        arm_edit, setting, sp = p.stem.split("__")
        arm = arm_edit.split("+")[0]
        idxs = [r["idx"] for r in rows if r["split"] == sp]
        s = summ(res, idxs)
        base = runs.get(f"{arm}__{setting}")
        if base:
            s["vs_base"] = paired(base, res, idxs)
        if setting == "page" and f"{arm}__rep1.3__test" in runs and sp == "test":
            s["vs_rep1.3"] = paired(runs[f"{arm}__rep1.3__test"], res, idxs)
        out["edit"][p.stem] = s
    for f, k in (("loops_dir.json", "direction"), ("loops_ppl.json", "ppl"), ("loops_fluency.json", "fluency")):
        if (RES / f).exists():
            d = json.loads((RES / f).read_text())
            if k == "direction":
                d = {kk: v for kk, v in d.items() if kk != "writers"} | {
                    "writers_top": sorted(d["writers"], key=lambda w: -abs(w["gap_uperp"]))[:8]}
            out[k] = d
    out["omitted"] = {
        "formats/rtn8, formats/gq4_head8": "not run: release and shipped loop at the same rate (greedy p 0.27, page p 0.65), "
                                           "so the weight format is not the cause",
        "decode/page1000, rep1.2x1000, rep1.3x1000": "dev split only (77 prompts) to bound wall-clock; compare them with "
                                                     "each other (vs_page1000), not with the 384-token settings",
        "decode/ngram4": "the 8-gram loop metric cannot fire under 4-gram blocking by construction; read its zlib column",
        "edit test split": "not run: no dev candidate beat the decode baselines (best perlayer 7/77 and all10_a2 8/77 "
                           "against rep1.2 1/77 on the same dev prompts), so the edit search stopped at dev"}
    sel = RES / "loops_selected.json"
    if sel.exists():
        out["selected_edit"] = json.loads(sel.read_text())
    (RES / "loops.json").write_text(json.dumps(out, indent=1))
    print(json.dumps({k: {a: {s: v["loop"]["rate"] for s, v in d.items()} for a, d in out[k].items()}
                      if k == "formats" else {a: d["loop"]["rate"] for a, d in out[k].items()}
                      for k in ("formats", "decode", "edit")}, indent=1))


@torch.no_grad()
def stage_fluency(names):
    """Fluency proxy for a decode setting: the release model's mean NLL per token of the first 256 generated
    tokens, test-split rows, over all rows and over rows that do not loop (a loop lowers NLL, so the
    non-loop column is the one to compare). results/loops_fluency.json."""
    rows = {r["idx"]: r for r in load_prompts("test")}
    p = RES / "loops_fluency.json"
    allr = json.loads(p.read_text()) if p.exists() else {}
    m = BModel(load_weights())
    for name in names:
        f = GEN_DIR / f"{name}.json"
        if not f.exists():
            f = RES / "loops_edit" / f"{name}.json"
        res = json.loads(f.read_text())
        tot, n, totn, nn = 0.0, 0, 0.0, 0
        for i, r in rows.items():
            rec = res["rows"].get(str(i))
            if not rec or len(rec["gen"]) < 16:
                continue
            g = rec["gen"][:256]
            ids = r["ids"] + g
            lg = m.forward(torch.tensor([ids]), m.new_state(1, len(ids)), all_logits=True)[0]
            P = len(r["ids"])
            lp = torch.log_softmax(lg[P - 1:-1], -1).gather(-1, torch.tensor(g)[:, None])
            s = -float(lp.sum())
            tot, n = tot + s, n + len(g)
            if not rec["loop"]:
                totn, nn = totn + s, nn + len(g)
        allr[name] = {"nll_all": round(tot / n, 4), "nll_nonloop": round(totn / nn, 4) if nn else None,
                      "tokens": n, "tokens_nonloop": nn}
        print(name, allr[name], flush=True)
        p.write_text(json.dumps(allr, indent=1))


def main():
    torch.set_num_threads(THREADS)
    if sys.argv[1] == "summarize":
        return stage_summarize()
    if sys.argv[1] == "fluency":
        return stage_fluency(sys.argv[2:])
    cmd = sys.argv[1]
    if cmd == "prompts":
        stage_prompts()
    elif cmd == "gen":
        arm, setting = sys.argv[2], sys.argv[3]
        split = sys.argv[sys.argv.index("--split") + 1] if "--split" in sys.argv else "all"
        rows = load_prompts(split)
        W = arm_weights(arm)
        model = BModel(W)
        name = f"{arm}__{setting}" + ("" if split == "all" else f"__{split}")
        res = run_gen(model, rows, setting, GEN_DIR / f"{name}.json", name)
        idx = [r["idx"] for r in rows]
        print(name, rate(res, idx), rate(res, idx, "terminal"))
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
