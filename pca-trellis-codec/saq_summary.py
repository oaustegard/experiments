"""Table and chart of SAQ against the trellis code, from results/saq.jsonl, results/cluster.jsonl and the trellis rows of results/bench.jsonl.

    python3 saq_summary.py              writes results/saq_summary.json
    python3 saq_summary.py --chart      also draws results/saq.png (needs matplotlib)
"""
import json
import sys

from faiss_summary import HERE, SETS, at, bytes_for, front

RELEASED = "SAQ"
TUNED = ("SAQ 1-byte factors", "SAQ 1-byte factors, more segments", "SAQ 1-byte factors, 4^b planner")


def read(name):
    return [json.loads(ln) for ln in (HERE / "results" / name).read_text().splitlines()]


def series(data, unit):
    """Best points per method. `bytes` counts one vector's code and side numbers, `total` also the shared tables."""
    def pts(rows, codecs):
        return front([(r[unit], r["recall10"]) for r in rows if r["data"] == data and r["codec"] in codecs])

    saq = read("saq.jsonl")
    return {"trellis": pts(read("bench.jsonl"), ("pca+trellis",)), "saq": pts(saq, TUNED), "saq_released": pts(saq, (RELEASED,)),
            "trellis_256": pts(read("cluster.jsonl"), ("pca+trellis, 256 clusters",)), "saq_256": pts(saq, tuple(f"{t}, 256 clusters" for t in TUNED))}


def main():
    out = {}
    for data in SETS:
        o = out[data] = {}
        for unit in ("bytes", "total"):
            F = series(data, unit)
            u = o[unit] = {f"at_{b}": {s: at(f, b) for s, f in F.items()} for b in (50, 66, 98, 130, 194)}
            for rec in (0.8, 0.85, 0.9, 0.95):
                b = {s: bytes_for(f, rec) for s, f in F.items()}
                for new, old in (("trellis", "saq"), ("trellis", "saq_released"), ("trellis_256", "saq_256")):
                    b[f"{new}_saves_vs_{old}_pct"] = round(100 * (1 - b[new] / b[old]), 1) if b[new] and b[old] else None
                u[f"bytes_for_{round(100 * rec)}"] = b
        print("\n" + data)
        for unit, u in o.items():
            for k, v in u.items():
                print(f"  {unit:5} {k:14}", {a: b for a, b in v.items()})
    (HERE / "results/saq_summary.json").write_text(json.dumps(out, indent=1))
    if "--chart" in sys.argv:
        chart()


def chart():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    ink, soft, grid = "#191919", "#666666", "#e6e6e6"
    style = (("trellis", "PCA + trellis", "#257de0", "o"), ("saq", "SAQ, modified", "#f47230", "s"), ("saq_released", "SAQ, authors' settings", "#00b894", "^"))
    plt.rcParams.update({"font.family": "sans-serif", "font.size": 11, "text.color": ink, "axes.labelcolor": soft, "xtick.color": soft, "ytick.color": soft})
    fig, axes = plt.subplots(2, 2, figsize=(11, 8.6), sharex=True, sharey=True)
    for ax, (data, title) in zip(axes.flat, SETS.items()):
        F = series(data, "bytes")
        for s, label, color, mark in style:
            x, y = zip(*[p for p in F[s] if p[0] >= 30 and p[1] >= 0.4])
            ax.plot(x, y, color=color, lw=2, marker=mark, ms=7, mec="white", mew=1.2, label=label, zorder=3, clip_on=False)
        ax.set_title(title, loc="left", fontsize=11.5, color=ink, pad=8)
        ax.set_xscale("log")
        ax.set_xlim(31, 290)
        ax.set_ylim(0.4, 1.0)
        ax.set_xticks([32, 64, 128, 256], ["32", "64", "128", "256"])
        ax.minorticks_off()
        ax.grid(True, color=grid, lw=0.8)
        ax.set_axisbelow(True)
        for e in ("top", "right", "left"):
            ax.spines[e].set_visible(False)
        ax.spines["bottom"].set_color("#bdbdbd")
        ax.tick_params(length=0, labelbottom=True, labelleft=True)
    for ax in axes[1]:
        ax.set_xlabel("bytes per vector (log scale)")
    for ax in axes[:, 0]:
        ax.set_ylabel("recall@10")
    fig.suptitle("Recall at each size: the trellis code and SAQ", x=0.065, y=0.985, ha="left", fontsize=15, fontweight="bold")
    fig.text(0.065, 0.937, "Share of the exact top 10 returned by a full scan of the compressed vectors. Shared tables are not counted.", fontsize=11, color=soft)
    h, lab = axes[0, 0].get_legend_handles_labels()
    fig.legend(h, lab, loc="upper left", bbox_to_anchor=(0.055, 0.93), ncol=3, frameon=False, fontsize=11.5, labelcolor=ink)
    fig.subplots_adjust(left=0.07, right=0.975, top=0.845, bottom=0.07, hspace=0.24, wspace=0.12)
    fig.savefig(HERE / "results/saq.png", dpi=170, facecolor="white")


if __name__ == "__main__":
    main()
