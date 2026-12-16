"""Generate range-coder test vectors from ilogs/native/range.c (via ilogs._native).

Runs ONLY inside the jail, with the script passed inline (nobody cannot read the scratchpad):

    sh /home/user/claude-workspace/scripts/jail.sh -C /tmp/jail/ilogs -- \\
        python3 -c "exec(open('/tmp/jail/ilogs/gen_range.py').read())" > range_vec.jsonl

after copying this file to /tmp/jail/ilogs/gen_range.py. Writes 400 JSON lines to stdout:
{"lo": [...], "hi": [...], "data": hex, "pad": p, "win": [[width, pos], ...]}
Read the output before committing anything derived from it. test/codec/range.test.mjs
reads the file named by env RANGE_VEC.
"""
import json
import random
import sys
from array import array

sys.path.insert(0, "/tmp/jail/ilogs")
from ilogs import _native as N

TOTAL = 1 << 30
rng = random.Random(20261216)


def intervals(n, kind):
    lo, hi = [], []
    for _ in range(n):
        k = kind if kind != "mix" else rng.choice(["tiny", "big", "mid", "edge"])
        if k == "tiny":
            a = rng.randrange(0, TOTAL - 2)
            b = a + 2
        elif k == "big":
            a = rng.randrange(0, 1 << 12)
            b = TOTAL - rng.randrange(0, 1 << 12)
        elif k == "edge":
            a = rng.choice([0, TOTAL - 2, TOTAL // 2 - 1, TOTAL // 2, TOTAL // 4 - 1,
                            3 * TOTAL // 4 - 2, (1 << 21) + 1])
            b = min(TOTAL, a + rng.choice([2, 3, 4, 1 << 10]))
        else:
            w = 1 << rng.randrange(1, 30)
            a = rng.randrange(0, TOTAL - w)
            b = a + rng.randrange(2, w + 1) if w > 2 else a + 2
        lo.append(a)
        hi.append(b)
    return lo, hi


out = []
for t in range(400):
    kind = ["mix", "tiny", "big", "mid", "edge"][t % 5]
    n = rng.choice([1, 2, 7, 64, 500, 3000]) if t % 7 else 20000
    lo, hi = intervals(n, kind)
    e = N.encoder_new()
    N.encode_bounds(e, array("q", lo), array("q", hi))
    data, pad = N.terminate(e)
    d = N.decoder_new(data, pad)
    win = []
    w = array("d", [0.0, 0.0])
    one = array("i", [1])
    for a, b in zip(lo, hi):
        N.decoders_window([d], w)
        win.append([int(w[0]), int(w[1])])
        one[0] = 1
        N.decoders_accept([d], one, array("q", [a]), array("q", [b]))
        assert one[0] == 1
    out.append({"lo": lo, "hi": hi, "data": data.hex(), "pad": pad, "win": win})
for o in out:
    print(json.dumps(o, separators=(",", ":")))
