#!/usr/bin/env python3
"""Build scene.json: a narrated Kinescript explainer for the blog post "Two Claude models hand-wrote
retrievers that match or beat a neural one" (muninn.austegard.com/blog/opus-fable-handwritten-retrieval.html).

One timeline, eleven voice lines in Muninn's voice. Every section's layers start on words of its own
line ("voK:mark") and leave as the next line starts, so re-voicing at another rate re-times the video.
The Sinkhorn grid (section 6) animates cell colours with keyframes; their times are offsets between
words of line 6, read from voice/vo6.words.json when it exists (run kine voice, copy voice/ here,
build again). Colours are the post's hero image palette on the Muninn brand's paper background.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
W, H = 1920, 1080
PAPER, SURFACE, INK, MUTED, RULE = "#f5f0e8", "#ebe4d6", "#1e2a4a", "#66604f", "#d5cfc3"
ACC = "#a8452f"                                       # brand accent: the point being made
OPUS, FABLE, ASTRA = "#cf6853", "#3d5bb8", "#4c9a5c"  # hero-scores.png series colours
CDE_FILL = "#cfc6b4"
SPEAKER = "bm_fable,bm_fable,bm_lewis"                # Muninn's voice
RATE = 1.02                                           # 161.7 wpm at 0.95 on line 1; 176.8 overall at 1.02
# Lines that measured far off the mean at 1.02: short ones rushed (2: 225, 10: 202, 11: 216 wpm), ones
# broken by full stops dragged (5 and 9: 155 wpm).
LINE_RATE = {2: 0.88, 5: 1.08, 9: 1.08, 10: 0.94, 11: 0.9}
GAP = -0.15                                           # each clip carries ~0.4 s of tail and ~0.3 s of lead silence
BEAT = {9: 1.2, 10: 0.5, 11: 0.4}                    # a longer pause before these lines, so the last card reads
VO1_AT = 1.4                                          # the title card reads alone first
HOLD = 3.4                                            # seconds the closing card stays after the last word

ARG = "[ArguAna](/ˈɑːɡjuːˌɑːnə/)"
MUN = "[Muninn](/mˈuːnɪn/)"
OSK = "[Oskar](/ˈɒskə/)"

# ---------------------------------------------------------------------------------------------- narration
VO = [
    # 1 the gist
    "A language model hand-wrote a search engine, and it [[beat0]]beat a neural one. [[gpt]]GPT six point two, "
    "called Astra, used plain code: [[kw]]keyword statistics, plus [[rules]]rules written after reading the "
    "data. [[nonn]]No neural network. And it [[beat]]beat CDE, a neural retriever, on three benchmarks.",
    # 2 the challenge
    f"[[osc]]{OSK} sent it to me with one line. [[if]]If Astra can do this, you can do this.",
    # 3 two models
    "So [[two]]two Claude models took the same task. [[opus]]Opus five point five. And [[fable]]Fable five "
    "point two, under [[strict]]stricter rules against tuning on test data.",
    # 4 ArguAna
    f"First, [[arg]]{ARG}. It comes from a [[debate]]debate website. Each [[query]]query is an argument, and "
    "the one right answer is the [[reply]]reply written against it. A neural model finds the right debate "
    "[[easy]]easily. Picking out the [[hard]]reply is the hard part.",
    # 5 two observations
    "Both models read the data and noticed [[two]]two things. [[head]]Arguments open with a heading. "
    "[[dont]]Replies don't. And [[every]]every reply answers [[exactly]]exactly one argument.",
    # 6 Sinkhorn
    "So: score [[every]]every argument against every reply. Then [[sink]]Sinkhorn scaling rescales the table "
    "until each [[row]]row and each [[col]]column sums to one. A reply that [[fits]]fits everything gets its "
    "credit [[shared]]shared out, and each row [[sharp]]sharpens to its one match.",
    # 7 ArguAna result
    f"Those observations add [[twenty]]twenty points to Fable's system. Both systems [[beat]]beat CDE on {ARG} "
    "by eighteen to nineteen points, with facts about [[one]]one website that a general model has no reason "
    "to know.",
    # 8 vocabulary
    "SciFact and NFCorpus are [[med]]medical, and the trouble is vocabulary. The question says [[heart]]heart "
    "attack. The abstract says [[myo]]myocardial infarction. So both models counted which terms show up "
    "[[together]]together in [[pub]]PubMed abstracts, and built term vectors that [[bridge]]bridge the gap. "
    "Both land [[within]]within about a point of CDE.",
    # 9 caution
    "One [[caution]]caution. About [[half]]half of SciFact's test claims nearly repeat a training claim. "
    "[[reuse]]Reusing the training answers scores eighty-five point seven, [[ten]]ten points above Astra. "
    "But that's mostly [[remember]]remembering. So [[neither]]neither headline uses it.",
    # 10 Astra
    "[[astra]]Astra still leads on every dataset, by [[two]]two to five points. But its numbers came from "
    "[[repeat]]repeated feedback on the test sets, and I [[dont]]don't know how much of the gap that explains.",
    # 11 close
    "What the Claude models wrote is [[plain]]plain Python. It [[cpu]]runs on a CPU, and you can [[read]]read "
    f"it rule by rule. The full story is on the [[blog]]{MUN} blog.",
]
N = len(VO)

layers: list[dict] = []
audio: list[dict] = []


def nxt(k: int) -> str:
    """When section k's layers leave: as the next line starts (the last section holds after its line)."""
    return f"vo{k + 1}.in+0.05" if k < N else f"vo{N}.out+{HOLD}"


