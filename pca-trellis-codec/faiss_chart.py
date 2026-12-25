"""Draws results/faiss.png: recall@10 against bytes per vector, the trellis code, FAISS and remex on four collections.

    python3 faiss_chart.py        after faiss_summary.py's inputs exist
"""
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from faiss_summary import HERE, SETS, front, rows

INK, SOFT, GRID = "#191919", "#666666", "#e6e6e6"
SERIES = [("trellis", "PCA + trellis", "#257de0", "o"), ("faiss", "best of FAISS", "#f47230", "s"), ("remex", "remex as released", "#00b894", "^")]


def main():
    plt.rcParams.update({"font.family": "sans-serif", "font.size": 11, "text.color": INK, "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": SOFT})
    R = list(rows())
    fig, axes = plt.subplots(2, 2, figsize=(11, 8.6), sharex=True, sharey=True)
    for ax, (data, title) in zip(axes.flat, SETS.items()):
        for side, label, color, mark in SERIES:
            pts = [p for p in front([(r[4], r[6]) for r in R if r[0] == data and r[1] == side]) if 30 <= p[0] <= 420]
            x, y = zip(*pts)
            ax.plot(x, y, color=color, lw=2, marker=mark, ms=7, mec="white", mew=1.2, label=label, zorder=3, clip_on=False)
        ax.set_title(title, loc="left", fontsize=11.5, color=INK, pad=8)
        ax.set_xscale("log")
        ax.set_xlim(31, 420)
        ax.set_ylim(0.4, 1.0)
        ax.set_xticks([32, 64, 128, 256], ["32", "64", "128", "256"])
        ax.minorticks_off()
        ax.grid(True, color=GRID, lw=0.8)
        ax.set_axisbelow(True)
        for s in ("top", "right", "left"):
            ax.spines[s].set_visible(False)
        ax.spines["bottom"].set_color("#bdbdbd")
        ax.tick_params(length=0, labelbottom=True, labelleft=True)
    for ax in axes[1]:
        ax.set_xlabel("bytes per vector (log scale)")
    for ax in axes[:, 0]:
        ax.set_ylabel("recall@10")
    fig.suptitle("The trellis code finds more of the true top 10 than FAISS at the same size", x=0.065, y=0.985, ha="left", fontsize=15, fontweight="bold")
    fig.text(0.065, 0.937, "Share of the exact top 10 returned by a full scan of the compressed vectors. Shared tables are not counted.", fontsize=11, color=SOFT)
    h, l = axes[0, 0].get_legend_handles_labels()
    fig.legend(h, l, loc="upper left", bbox_to_anchor=(0.055, 0.93), ncol=3, frameon=False, fontsize=11.5, labelcolor=INK)
    fig.subplots_adjust(left=0.07, right=0.975, top=0.845, bottom=0.07, hspace=0.24, wspace=0.12)
    fig.savefig(HERE / "results/faiss.png", dpi=170, facecolor="white")


if __name__ == "__main__":
    main()
