"""Write the files the page reads, and upload them to R2 under models/exact-allpairs/."""
import argparse, json, sys, os
from pathlib import Path
import numpy as np

sys.path.insert(0, "/home/user/claude-workspace/scripts")

ROOT = Path(__file__).resolve().parent.parent


def labels(rows_jsonl, posts_json, index_json):
    """Row -> [author index, rkey], plus the author table, for linking to bsky.app."""
    posts = json.loads(Path(posts_json).read_text())
    idx = json.loads(Path(index_json).read_text())
    out = []
    for line in Path(rows_jsonl).open():
        p = json.loads(line)["post"]
        out.append(posts[p])
    return {"authors": [[a["did"], a["handle"]] for a in idx["authors"]],
            "rows": out,
            "source": idx["source"], "built": idx["built"]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vectors", required=True)
    ap.add_argument("--rows-jsonl", required=True)
    ap.add_argument("--posts-json", required=True)
    ap.add_argument("--index-json", required=True)
    ap.add_argument("--dest", required=True)
    ap.add_argument("--upload", action="store_true")
    a = ap.parse_args()

    d = Path(a.dest); d.mkdir(parents=True, exist_ok=True)
    X = np.ascontiguousarray(np.load(a.vectors), dtype=np.float32)
    n, dim = X.shape
    (d / "vecs.f32.bin").write_bytes(X.tobytes())

    g = np.load(ROOT / "results" / "exact_k10.npz")
    (d / "exact_idx.u32.bin").write_bytes(g["idx"].astype(np.uint32).tobytes())
    (d / "exact_score.f32.bin").write_bytes(g["score"].astype(np.float32).tobytes())
    for arm in ("remex1", "remex2", "remex4", "int8"):
        p = ROOT / "results" / f"approx_{arm}_idx.npy"
        if p.exists():
            (d / f"approx_{arm}_idx.u32.bin").write_bytes(
                np.load(p).astype(np.int64).clip(0).astype(np.uint32).tobytes())

    lab = labels(a.rows_jsonl, a.posts_json, a.index_json)
    (d / "labels.json").write_text(json.dumps(lab, separators=(",", ":")))

    hist = np.load(ROOT / "results" / "pair_distribution.npz")
    (d / "hist.json").write_text(json.dumps(
        {"hist": hist["hist"].tolist(), "centres": [round(float(c), 4) for c in hist["centres"]]},
        separators=(",", ":")))

    meta = {
        "n": n, "d": dim, "k": 10, "dtype": "f32",
        "corpus": "55,314 post snippets from Oskar's 'Artificial (and real) Intelligence' "
                  "Bluesky list, embedded with EmbeddingGemma 2 (q4 ONNX), 768d, unit norm",
        "embeddings": "R2 embeddings/bsky-ai-list/embeddinggemma-2-q4/query-targets-v1 gpu_posts.eg2.npy",
        "cpu": json.loads((ROOT / "results" / "cpu_timing.json").read_text()),
        "pairs": json.loads((ROOT / "results" / "pair_distribution.json").read_text()),
        "approx": json.loads((ROOT / "results" / "approx_arms.json").read_text()),
    }
    for extra in ("structure.json", "dedup.json", "verify_f64.json", "gpu_timing.json"):
        p = ROOT / "results" / extra
        if p.exists():
            meta[extra[:-5]] = json.loads(p.read_text())
    (d / "meta.json").write_text(json.dumps(meta, separators=(",", ":")))

    for f in sorted(d.iterdir()):
        print(f"{f.name:28s} {f.stat().st_size:>12,} B")

    if a.upload:
        from embstore import _put  # noqa: E402  (writes with CF_API_TOKEN)
        ct = {".bin": "application/octet-stream", ".json": "application/json"}
        for f in sorted(d.iterdir()):
            _put(f"models/exact-allpairs/{f.name}", f, ct[f.suffix])
            print("put", f.name, flush=True)


if __name__ == "__main__":
    main()