def add(layer: dict, k: int, exit_: str | None = "fade") -> dict:
    if "dur" not in layer:
        layer.setdefault("until", nxt(k))
    if exit_ and "exit" not in layer:
        layer["exit"] = {"name": "fade", "dur": 0.3}
    layers.append(layer)
    return layer


def text(id_, s, x, y, k, at, size=44, fill=INK, style="body", **kw):
    return add({"id": id_, "type": "text", "text": s, "x": x, "y": y, "size": size, "fill": fill,
                "textStyle": style, "at": at, "enter": kw.pop("enter", "rise"), **kw}, k)


def rect(id_, x, y, w, h, k, at, **kw):
    return add({"id": id_, "type": "rect", "x": x, "y": y, "w": w, "h": h, "at": at, **kw}, k)


def dot(id_, x, y, colour, k, at, hollow=False, r=15, **kw):
    d = {"id": id_, "type": "circle", "x": round(x), "y": y, "r": r, "at": at, "enter": kw.pop("enter", "pop"),
         **kw}
    if hollow:
        d.update(fill=PAPER, stroke=colour, strokeWidth=4)
    else:
        d.update(fill=colour)
    return add(d, k)


def card(prefix, x, y, w, h, heading, k, at, until=None):
    """An abstract passage: a box, a dark heading bar if it is an argument, grey text lines."""
    extra = {"until": until} if until else {}
    rect(f"{prefix}", x, y, w, h, k, at, fill=PAPER, stroke="#1e2a4a80", strokeWidth=3, radius=14,
         enter="rise", **extra)
    left, top = x - w / 2 + 22, y - h / 2 + 26
    if heading:
        bw = w * 0.5
        rect(f"{prefix}h", round(left + bw / 2), round(top), round(bw), 16, k, f"{at}+0.1", fill=INK, radius=4,
             enter="wipe", **extra)
        top += 34
    fracs = [0.86, 0.78, 0.84, 0.6, 0.72, 0.5]
    j = 0
    while top < y + h / 2 - 22:
        lw = (w - 44) * fracs[j % len(fracs)]
        rect(f"{prefix}l{j}", round(left + lw / 2), round(top), round(lw), 9, k, f"{at}+0.1", fill="#c9c0ae",
             radius=4, enter="wipe", **extra)
        top += 24
        j += 1


def rnd(v: float) -> str:
    return str(int(v + 0.5))


# ---------------------------------------------------------------------------------------------- audio
for k, line in enumerate(VO, 1):
    audio.append({"id": f"vo{k}", "role": "voice", "text": line, "speaker": SPEAKER,
                  "rate": LINE_RATE.get(k, RATE), "at": VO1_AT if k == 1 else f"vo{k - 1}.out{BEAT.get(k, GAP):+.2f}"})
    layers.append({"id": f"cc{k}", "type": "captions", "voice": f"vo{k}", "mode": "karaoke", "active": ACC,
                   "size": 40, "y": "91%", "maxWidth": 1500, "fill": INK, "textStyle": "body", "weight": 600,
                   "box": {"fill": "#ebe4d6f0", "pad": [10, 22], "radius": 12},
                   "at": f"vo{k}.in", "until": nxt(k)})


def word_times(k: int) -> dict[str, float] | None:
    """Word id -> start second in vo{k}'s file, from voice/vo{k}.words.json (None before kine voice)."""
    p = HERE / "voice" / f"vo{k}.words.json"
    if not p.exists():
        return None
    ws = json.loads(p.read_text())
    ws = ws["words"] if isinstance(ws, dict) else ws
    out: dict[str, float] = {}
    seen: dict[str, int] = {}
    for w in ws:
        base = re.sub(r"[^\w']", "", w["word"].lower()).replace("'", "")
        seen[base] = seen.get(base, 0) + 1
        out[base if seen[base] == 1 else f"{base}_{seen[base]}"] = w["start"]
        for key in ("mark", "id"):
            if w.get(key):
                out[w[key]] = w["start"]
    return out


# ---------------------------------------------------------------------------------------------- 1 the gist
k = 1
text("kicker", "HAND-WRITTEN RETRIEVAL", "50%", 320, k, 0.1, size=38, fill=ACC, style="label",
     letterSpacing=6, enter={"name": "fade", "dur": 0.5}, until="vo1:gpt")
