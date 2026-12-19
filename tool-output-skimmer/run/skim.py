"""Skim a tool output: keep the lines the skimmer scores highest, hide the rest behind a marker.

    python3 run/skim.py --onnx out/onnx_final/model_int8.onnx --query "why does the parser fail?" --file output.txt [--keep 0.5]
    cat output.txt | python3 run/skim.py --onnx ... --query "..." --threshold 0.0

Lines are scored as the mean token logit (the training scale). --keep F keeps the top fraction F of non-blank
lines; --threshold T keeps lines scoring above T. Hidden runs become one "[... N lines hidden ...]" line, and
the first and last line of the output are always kept so the shape of the output stays visible.
"""
import argparse, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))


def load(onnx_path, tok_name="jhu-clsp/ettin-encoder-17m"):
    import onnxruntime as ort
    from transformers import AutoTokenizer
    so = ort.SessionOptions(); so.intra_op_num_threads = 4
    return ort.InferenceSession(onnx_path, so), AutoTokenizer.from_pretrained(tok_name)


def score(sess, tok, query, lines, max_len=1024):
    from train import windows
    sc = np.full(len(lines), -1e9)
    for ids, spans, idx in windows({"query": query, "lines": lines}, tok, max_len):
        t = np.array([ids], dtype=np.int64)
        o = sess.run(None, {"ids": t, "mask": np.ones_like(t)})[0][0]
        for (st, en), j in zip(spans, idx):
            sc[j] = o[st:en].mean()
    return sc


def skim(lines, sc, keep=None, threshold=None):
    nb = [i for i, l in enumerate(lines) if l.strip()]
    if keep is not None:
        n = max(1, int(round(keep * len(nb))))
        sel = set(sorted(nb, key=lambda i: -sc[i])[:n])
    else:
        sel = {i for i in nb if sc[i] > threshold}
    sel |= {0, len(lines) - 1}
    out, hidden = [], 0
    for i, l in enumerate(lines):
        if i in sel:
            if hidden:
                out.append(f"[... {hidden} lines hidden ...]"); hidden = 0
            out.append(l)
        else:
            hidden += 1
    if hidden:
        out.append(f"[... {hidden} lines hidden ...]")
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--onnx", required=True); ap.add_argument("--query", required=True); ap.add_argument("--file")
    ap.add_argument("--keep", type=float); ap.add_argument("--threshold", type=float, default=0.0)
    a = ap.parse_args()
    text = Path(a.file).read_text() if a.file else sys.stdin.read()
    lines = text.split("\n")
    sess, tok = load(a.onnx)
    sc = score(sess, tok, a.query, lines)
    print("\n".join(skim(lines, sc, a.keep, None if a.keep else a.threshold)))
