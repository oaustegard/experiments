"""Find soft loops in generated SVG token streams: stretches where the text, with every number masked to '#',
repeats one short template over and over (a path of 200 near-identical strokes, `M# #Q# # # #` x 200), and
places the model redraws (path start points it has used before).

    python3 loops/label.py out/loops/results/*/ids_*.npy [--min-chars 1500] [--json out/loops/labels.json]

Per image it prints tokens, the longest periodic run (characters, period, repeats, template), the share of tokens
inside runs of at least --min-chars characters, and how many path start points recur. With --json it also writes
a per-token 0/1 loop label for the activation step.
"""
import argparse, json, re, subprocess, sys
from collections import Counter
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
NUM = re.compile(r"-?\d+(?:\.\d+)?|-?\.\d+")


def pieces(files):
    out = subprocess.run(["node", str(ROOT / "loops" / "tokens.mjs"), *map(str, files)], check=True, capture_output=True, text=True).stdout
    return [json.loads(l) for l in out.splitlines() if l.strip()]


def mask(text):
    """masked string and, for each masked char, the index of the original char it stands for"""
    m, src, last = [], [], 0
    for x in NUM.finditer(text):
        for k in range(last, x.start()):
            m.append(text[k]); src.append(k)
        m.append("#"); src.append(x.start()); last = x.end()
    for k in range(last, len(text)):
        m.append(text[k]); src.append(k)
    return "".join(m), np.array(src, dtype=np.int64)


def periodic_runs(m, pmax=96, min_len=200):
    """maximal stretches [s, e) where m[k] == m[k - p] for one period p; the smallest p wins on overlap"""
    a = np.frombuffer(m.encode("utf-32-le"), dtype=np.uint32)
    n = len(a)
    best = np.zeros(n, dtype=np.int32)          # period that covers char k (0 = none)
    runs = []
    for p in range(2, pmax + 1):
        if n <= p:
            break
        eq = np.zeros(n, dtype=bool)
        eq[p:] = a[p:] == a[:-p]
        d = np.diff(np.concatenate(([0], eq.astype(np.int8), [0])))
        starts, ends = np.flatnonzero(d == 1), np.flatnonzero(d == -1)
        for s, e in zip(starts, ends):
            s0 = s - p                           # the first copy of the template starts one period earlier
            tpl = m[s0:s0 + p]
            if not re.search(r"[A-Za-z]", tpl):      # a bare list of numbers ("# # # ...") is ordinary path data
                continue
            if e - s0 >= min_len and (best[s0:e] == 0).mean() > 0.5:
                runs.append((s0, e, p))
                best[s0:e] = np.where(best[s0:e] == 0, p, best[s0:e])
    # a loop glitches now and then (a 20-gram ban flips one character), which splits it into pieces: join runs of the
    # same period whose gap is at most two periods
    merged = []
    for s, e, p in sorted(runs):
        if merged and merged[-1][2] == p and s - merged[-1][1] <= 2 * p:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e), p)
        else:
            merged.append((s, e, p))
    return merged


def analyse(rec, min_chars):
    ps = rec["pieces"]
    text = "".join(ps)
    bounds = np.cumsum([0] + [len(p) for p in ps])           # token t covers chars bounds[t] .. bounds[t+1]
    m, src = mask(text)
    runs = periodic_runs(m)
    loop_char = np.zeros(len(text) + 1, dtype=bool)
    longest = None
    for s, e, p in runs:
        cs, ce = src[s], (src[e - 1] + 1 if e - 1 < len(src) else len(text))
        if ce - cs >= min_chars or (e - s) / p >= 100:   # long, or a short template repeated 100 times
            loop_char[cs:ce] = True
        if longest is None or ce - cs > longest[0]:
            longest = (int(ce - cs), p, round((e - s) / p, 1), m[s:s + p], int(cs))
    tok_loop = np.array([loop_char[bounds[t]:max(bounds[t] + 1, bounds[t + 1])].mean() >= 0.5 for t in range(len(ps))], dtype=np.int8)
    starts = re.findall(r'd="M(-?[\d.]+)[ ,](-?[\d.]+)', text) + re.findall(r"M(-?[\d.]+)[ ,](-?[\d.]+)", text)
    rep = Counter(starts)
    return {
        "file": rec["file"], "tokens": len(ps), "chars": len(text),
        "longest_run": {"chars": longest[0], "period": longest[1], "repeats": longest[2], "template": longest[3], "at_char": longest[4]} if longest else None,
        "loop_token_share": round(float(tok_loop.mean()), 4) if len(ps) else 0.0,
        "first_loop_token": int(np.argmax(tok_loop)) if tok_loop.any() else None,
        "repeated_starts": sum(c - 1 for c in rep.values() if c > 1),
        "top_start": rep.most_common(1)[0] if rep else None,
    }, tok_loop


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--min-chars", type=int, default=1500)
    ap.add_argument("--json")
    a = ap.parse_args()
    recs = pieces(a.files)
    out = []
    for rec in recs:
        info, lab = analyse(rec, a.min_chars)
        info["labels"] = lab.tolist()
        out.append(info)
        lr = info["longest_run"]
        print(f"{Path(info['file']).parent.name}/{Path(info['file']).stem:10s} {info['tokens']:6d} tok  loop share {info['loop_token_share']:.3f}"
              f"  longest {lr['chars'] if lr else 0:6d} ch p{lr['period'] if lr else 0:<3d} x{lr['repeats'] if lr else 0:<6} {repr(lr['template']) if lr else ''}"
              f"  repeated starts {info['repeated_starts']}")
    if a.json:
        Path(a.json).write_text(json.dumps(out))


if __name__ == "__main__":
    main()