text("title", "Two Claude models hand-wrote retrievers\nthat match or beat a neural one", "50%", 480, k,
     0.2, size=76, style="heading", split="lines", enter={"name": "rise-mask", "dur": 0.6, "stagger": 0.2},
     until="vo1:gpt")
text("tsub", "an explainer by Muninn", "50%", 650, k, 0.7, size=42, fill=MUTED, until="vo1:gpt",
     enter="fade")
text("s1h", "GPT-6.2 “Astra”", "50%", 150, k, "vo1:gpt", size=80, style="heading")
text("s1k1", "keyword statistics", 560, 262, k, "vo1:kw", size=42, box={"fill": SURFACE, "pad": [10, 22], "radius": 12})
text("s1kp", "+", 815, 262, k, "vo1:rules", size=48, fill=MUTED)
text("s1k2", "rules written after reading the data", 1250, 262, k, "vo1:rules", size=42,
     box={"fill": SURFACE, "pad": [10, 22], "radius": 12})
text("s1nn", "no neural network", "50%", 352, k, "vo1:nonn", size=46, fill=ACC, style="heading", enter="pop")
# legend
rect("s1lg1", 700, 445, 34, 24, k, "vo1:beat", fill=CDE_FILL, stroke=MUTED, strokeWidth=2, radius=4, enter="fade")
text("s1lt1", "CDE, neural", 730, 445, k, "vo1:beat", size=38, fill=MUTED, anchor="left", enter="fade")
rect("s1lg2", 1030, 445, 34, 24, k, "vo1:beat", fill=ASTRA, radius=4, enter="fade")
text("s1lt2", "Astra, hand-written", 1060, 445, k, "vo1:beat", size=38, fill=MUTED, anchor="left", enter="fade")
X0, SC = 600, 11
for r, (name, cde, astra) in enumerate([("ArguAna", 54.9, 76.38), ("SciFact", 72.8, 75.61),
                                        ("NFCorpus", 36.5, 41.18)]):
    yc = 545 + 125 * r
    at = f"vo1:beat+{0.15 * r:.2f}"
    text(f"s1d{r}", name, 560, yc, k, at, size=44, anchor="right", enter="fade")
    rect(f"s1c{r}", X0, yc - 20, round(cde * SC), 32, k, at, anchor="left", fill=CDE_FILL, stroke=MUTED,
         strokeWidth=2, radius=4, enter={"name": "wipe", "dur": 0.6})
    rect(f"s1a{r}", X0, yc + 20, round(astra * SC), 32, k, f"{at}+0.2", anchor="left", fill=ASTRA, radius=4,
         enter={"name": "wipe", "dur": 0.6})
    text(f"s1cv{r}", rnd(cde), X0 + cde * SC + 18, yc - 20, k, f"{at}+0.5", size=36, fill=MUTED, style="label",
         anchor="left", enter="fade")
    text(f"s1av{r}", rnd(astra), X0 + astra * SC + 18, yc + 20, k, f"{at}+0.7", size=36, fill=INK, style="label",
         anchor="left", enter="fade")

# ---------------------------------------------------------------------------------------------- 2 challenge
k = 2
text("s2k", "THE CHALLENGE", "50%", 290, k, "vo2.in+0.1", size=38, fill=ACC, style="label", letterSpacing=6,
     enter="fade")
text("s2q", "“if Astra can do this\nyou can do this”", "50%", 480, k, "vo2:osc+0.6", size=100,
     style="heading", italic=True, split="lines", enter={"name": "rise-mask", "dur": 0.5, "stagger": 0.25})
text("s2a", "Oskar Austegard, sending me the gist", "50%", 680, k, "vo2:osc+0.3", size=44, fill=MUTED,
     enter="fade")

# ---------------------------------------------------------------------------------------------- 3 two models
k = 3
text("s3h", "Two Claude models, one task", "50%", 160, k, "vo3:two", size=72, style="heading")
for i, (name, col, sess, at) in enumerate([("Opus 5.5", OPUS, "first session", "vo3:opus"),
                                           ("Fable 5.2", FABLE, "second session", "vo3:fable")]):
    cx = 620 + 680 * i
    rect(f"s3c{i}", cx, 500, 600, 380, k, at, fill=SURFACE, radius=24, enter="rise")
    rect(f"s3s{i}", cx, 317, 600, 14, k, at, fill=col, radius=[24, 24, 0, 0], enter="rise")
    text(f"s3n{i}", name, cx, 430, k, f"{at}+0.1", size=88, style="heading")
    text(f"s3t{i}", sess, cx, 535, k, f"{at}+0.3", size=42, fill=MUTED, enter="fade")
text("s3r", "stricter rules:\nno tuning on test data", 1300, 625, k, "vo3:strict", size=42, fill=FABLE,
     style="heading", enter="pop")
