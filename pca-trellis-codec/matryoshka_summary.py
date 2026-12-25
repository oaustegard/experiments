"""Bytes SAQ and RaBitQ need to equal Matryoshka truncation, from results/{matryoshka,saq,faiss}.jsonl.

    python3 matryoshka_summary.py [--chart]     writes results/matryoshka_summary.json, and results/matryoshka.png with --chart
"""
import json
import sys

from faiss_summary import HERE, bytes_for, front
from saq_summary import TUNED, read

SETS = {"quora-eg2": "100,000 Quora questions, EmbeddingGemma 2", "bsky-eg2q": "55,314 Bluesky posts, EmbeddingGemma 2", "fiqa-qwen": "57,638 finance passages, Qwen3 0.6B"}


def lines(data):
    m, s, f = read("matryoshka.jsonl"), read("saq.jsonl"), read("faiss.jsonl")
    cut = {c: sorted((r["bytes"], r["recall10"]) for r in m if r["data"] == data and r["codec"] == c) for c in ("float32", "int8")}
    return {**cut, "rabitq": sorted((r["total"], r["recall10"]) for r in f if r["data"] == data and r["family"] == "RaBitQ"),
            "saq": front([(r["total"], r["recall10"]) for r in s if r["data"] == data and r["codec"] in TUNED])}


def main():
    out = {}
    for data in SETS:
        L, out[data] = lines(data), {}
        for r in read("matryoshka.jsonl"):
            if r["data"] == data and r["codec"] == "float32" and r["dims"] in (256, 512):
                b = bytes_for(L["saq"], r["recall10"])
                out[data][f"dims_{r['dims']}"] = {"recall10": r["recall10"], "float32_bytes": r["bytes"], "saq_bytes": b, "times_smaller": round(r["bytes"] / b, 1),
                                                  "times_smaller_than_int8": round(r["dims"] / b, 1)}
        print(data, json.dumps(out[data]))
    (HERE / "results/matryoshka_summary.json").write_text(json.dumps(out, indent=1))
    if "--chart" in sys.argv:
        chart()


def chart():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    ink, soft, grid = "#191919", "#666666", "#e6e6e6"
    style = (("saq", "All dimensions, SAQ", "#f47230", "s"), ("rabitq", "All dimensions, RaBitQ in FAISS (1 to 4 bits)", "#257de0", "o"),
             ("int8", "Fewer dimensions, 8-bit integers", "#8e6bbf", "D"), ("float32", "Fewer dimensions, 32-bit floats", "#777777", "^"))
    plt.rcParams.update({"font.family": "sans-serif", "font.size": 11, "text.color": ink, "axes.labelcolor": soft, "xtick.color": soft, "ytick.color": soft})
    fig, axes = plt.subplots(1, 3, figsize=(13, 5.6), sharex=True, sharey=True)
    for ax, (data, title) in zip(axes, SETS.items()):
        L = lines(data)
        for s, label, color, mark in style:
            x, y = zip(*[p for p in L[s] if p[0] >= 30])
            ax.plot(x, y, color=color, lw=2, marker=mark, ms=7, mec="white", mew=1.2, label=label, zorder=3, clip_on=False)
        ax.set_title(title, loc="left", fontsize=11, color=ink, pad=8)
        ax.set_xscale("log")
        ax.set_xlim(30, 4300)
        ax.set_ylim(0, 1.0)
        ax.set_xticks([32, 128, 512, 2048], ["32", "128", "512", "2,048"])
        ax.minorticks_off()
        ax.grid(True, color=grid, lw=0.8)
        ax.set_axisbelow(True)
        for e in ("top", "right", "left"):
            ax.spines[e].set_visible(False)
        ax.spines["bottom"].set_color("#bdbdbd")
        ax.tick_params(length=0, labelleft=True)
        ax.set_xlabel("bytes per vector (log scale)")
    axes[0].set_ylabel("share of the true top 10 found")
    fig.suptitle("Fewer bits against fewer dimensions", x=0.05, y=0.98, ha="left", fontsize=15, fontweight="bold")
    h, lab = axes[0].get_legend_handles_labels()
    fig.legend(h, lab, loc="upper left", bbox_to_anchor=(0.042, 0.925), ncol=4, frameon=False, fontsize=10.5, labelcolor=ink, columnspacing=1.4, handletextpad=0.5)
    fig.subplots_adjust(left=0.055, right=0.985, top=0.78, bottom=0.105, wspace=0.13)
    fig.savefig(HERE / "results/matryoshka.png", dpi=170, facecolor="white")


if __name__ == "__main__":
    main()
