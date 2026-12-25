"""Write an index a browser can read: a JSON header line, the shared tables, then the packed vectors.

    python3 export.py quora-eg2 96 OUT.bin        also writes OUT.bin.check.json: 20 queries with Python's top 10
"""
import json
import sys

import numpy as np
from bench import load, top
from codec import PcaTrellis


def write(c, packed, path):
    top_int = 127
    scale = np.abs(c.V).max(0) / top_int
    head = {"n": len(packed), "d": len(c.mu), "axes": len(c.K), "codeBytes": c.B, "L": c.L,
            "f": [c.f.lo, c.f.step], "m": [c.m.lo, c.m.step]}
    raw = json.dumps(head).encode()
    raw += b" " * (-(len(raw) + 1) % 4) + b"\n"
    with open(path, "wb") as f:
        f.write(raw)
        f.writelines(a.astype("<f4").tobytes() for a in (c.mu, scale, c.amp, c.mult.astype(np.float32)))
        f.write(c.K.astype(np.uint8).tobytes())
        f.write(np.round(c.V / scale).astype(np.int8).T.tobytes())
        f.write(packed.tobytes())


if __name__ == "__main__":
    name, B, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    X, Q, _ = load(name)
    c = PcaTrellis(X, B)
    P = c.encode(X)
    write(c, P, out)
    S = c.scores(Q[:20], P)
    t = top(S, 10)
    json.dump({"queries": Q[:20].tolist(), "top": t.tolist(), "scores": np.take_along_axis(S, t, 1).tolist()}, open(out + ".check.json", "w"))