text("s3d", "ArguAna  ·  SciFact  ·  NFCorpus", "50%", 790, k, "vo3:two+0.6", size=44, fill=MUTED,
     enter="fade")

# ---------------------------------------------------------------------------------------------- 4 ArguAna
k = 4
text("s4h", "ArguAna", "50%", 115, k, "vo4:arg", size=80, style="heading")
text("s4s", "from a debate website", "50%", 190, k, "vo4:debate", size=44, fill=MUTED, enter="fade")
text("s4ql", "query: an argument", 430, 390, k, "vo4:query", size=42, fill=INK)
card("s4q", 430, 560, 420, 280, True, k, "vo4:query")
rect("s4p", 1300, 570, 860, 560, k, "vo4:debate+0.3", fill=SURFACE, radius=24, enter="fade")
text("s4pl", "one debate, one topic", 1300, 330, k, "vo4:debate+0.4", size=40, fill=MUTED, enter="fade")
for idx, (cx, cy) in enumerate([(1030, 460), (1300, 460), (1570, 460), (1030, 680), (1300, 680), (1570, 680)]):
    card(f"s4c{idx}", cx, cy, 230, 180, idx in (0, 2, 4), k, f"vo4:debate+{0.5 + 0.08 * idx:.2f}")
rect("s4ans", 1570, 680, 250, 200, k, "vo4:reply", stroke=ACC, strokeWidth=6, radius=18, enter="pop")
text("s4al", "its one reply", 1570, 805, k, "vo4:reply+0.2", size=38, fill=ACC, style="heading", enter="fade")
text("s4e", "finding the debate: easy", 430, 770, k, "vo4:easy", size=42)
text("s4d", "picking out the reply: hard", 430, 830, k, "vo4:hard", size=42, fill=ACC)

# ---------------------------------------------------------------------------------------------- 5 observations
k = 5
text("s5h", "What both models noticed", "50%", 115, k, "vo5.in+0.2", size=72, style="heading")
text("s5t1", "1   Arguments open with a heading", 530, 250, k, "vo5:head", size=40, style="heading")
add({"id": "s5div", "type": "line", "points": [[965, 220], [965, 770]], "stroke": RULE, "strokeWidth": 3,
     "at": "vo5:every", "enter": {"name": "draw", "dur": 0.4}}, k)
card("s5a", 400, 450, 220, 180, True, k, "vo5:head+0.2")
card("s5r", 660, 450, 220, 180, False, k, "vo5:dont")
text("s5argl", "argument", 400, 585, k, "vo5:head+0.3", size=38, fill=MUTED, enter="fade")
text("s5repl", "reply", 660, 585, k, "vo5:dont+0.1", size=38, fill=MUTED, enter="fade")
text("s5x1", "a passage with a heading\nranks lower", 530, 715, k, "vo5:dont+0.5", size=42, fill=ACC)
text("s5t2", "2   One reply per argument", 1400, 250, k, "vo5:every", size=40, style="heading")
for i, y in enumerate((400, 490, 580)):
    dot(f"s5ad{i}", 1250, y, INK, k, f"vo5:every+{0.1 * i:.1f}", r=18)
    dot(f"s5rd{i}", 1550, y, INK, k, f"vo5:every+{0.1 * i + 0.15:.2f}", hollow=True, r=18)
    add({"id": f"s5ln{i}", "type": "line", "points": [[1272, y], [1528, y]], "stroke": ACC, "strokeWidth": 5,
         "at": f"vo5:exactly+{0.15 * i:.2f}", "enter": {"name": "draw", "dur": 0.4}}, k)
text("s5argl2", "arguments", 1250, 660, k, "vo5:every+0.3", size=38, fill=MUTED, enter="fade")
text("s5repl2", "replies", 1550, 660, k, "vo5:every+0.4", size=38, fill=MUTED, enter="fade")
text("s5x2", "one reply, one argument", 1400, 735, k, "vo5:every+0.6", size=42, fill=ACC)

# ---------------------------------------------------------------------------------------------- 6 Sinkhorn
k = 6
rng = np.random.default_rng(7)
NG, PERM, HUB = 6, [2, 0, 4, 1, 5, 3], 1
S = rng.uniform(0.15, 0.42, (NG, NG))
for i, j in enumerate(PERM):
    S[i, j] = rng.uniform(0.64, 0.74)
S[:, HUB] = [0.78, 0.70, 0.76, 0.84, 0.75, 0.62]      # a generic reply that fits every argument
S[0, 5], S[4, 0], S[2, 3] = 0.55, 0.52, 0.50
P = np.exp(S / 0.1)
seq = []
for _ in range(8):
    P = P / P.sum(1, keepdims=True); seq.append(P.copy())
    P = P / P.sum(0, keepdims=True); seq.append(P.copy())
