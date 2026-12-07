"""Round 3 table: results/small/*.json -> results/small/table.md and results/small/summary.json.

summary.json: {label: {n<n>: {arm: {mean, min, max, seeds, start}, paired: {"<arm>-lib8": mean gap, ...,
"loo-init-loo-frozen": ...}, n_yes_train: [...]}}} plus "pooled": the same paired gaps averaged over labels
and seeds at each n, with how many of the label-seed pairs were positive.
"""
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent.parent
D = HERE / "results" / "small"
ARMS = ["lib8", "lib2", "loo-frozen", "loo-init"]
PAIRS = [("lib2", "lib8"), ("loo-frozen", "lib8"), ("loo-init", "lib8"), ("loo-init", "loo-frozen")]
LABELS = ["topic", "sentiment", "shitpost", "sarcasm"]


def main():
    runs = defaultdict(dict)   # (label, n) -> seed -> doc
    for f in sorted(D.glob("*-n*-s*.json")):
        j = json.loads(f.read_text())
        if all(a in j["arms"] for a in ARMS):
            runs[(j["label"], j["n"])][j["seed"]] = j
    ns = sorted({n for _, n in runs})
    S = {"pooled": {}}
    pooled = defaultdict(list)
    for L in LABELS:
        S[L] = {}
        for n in ns:
            seeds = runs.get((L, n), {})
            if not seeds:
                continue
            e = {}
            for a in ARMS:
                v = [seeds[s]["arms"][a]["value"] for s in sorted(seeds)]
                e[a] = {"mean": float(np.mean(v)), "min": float(min(v)), "max": float(max(v)), "seeds": len(v),
                        "start": float(np.mean([seeds[s]["arms"][a]["start"] for s in sorted(seeds)]))}
            e["paired"] = {}
            for a, b in PAIRS:
                g = [seeds[s]["arms"][a]["value"] - seeds[s]["arms"][b]["value"] for s in sorted(seeds)]
                e["paired"][f"{a}-{b}"] = float(np.mean(g))
                pooled[(n, f"{a}-{b}")] += g
            e["n_yes_train"] = [seeds[s]["n_yes_train"] for s in sorted(seeds)]
            e["metric"] = seeds[min(seeds)]["arms"]["lib8"]["metric"]
            S[L][f"n{n}"] = e
    for (n, k), g in sorted(pooled.items()):
        S["pooled"].setdefault(f"n{n}", {})[k] = {"mean": float(np.mean(g)), "positive": int(sum(x > 0 for x in g)), "pairs": len(g)}
    (D / "summary.json").write_text(json.dumps(S, indent=1) + "\n")

    out = ["# Round 3 of the nested-rank experiment: a label trained from a few dozen answers", "",
           "Sky Labeler labels Bluesky posts with spikes: a small LoRA adapter on a frozen Ettin-17m encoder plus a decision head "
           "that scores each option. Its starters are 1,097 posts that Sonnet answered for five labels. Here a simulated user answers "
           "n posts drawn at random from the 873 starter posts outside the test set; 15% of them are held out to choose the best "
           "epoch, the rest train (10 epochs). Scores are on the 224 test posts: accuracy for Topic (12 options; always giving the "
           "most common topic scores 0.339) and Sentiment (4 options; always neutral scores 0.388), AUC for Shitpost and Sarcasm "
           "(0.5 is chance). At these n many runs score at or below those baselines, and an untrained start can score far below "
           "them because its head was never trained on the label's options. Write-up: ../../RESULTS.md, Round 3.", "",
           "Starts (each trains its LoRA, and its head unless frozen):", "",
           "- `lib8`: the mean of seven pretrained general-purpose spikes, cut to rank 8 by SVD, heads averaged (the start Sky Labeler used up to version 0.4).",
           "- `lib2`: the same mean cut to rank 2.",
           "- `loo-frozen`: a head trained on the other three labels (leave-one-out, so it never saw this label), frozen, and a fresh rank-2 LoRA.",
           "- `loo-init`: the same head and LoRA, with the head training too.", "",
           "Each cell is the mean over seeds, with the range and the untrained start's score.", ""]
    out.append("| label | n | seeds | " + " | ".join(f"{a} (range; start)" for a in ARMS) + " |")
    out.append("|---|---|---|" + "---|" * len(ARMS))
    for L in LABELS:
        for n in ns:
            e = S[L].get(f"n{n}")
            if e:
                out.append(f"| {L} | {n} | {e[ARMS[0]]['seeds']} | " + " | ".join(
                    f"{e[a]['mean']:.3f} ({e[a]['min']:.3f}-{e[a]['max']:.3f}; {e[a]['start']:.3f})" for a in ARMS) + " |")
    out += ["", "Paired gaps: the first start's score minus the second's on the same label, n and seed, averaged over labels and seeds; "
            "in brackets, how many of those pairs were positive. The average mixes accuracy and AUC gaps, so it shows direction "
            "more than size.", ""]
    out.append("| n | " + " | ".join(f"{a} - {b}" for a, b in PAIRS) + " |")
    out.append("|---|" + "---|" * len(PAIRS))
    for n in ns:
        pp = S["pooled"][f"n{n}"]
        out.append(f"| {n} | " + " | ".join(f"{pp[f'{a}-{b}']['mean']:+.3f} ({pp[f'{a}-{b}']['positive']} of {pp[f'{a}-{b}']['pairs']})" for a, b in PAIRS) + " |")
    (D / "table.md").write_text("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
