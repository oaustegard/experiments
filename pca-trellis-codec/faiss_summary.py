"""Tables of FAISS against the trellis code, from results/faiss.jsonl and the trellis and remex rows of results/bench.jsonl.

    python3 faiss_summary.py        writes results/faiss_summary.json
"""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SETS = {"quora-eg2": "100,000 Quora questions, EmbeddingGemma 2", "bsky-eg2q": "55,314 Bluesky posts, EmbeddingGemma 2",
        "fiqa-bge": "57,638 finance passages, BGE base", "fiqa-qwen": "57,638 finance passages, Qwen3 0.6B"}


def rows():
    """(data, side, family, spec, code bytes, bytes with tables, recall@10)"""
    for r in map(json.loads, (HERE / "results/bench.jsonl").read_text().splitlines()):
        if r["data"] in SETS and (r["codec"] == "pca+trellis" or r["codec"].startswith(("remex", "pca-opq"))):
            side = "trellis" if r["codec"] == "pca+trellis" else "remex" if r["codec"].startswith("remex") else "faiss +2"
            fam = "PCA+OPQ+PQ +2" if side == "faiss +2" else side
            yield r["data"], side, fam, r["codec"], r["bytes"], r["total"], r["recall10"]
    for r in map(json.loads, (HERE / "results/faiss.jsonl").read_text().splitlines()):
        yield r["data"], "faiss +2" if r["family"].endswith("+2") else "faiss", r["family"], r["spec"], r["code"], r["total"], r["recall10"]


def front(pts):
    """The best points, by bytes: no other point, and no straight line between two others on a log scale of bytes, lies above them."""
    out = []
    for p in sorted(pts, key=lambda p: (p[0], -p[1])):
        if out and p[1] <= out[-1][1]:
            continue
        while len(out) > 1 and (out[-1][1] - out[-2][1]) * np.log(p[0] / out[-2][0]) <= (p[1] - out[-2][1]) * np.log(out[-1][0] / out[-2][0]):
            out.pop()
        out.append(p)
    return out


def at(pts, by):
    x, y = [p[0] for p in pts], [p[1] for p in pts]
    return round(float(np.interp(np.log(by), np.log(x), y)), 4) if x[0] <= by <= x[-1] else None


def bytes_for(pts, rec):
    x, y = [p[0] for p in pts], [p[1] for p in pts]
    return round(float(np.exp(np.interp(rec, y, np.log(x)))), 1) if y[0] <= rec <= y[-1] else None


def main():
    R, out = list(rows()), {}
    for data in SETS:
        o = out[data] = {}
        for unit, col in (("code", 4), ("total", 5)):
            F = {s: front([(r[col], r[6], r[2], r[3]) for r in R if r[0] == data and r[1] in (("faiss", "faiss +2") if s == "faiss any" else (s,))])
                 for s in ("trellis", "faiss", "faiss any", "remex")}
            u = o[unit] = {}
            for by in (66, 98, 130, 194):
                u[f"at_{by}"] = {s: at(f, by) for s, f in F.items()} | {"faiss_best": max((r for r in R if r[0] == data and r[1] == "faiss" and r[col] <= by * 1.03), key=lambda r: r[6])[2:7]}
            for rec in (0.8, 0.85, 0.9):
                b = {s: bytes_for(f, rec) for s, f in F.items()}
                u[f"bytes_for_{round(100 * rec)}"] = b | {"saved_vs_faiss_pct": round(100 * (1 - b["trellis"] / b["faiss"]), 1) if b["faiss"] else None,
                                             "saved_vs_faiss_any_pct": round(100 * (1 - b["trellis"] / b["faiss any"]), 1) if b["faiss any"] else None}
            u["faiss_front"] = [p for p in F["faiss"]]
    (HERE / "results/faiss_summary.json").write_text(json.dumps(out, indent=1))
    for d, o in out.items():
        print("\n" + d)
        for unit, u in o.items():
            for k, v in u.items():
                if k != "faiss_front":
                    print(f"  {unit:5} {k:15} {v}")
            print("  front", [(p[0], p[1], p[2], p[3]) for p in u["faiss_front"]])


if __name__ == "__main__":
    main()