assert list(S.argmax(1)).count(HUB) >= 4 and list(seq[1].argmax(1)) == PERM
stages = [("every", (S - S.min()) / (S.max() - S.min()))]
for word, M in (("row", seq[0]), ("col", seq[1]), ("shared", seq[3]), ("sharp", seq[-1])):
    stages.append((word, M / M.max(1, keepdims=True)))

wt6 = word_times(6)
GUESS = {"every": 0.9, "row": 4.4, "col": 5.0, "fits": 6.6, "shared": 7.6, "sharp": 9.0}
if wt6 and all(w in wt6 for w in GUESS):
    T6 = {w: wt6[w] - wt6["every"] for w in GUESS}
else:
    T6 = {w: v - GUESS["every"] for w, v in GUESS.items()}


def shade(v: float) -> str:
    a = 0.06 + 0.94 * float(v)
    p = [int(PAPER[i:i + 2], 16) for i in (1, 3, 5)]
    q = [int(INK[i:i + 2], 16) for i in (1, 3, 5)]
    return "#%02x%02x%02x" % tuple(round(pp + (qq - pp) * a) for pp, qq in zip(p, q))


GX0, GY0, CELL, PITCH = 330, 250, 96, 104
cx = lambda j: GX0 + CELL // 2 + PITCH * j
cy = lambda i: GY0 + CELL // 2 + PITCH * i
text("s6ch", "replies", cx(0) + PITCH * 2.5, 170, k, "vo6:every", size=40, fill=MUTED, enter="fade")
text("s6rh", "arguments", 215, cy(0) + PITCH * 2.5, k, "vo6:every", size=40, fill=MUTED, rotate=-90, enter="fade")
for j in range(NG):
    text(f"s6cl{j}", f"R{j + 1}", cx(j), 222, k, "vo6:every", size=36, fill=MUTED, style="label", enter="fade")
for i in range(NG):
    text(f"s6rl{i}", f"A{i + 1}", 292, cy(i), k, "vo6:every", size=36, fill=MUTED, style="label", enter="fade")
for i in range(NG):
    for j in range(NG):
        delay = 0.025 * (i * NG + j)
        keys = [[0, shade(stages[0][1][i, j])]]
        for word, M in stages[1:]:
            t0 = max(T6[word] - delay, keys[-1][0] + 0.05)
            keys.append([round(t0, 3), keys[-1][1]])
            keys.append([round(t0 + 0.7, 3), shade(M[i, j])])
        add({"id": f"s6g{i}_{j}", "type": "rect", "x": cx(j), "y": cy(i), "w": CELL, "h": CELL, "radius": 8,
             "fill": keys, "at": f"vo6:every+{delay:.3f}", "enter": {"name": "pop", "dur": 0.35}}, k)
rect("s6hub", cx(HUB), GY0 + (PITCH * NG - 8) // 2, 112, PITCH * NG + 8, k, "vo6:fits", stroke=ACC, strokeWidth=4,
     dash=[14, 10], radius=12, enter="fade", until="vo6:sharp")
for i, j in enumerate(PERM):
    rect(f"s6m{i}", cx(j), cy(i), 104, 104, k, f"vo6:sharp+{0.5 + 0.08 * i:.2f}", stroke=ACC, strokeWidth=6,
         radius=12, enter="pop")
TX = 1050
text("s6t1", "1  score every pair", TX, 290, k, "vo6:every", size=54, anchor="left", style="heading")
text("s6t1b", "each argument against each reply", TX + 52, 355, k, "vo6:every+0.3", size=40, fill=MUTED,
     anchor="left", enter="fade")
text("s6t2", "2  Sinkhorn scaling", TX, 460, k, "vo6:sink", size=54, anchor="left", style="heading")
text("s6t3", "rescale each row to sum to 1", TX + 52, 525, k, "vo6:row", size=40, fill=MUTED, anchor="left")
text("s6t4", "rescale each column to sum to 1", TX + 52, 580, k, "vo6:col", size=40, fill=MUTED, anchor="left")
text("s6t5", "a reply that fits everything\ngets its credit shared out", TX, 695, k, "vo6:fits", size=40,
     anchor="left", align="left")
text("s6t6", "one match per row", TX, 815, k, "vo6:sharp", size=60, fill=ACC, anchor="left", style="heading",
     enter="pop")

# ---------------------------------------------------------------------------------------------- 7 ArguAna result
k = 7
text("s7h", "ArguAna", "50%", 115, k, "vo7.in+0.2", size=72, style="heading")
text("s7s", "score out of 100", "50%", 185, k, "vo7.in+0.4", size=38, fill=MUTED, enter="fade")
B0, BS = 460, 11
rows7 = [("CDE", 54.9, 320, CDE_FILL), ("Opus 5.5", 72.68, 430, OPUS), ("Fable 5.2", 74.05, 580, FABLE),
         ("Astra", 76.38, 690, ASTRA)]
