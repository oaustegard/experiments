# Writes fixtures/small.safetensors (hand-written format, int8/int32/int64) and small.expect.json (values as decimal strings).
import json
import os
import struct

import numpy as np

d = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures"); os.makedirs(d, exist_ok=True)
t = {"w8": np.array([[-127, -1, 0, 1], [2, 127, -128, 5], [9, 8, 7, 6]], dtype="<i1"),
     "p32": np.array([-2**31, -1, 0, 2**31 - 1, 1000003], dtype="<i4"),
     "r64": np.array([-2**63, -(2**40) - 3, 0, 2**45 + 7, 2**63 - 1], dtype="<i8")}
hdr, off, blob = {"__metadata__": {"note": "ilogs-web sft fixture"}}, 0, b""
for k, a in t.items():
    b = a.tobytes(); dt = {"int8": "I8", "int32": "I32", "int64": "I64"}[a.dtype.name]
    hdr[k] = {"dtype": dt, "shape": list(a.shape), "data_offsets": [off, off + len(b)]}; off += len(b); blob += b
h = json.dumps(hdr).encode(); h += b" " * (-(8 + len(h)) % 8)
open(os.path.join(d, "small.safetensors"), "wb").write(struct.pack("<Q", len(h)) + h + blob)
json.dump({k: {"shape": list(a.shape), "values": [str(int(v)) for v in a.ravel()]} for k, a in t.items()},
          open(os.path.join(d, "small.expect.json"), "w"), indent=1)
# fixtures/pack/ (tiny manifest + 2 shards for the pack unit) was written by the snippet recorded in test/units/pack.js's header.
