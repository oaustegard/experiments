"""The sweep as a Markdown table for RESULTS.md, from results/sweep.json (run/score.py) and the pack sizes.

    python3 run/sweep_table.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
sw = json.loads((HERE.parent / "results" / "sweep.json").read_text())
CATS = [("text_block", "text"), ("title", "titles"), ("equation_isolated", "formulas"), ("table", "tables")]


PARTS = ("tab", "head", "vis", "prj", "dec")
PARAMS = {k: v["params"] for k, v in sw["all=r127"]["sizes"].items()}   # quantized parameters per part


def parse(scheme):   # same notation as run/quant.py parse()
    spec = {k: "bf16" for k in PARTS}
    if scheme != "bf16":
        for item in scheme.split(","):
            part, _, x = item.partition("=")
            for k in (PARTS if part == "all" else (part,)):
                spec[k] = x
    return spec


def stored_mb(scheme):
    """Bytes a pack of this scheme stores for its quantized parts (codes plus scales), plus the int8 pack's
    remainder (norms, biases, embeddings), in MB. Exact for the built packs up to row-scale rounding."""
    per = {"bf16": 2.0, "r127": 1.0}
    b = 0.0
    for k, x in parse(scheme).items():
        if x in per:
            b += per[x] * PARAMS[k]
        else:
            g = int(x[1:x.index("r")])
            b += PARAMS[k] * (0.5 + 2 / g)
    rest = json.loads((HERE.parent / "out" / "packs" / "int8" / "manifest.json").read_text())["bytes"] - sum(PARAMS.values())
    return (b + rest) / 1e6


def label(s):
    return {"bf16": "bf16 (original)", "all=r127": "all int8", "all=g32r7": "all 4-bit (shipped default)"}.get(s, s)


rows = ["| scheme | pack MB | " + " | ".join(n for _, n in CATS) + " | all | identical to bf16 | diff. vs bf16 [95% CI] |",
        "|---|---:|" + "---:|" * (len(CATS) + 2) + "---|"]
for s, t in sw.items():
    a = t["agg"]
    cells = [f"{a[c]['score']:.3f}" if c in a else "-" for c, _ in CATS]
    al = a["all"]
    d = al.get("diff_base")
    dtxt = "0" if s == "bf16" else f"{d[0]:+.4f} [{d[1]:+.4f}, {d[2]:+.4f}]" if d else "-"
    rows.append(f"| {label(s)} | {stored_mb(s):,.0f} | " + " | ".join(cells) + f" | {al['score']:.3f} | {al['same_ids']:.0%} | {dtxt} |")
print("\n".join(rows))