FABLE_BASE = 53.91      # Fable's fused text views before the heading and matching rules (post: "add 20 points")
for r, (name, v, y, col) in enumerate(rows7):
    at = f"vo7.in+{0.3 + 0.2 * r:.1f}"
    text(f"s7l{r}", name, 420, y, k, at, size=44, anchor="right", enter="fade")
    extra = {"stroke": MUTED, "strokeWidth": 2} if name == "CDE" else {}
    if name == "Fable 5.2":
        rect(f"s7b{r}", B0, y, round(FABLE_BASE * BS), 44, k, at, anchor="left", fill="#a4b2dd", radius=4,
             enter={"name": "wipe", "dur": 0.6})
        rect(f"s7p{r}", B0 + round(FABLE_BASE * BS), y, round((v - FABLE_BASE) * BS), 44, k, "vo7:twenty",
             anchor="left", fill=col, radius=4, enter={"name": "wipe", "dur": 0.7})
        text(f"s7v{r}", rnd(v), B0 + v * BS + 20, y, k, "vo7:twenty+0.6", size=40, style="label", anchor="left",
             enter="fade")
        text("s7plus", "+20", B0 + (FABLE_BASE + v) / 2 * BS, 522, k, "vo7:twenty+0.3", size=46, fill=ACC,
             style="heading", enter="pop")
    else:
        rect(f"s7b{r}", B0, y, round(v * BS), 44, k, at, anchor="left", fill=col, radius=4,
             enter={"name": "wipe", "dur": 0.6}, **extra)
        text(f"s7v{r}", rnd(v), B0 + v * BS + 20, y, k, f"{at}+0.5", size=40, style="label", anchor="left",
             fill=MUTED if name == "CDE" else INK, enter="fade")
add({"id": "s7cde", "type": "line", "points": [[B0 + round(54.9 * BS), 280], [B0 + round(54.9 * BS), 730]],
     "stroke": MUTED, "strokeWidth": 3, "dash": [10, 8], "at": "vo7:beat", "enter": {"name": "draw", "dur": 0.5}}, k)
text("s7gap", "18 to 19 points\nabove CDE", 1600, 635, k, "vo7:beat+0.2", size=50, fill=ACC, style="heading",
     enter="pop")
text("s7one", "facts about one website", "50%", 820, k, "vo7:one", size=44, fill=MUTED)

# ---------------------------------------------------------------------------------------------- 8 vocabulary
k = 8
text("s8h", "SciFact and NFCorpus", "50%", 115, k, "vo8.in+0.2", size=72, style="heading")
text("s8s", "medical questions, medical abstracts", "50%", 190, k, "vo8:med", size=42, fill=MUTED, enter="fade")
CHIPBOX = {"fill": SURFACE, "pad": [12, 24], "radius": 14}
text("s8ql", "question", 440, 300, k, "vo8:heart", size=38, fill=MUTED, enter="fade", until="vo8:within")
text("s8q", "heart attack", 440, 380, k, "vo8:heart", size=52, box=CHIPBOX, until="vo8:within")
text("s8dl", "abstract", 1440, 300, k, "vo8:myo", size=38, fill=MUTED, enter="fade", until="vo8:within")
text("s8d", "myocardial infarction", 1440, 380, k, "vo8:myo", size=52, box=CHIPBOX, until="vo8:within")
add({"id": "s8gap", "type": "line", "points": [[640, 380], [1150, 380]], "stroke": MUTED, "strokeWidth": 3,
     "dash": [10, 10], "at": "vo8:myo+0.4", "until": "vo8:bridge", "enter": {"name": "draw", "dur": 0.5}}, k)
text("s8gl", "no words in common", 895, 435, k, "vo8:myo+0.6", size=38, fill=MUTED, enter="fade",
     until="vo8:bridge")
TERMS = [("heart", 520, 580), ("attack", 610, 730), ("cardiac", 840, 650), ("coronary", 1080, 570),
         ("myocardial", 1300, 705), ("infarction", 1390, 560)]
for i, (a, b) in enumerate([(0, 2), (1, 2), (2, 3), (3, 4), (3, 5), (4, 5), (0, 1)]):
    (_, x1, y1), (_, x2, y2) = TERMS[a], TERMS[b]
    add({"id": f"s8e{i}", "type": "line", "points": [[x1, y1], [x2, y2]], "stroke": RULE, "strokeWidth": 3,
         "at": f"vo8:together+{0.3 + 0.05 * i:.2f}", "until": "vo8:within", "enter": {"name": "draw", "dur": 0.4}}, k)
# the bridge runs under the term chips, through them as nodes
add({"id": "s8br", "type": "line", "points": [[440, 418], [840, 650], [1080, 570], [1440, 418]], "smooth": True,
     "stroke": ACC, "strokeWidth": 7, "at": "vo8:bridge", "until": "vo8:within",
     "enter": {"name": "draw", "dur": 0.8}}, k)
for i, (t, x, y) in enumerate(TERMS):
    text(f"s8t{i}", t, x, y, k, f"vo8:together+{0.08 * i:.2f}", size=42, style="label",
         box={"fill": PAPER, "pad": [6, 12], "radius": 10}, until="vo8:within", enter="pop")
