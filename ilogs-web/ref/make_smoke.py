#!/usr/bin/env python3
"""Cut the committed smoke subset out of a golden dump (DESIGN.md 5.1): scenario A, layer 0 and the row taps, only the
rows of the first two steps (both full-tap steps). Reads and writes the dump's own format (safetensors + index.json).

    python3 ref/make_smoke.py golden test/golden-smoke
"""
import hashlib
import json
import os
import sys

import numpy as np

DT = {"I8": "<i1", "I32": "<i4", "I64": "<i8"}
ST = {"<i1": "I8", "|i1": "I8", "<i4": "I32", "<i8": "I64"}


def load(src, idx, name):
    v = idx["tensors"][name]
    with open(os.path.join(src, v["file"]), "rb") as f:
        f.seek(v["offset"])
        b = f.read(v["nbytes"])
    return np.frombuffer(b, DT[v["dtype"]]).reshape(v["shape"])


def write(path, tensors):
    hdr, off, info = {}, 0, {}
    for k, a in tensors.items():
        hdr[k] = {"dtype": ST[a.dtype.str], "shape": list(a.shape), "data_offsets": [off, off + a.nbytes]}
        info[k] = {"dtype": ST[a.dtype.str], "shape": list(a.shape), "offset": off, "nbytes": a.nbytes,
                   "sha256": hashlib.sha256(a.tobytes()).hexdigest()}
        off += a.nbytes
    h = json.dumps(hdr, separators=(",", ":")).encode()
    h += b" " * (-len(h) % 8)
    with open(path, "wb") as f:
        f.write(len(h).to_bytes(8, "little"))
        f.write(h)
        for a in tensors.values():
            f.write(np.ascontiguousarray(a).tobytes())
    for v in info.values():
        v["offset"] += 8 + len(h)
    return info


def main(src, dst, steps=2):
    with open(os.path.join(src, "index.json")) as f:
        idx = json.load(f)
    meta = idx["scenarios"]["A"]
    nrows = meta["step_offsets"][steps]
    full_idx = load(src, idx, "A/L0/full_idx")
    keep_full = int((full_idx < nrows).sum())
    out = {}
    for name in idx["tensors"]:
        if not (name.startswith("A/rows/") or name.startswith("A/L0/")):
            continue
        a = load(src, idx, name)
        if name.endswith("/full_idx"):
            a = a[:keep_full]
        elif name.startswith("A/rows/") or name.split("/")[2] in ("x_in", "x_out", "K8", "V8", "cslot") and "/full/" not in name:
            a = a[:nrows]
        else:
            a = a[:keep_full]
        out[name] = a
    os.makedirs(dst, exist_ok=True)
    info = write(os.path.join(dst, "A_smoke.safetensors"), dict(sorted(out.items())))
    m = dict(meta, steps=steps, rows=nrows, full_rows=keep_full, layers=[0],
             full_steps=[s for s in meta["full_steps"] if s < steps], step_offsets=meta["step_offsets"][:steps + 1],
             resets=[r for r in meta["resets"] if r[0] < steps])
    m["layer_cfg"] = {"0": meta["layer_cfg"]["0"]}
    index = {k: idx[k] for k in ("format", "dtype_note", "model")}
    index.update(scenarios={"A": m}, files={"A_smoke.safetensors": sum(v["nbytes"] for v in info.values())},
                 tensors={k: dict(file="A_smoke.safetensors", **v) for k, v in info.items()})
    with open(os.path.join(dst, "index.json"), "w") as f:
        json.dump(index, f, indent=1)
    print(f"{len(out)} tensors, {nrows} rows, {keep_full} full rows, "
          f"{os.path.getsize(os.path.join(dst, 'A_smoke.safetensors')) / 1e6:.2f} MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
