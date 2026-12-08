"""Loop direction in the residual stream, from the capture runs (loops/submit.py --capture ...), the Monad way.

    python3 loops/direction.py out/loops/results/loopscap-* [--out out/loops/direction.npz] [--sink sink.npy]

Each capture row r of an image holds the residual after a layer at the decode step whose input is token r*every - 1
(it predicts token r*every). Rows are labelled from loops/label.py's per-token labels at that input token:
  positive  the token is inside a soft loop of a run that hit the token cap (the degenerate kind)
  negative  every token of a run that ended with eos (its legitimate <use>/sprite repetition included), and the
            tokens of a capped run before its first loop
  dropped   non-loop tokens of a capped run after the loop began (a loop's glitches and breaks)
Per layer: diff-of-means direction (unit), its AUROC on held-out images (leave one image out), and its cosine with the
sink vector when one is given (the residual of token 0, which Monad's direction leaned on; project it out with --sink).
"""
import argparse, json, sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import label as LB   # noqa: E402

BRIDGE = Path("/home/user/claude-workspace/.spokes/gpu-bridge-comms")


def auroc(pos, neg):
    s = np.concatenate([pos, neg]); y = np.concatenate([np.ones(len(pos)), np.zeros(len(neg))])
    r = np.empty(len(s)); r[np.argsort(s, kind="mergesort")] = np.arange(1, len(s) + 1)
    return (r[y == 1].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)) if len(pos) and len(neg) else None


def load(dirs, cap_tokens):
    imgs = []
    for d in map(Path, dirs):
        rj = d / "result.json" if (d / "result.json").exists() else BRIDGE / "results" / d.name / "result.json"
        items = json.loads(rj.read_text())["outputs"]["items"]
        for it in items:
            ids_f, cap_f = d / f"ids_{it['key']}.npy", d / f"cap_{it['key']}.npy"
            if not cap_f.exists():
                continue
            rec = LB.pieces([ids_f])[0]
            info, lab = LB.analyse(rec, 1500)
            c = it["capture"]
            cap = np.load(cap_f).view(np.float16).astype(np.float32).reshape(len(c["layers"]), c["rows"], c["H"])
            n, ev = len(lab), c["every"]
            rows = np.arange(1, c["rows"]); rows = rows[rows * ev <= n]          # row r reads input token r*ev - 1
            tok = rows * ev - 1
            capped = it.get("stopped") != "eos" and n >= cap_tokens
            first = info["first_loop_token"]
            if capped:
                y = np.where(lab[tok] == 1, 1, np.where(first is None or tok < (first or 0), 0, -1))
            else:
                y = np.zeros(len(tok), dtype=int)
            imgs.append({"name": it["name"], "layers": c["layers"], "every": ev, "x": cap[:, rows], "y": y, "capped": capped, "tokens": n, "share": info["loop_token_share"]})
    return imgs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dirs", nargs="+")
    ap.add_argument("--cap-tokens", type=int, default=31708)
    ap.add_argument("--sink", help=".npy [layers, H] residual of token 0 at the captured layers, to project out")
    ap.add_argument("--position", action="store_true", help="also project out a position direction (the residual's covariance with log token position in the runs that ended with eos), which the raw loop direction partly carries")
    ap.add_argument("--out")
    a = ap.parse_args()
    imgs = load(a.dirs, a.cap_tokens)
    layers = imgs[0]["layers"]
    for im in imgs:
        print(f"{im['name']:24s} {im['tokens']:6d} tok  {'capped' if im['capped'] else 'eos   '}  share {im['share']:.3f}  rows +{(im['y'] == 1).sum():4d} -{(im['y'] == 0).sum():4d}")
    sink = np.load(a.sink) if a.sink else None
    dirs = {}
    for li, L in enumerate(layers):
        X = [im["x"][li] for im in imgs]; Y = [im["y"] for im in imgs]
        def fit(idx):
            P = np.concatenate([X[i][Y[i] == 1] for i in idx]); N = np.concatenate([X[i][Y[i] == 0] for i in idx])
            if not len(P) or not len(N):
                return None
            v = P.mean(0) - N.mean(0)
            for u in drop(idx):
                v = v - (v @ u) * u
            return v / np.linalg.norm(v)
        def drop(idx):   # orthonormal directions to project out: the sink, then position (fitted on idx only)
            us = []
            if sink is not None:
                us.append(sink[li] / np.linalg.norm(sink[li]))
            if a.position:
                E = [i for i in idx if not imgs[i]["capped"]]
                Xe = np.concatenate([X[i] for i in E]); t = np.log(np.concatenate([(np.arange(len(Y[i])) + 1) * imgs[i]["every"] for i in E]))
                q = ((Xe - Xe.mean(0)) * (t - t.mean())[:, None]).mean(0)
                for u in us:
                    q = q - (q @ u) * u
                us.append(q / np.linalg.norm(q))
            return us
        v = fit(range(len(imgs)))
        P_ = np.concatenate([X[i][Y[i] == 1] for i in range(len(imgs))]); N_ = np.concatenate([X[i][Y[i] == 0] for i in range(len(imgs))])
        raw = P_.mean(0) - N_.mean(0); raw /= np.linalg.norm(raw)   # before the sink is projected out
        held = []   # leave one image out: score its rows with the direction fitted on the rest
        for i in range(len(imgs)):
            w = fit([j for j in range(len(imgs)) if j != i])
            if w is not None:
                held.append((X[i][Y[i] == 1] @ w, X[i][Y[i] == 0] @ w))
        au = auroc(np.concatenate([h[0] for h in held]), np.concatenate([h[1] for h in held]))
        # the eos runs alone: does the direction stay low on legitimate output?
        eos = np.concatenate([X[i] @ v for i in range(len(imgs)) if not imgs[i]["capped"]])
        pos = np.concatenate([X[i][Y[i] == 1] @ v for i in range(len(imgs))])
        neg = np.concatenate([X[i][Y[i] == 0] @ v for i in range(len(imgs))])
        mn = np.concatenate([X[i][Y[i] >= 0] for i in range(len(imgs))]).mean(0)
        cs = f"  cos(raw, sink) {float(raw @ sink[li] / np.linalg.norm(sink[li])):+.2f}" if sink is not None else ""
        print(f"layer {L:2d}  held-out AUROC {au:.3f}  proj +{pos.mean():7.2f} -{neg.mean():7.2f} eos {eos.mean():7.2f}"
              f"  cos(mean) {float(v @ mn / np.linalg.norm(mn)):+.2f}{cs}")
        dirs[f"L{L}"] = v.astype(np.float32)
    if a.out:   # L<layer>: unit loop direction in the residual after that layer
        np.savez(a.out, **dirs)
        print("wrote", a.out)


if __name__ == "__main__":
    main()