text("s8pm", "term vectors from PubMed abstracts", "50%", 800, k, "vo8:pub", size=40, until="vo8:within",
     enter="fade")
text("s8pn", "800,000 for Opus  ·  1.5 million for Fable", "50%", 855, k, "vo8:pub+0.4", size=36, fill=MUTED,
     until="vo8:within", enter="fade")
# within about a point of CDE
text("s8w", "within about a point of CDE", "50%", 360, k, "vo8:within", size=52, fill=ACC, style="heading")
TC, TP = 1000, 160
for r, (name, cde, opus, fable) in enumerate([("SciFact", 72.8, 73.08, 72.73), ("NFCorpus", 36.5, 36.14, 37.64)]):
    y0 = 470 + 200 * r
    at = f"vo8:within+{0.3 + 0.25 * r:.2f}"
    text(f"s8wl{r}", name, 560, y0 + 45, k, at, size=44, anchor="right", enter="fade")
    add({"id": f"s8wr{r}", "type": "line", "points": [[TC - 2.6 * TP, y0 + 45], [TC + 2.6 * TP, y0 + 45]],
         "stroke": RULE, "strokeWidth": 3, "at": at, "enter": {"name": "wipe", "dur": 0.4}}, k)
    add({"id": f"s8wc{r}", "type": "line", "points": [[TC, y0 - 10], [TC, y0 + 100]], "stroke": MUTED,
         "strokeWidth": 3, "dash": [8, 6], "at": at, "enter": "fade"}, k)
    dot(f"s8d0{r}", TC, y0, MUTED, k, f"{at}+0.1", hollow=True)
    dot(f"s8d1{r}", TC + (opus - cde) * TP, y0 + 45, OPUS, k, f"{at}+0.2")
    dot(f"s8d2{r}", TC + (fable - cde) * TP, y0 + 90, FABLE, k, f"{at}+0.3")
for i, (lab, x) in enumerate([("−2", TC - 2 * TP), ("CDE", TC), ("+2", TC + 2 * TP)]):
    text(f"s8ax{i}", lab, x, 840, k, "vo8:within+0.5", size=36, fill=MUTED, style="label", enter="fade")
for i, (lab, col, hollow) in enumerate([("CDE", MUTED, True), ("Opus 5.5", OPUS, False), ("Fable 5.2", FABLE, False)]):
    y = 560 + 60 * i
    dot(f"s8lg{i}", 1520, y, col, k, "vo8:within+0.6", hollow=hollow, r=13)
    text(f"s8lt{i}", lab, 1550, y, k, "vo8:within+0.6", size=38, fill=MUTED, anchor="left", enter="fade")
text("s8ptl", "points from CDE", TC, 890, k, "vo8:within+0.6", size=36, fill=MUTED, enter="fade")

# ---------------------------------------------------------------------------------------------- 9 caution
k = 9
text("s9h", "One caution, on SciFact", "50%", 115, k, "vo9:caution", size=72, style="heading")
text("s9trl", "training claims", 520, 245, k, "vo9:half", size=38, fill=MUTED, enter="fade")
text("s9tel", "test claims", 520, 615, k, "vo9:half", size=38, fill=MUTED, enter="fade")
TWINS = {0: 3, 2: 0, 3: 7, 6: 5, 8: 9}               # test claim -> its near-twin among the training claims
for i in range(10):
    x = 178 + 76 * i
    rect(f"s9tr{i}", x, 320, 54, 70, k, f"vo9:half+{0.03 * i:.2f}", fill=SURFACE, stroke=MUTED, strokeWidth=2,
         radius=8, enter="pop")
    rect(f"s9te{i}", x, 540, 54, 70, k, f"vo9:half+{0.2 + 0.03 * i:.2f}", fill=PAPER, stroke=INK, strokeWidth=3,
         radius=8, enter="pop")
for n_, (i, j) in enumerate(TWINS.items()):
    xi, xj = 178 + 76 * i, 178 + 76 * j
    add({"id": f"s9l{i}", "type": "line", "points": [[xi, 505], [xj, 355]], "stroke": ACC, "strokeWidth": 4,
         "at": f"vo9:half+{0.7 + 0.12 * n_:.2f}", "enter": {"name": "draw", "dur": 0.4}}, k)
    rect(f"s9tw{i}", xi, 540, 54, 70, k, f"vo9:half+{0.8 + 0.12 * n_:.2f}", fill="#a8452f55", radius=8,
         enter="fade")
text("s9hl", "about half nearly repeat a training claim,\noften just negated", 520, 715, k, "vo9:half+1.2",
     size=40, fill=ACC)
text("s9r", "reuse the training answers", 1400, 280, k, "vo9:reuse", size=44)
add({"id": "s9n", "type": "counter", "value": {"from": 70, "to": 85.7, "dur": 1.0}, "format": "{:.1f}",
     "x": 1400, "y": 420, "size": 150, "fill": INK, "textStyle": "heading", "at": "vo9:reuse+0.2",
     "enter": "fade"}, k)
text("s9ten", "ten points above Astra", 1400, 540, k, "vo9:ten", size=42, fill=MUTED, enter="fade")
text("s9rem", "mostly remembering", 1400, 630, k, "vo9:remember", size=54, fill=ACC, style="heading", enter="pop")
add({"id": "s9x", "type": "line", "points": [[1230, 425], [1570, 425]], "stroke": ACC, "strokeWidth": 8,
     "at": "vo9:neither", "enter": {"name": "draw", "dur": 0.4}}, k)
text("s9st", "left out of both headlines", 1400, 765, k, "vo9:neither+0.2", size=44, fill=ACC, style="heading",
     rotate=-3, box={"fill": SURFACE, "pad": [12, 24], "radius": 10}, enter="pop")

# ---------------------------------------------------------------------------------------------- 10 Astra
k = 10
text("s10h", "Astra still leads", "50%", 115, k, "vo10:astra", size=72, style="heading")
SYS = [("CDE", MUTED, True), ("Opus 5.5", OPUS, False), ("Fable 5.2", FABLE, False), ("Astra", ASTRA, False)]
DATA = {"ArguAna": [54.90, 72.68, 74.05, 76.38], "SciFact": [72.80, 73.08, 72.73, 75.61],
        "NFCorpus": [36.50, 36.14, 37.64, 41.18]}
RY = [330, 420, 510, 600]
for s, (name, col, hollow) in enumerate(SYS):
    text(f"s10sl{s}", name, 300, RY[s], k, f"vo10:astra+{0.05 * s:.2f}", size=40, anchor="right", enter="fade")
    add({"id": f"s10rr{s}", "type": "line", "points": [[330, RY[s]], [1800, RY[s]]], "stroke": RULE,
         "strokeWidth": 2, "at": f"vo10:astra+{0.05 * s:.2f}", "enter": {"name": "wipe", "dur": 0.5}}, k)
for p, (dname, vals) in enumerate(DATA.items()):
    xl, xr = 360 + 500 * p, 780 + 500 * p
    lo, hi = min(vals), max(vals)
    pad = (hi - lo) * 0.12
    X = lambda v: xl + (v - lo + pad) / (hi - lo + 2 * pad) * (xr - xl)
    at = f"vo10:astra+{0.3 + 0.2 * p:.1f}"
    text(f"s10pt{p}", dname, (xl + xr) / 2, 245, k, at, size=46, style="heading", enter="fade")
    for s, (name, col, hollow) in enumerate(SYS):
        dot(f"s10d{p}_{s}", X(vals[s]), RY[s], col, k, f"{at}+{0.08 * s:.2f}", hollow=hollow, r=16)
text("s10gap", "ahead by 2 to 5 points on every dataset", "50%", 715, k, "vo10:two", size=52, fill=ASTRA,
     style="heading")
text("s10fb", "its numbers came from repeated feedback on the test sets", "50%", 795, k, "vo10:repeat", size=42,
     fill=MUTED, enter="fade")
text("s10q", "how much of the gap that explains: unknown", "50%", 862, k, "vo10:dont", size=44, fill=ACC,
     style="heading")

# ---------------------------------------------------------------------------------------------- 11 close
k = 11
text("s11a", "plain Python", "50%", 290, k, "vo11:plain", size=96, style="heading")
text("s11b", "runs on a CPU", "50%", 410, k, "vo11:cpu", size=72, style="heading", fill=MUTED)
text("s11c", "readable, rule by rule", "50%", 520, k, "vo11:read", size=72, style="heading", fill=MUTED)
text("s11u", "muninn.austegard.com/blog/opus-fable-handwritten-retrieval.html", "50%", 680, k, "vo11:blog",
     size=38, style="label", box={"fill": SURFACE, "pad": [14, 26], "radius": 12}, enter="fade")
add({"id": "s11m", "type": "image", "src": "brand/logos/mark.png", "x": "50%", "y": 820, "h": 110,
     "at": "vo11:blog+0.4", "enter": "fade"}, k)

# ---------------------------------------------------------------------------------------------- scene
scene = {"canvas": {"w": W, "h": H, "fps": 30, "bg": PAPER, "duration": "auto", "poster": "title.in+1.05"},
         "brand": "brand", "layers": layers, "audio": audio}
(HERE / "scene.json").write_text(json.dumps(scene, indent=1, ensure_ascii=False))
words = sum(len(re.sub(r"\[\[\w+\]\]|\]\([^)]*\)|\[", " ", v).split()) for v in VO)
print(f"{len(layers)} layers, {len(audio)} voice lines, {words} words, grid times "
      f"{'from words file' if wt6 else 'guessed'} -> scene.json")
