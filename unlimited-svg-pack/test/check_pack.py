"""Check a pack against the checkpoint, tensor by tensor (VERIFY 1 of the pack task).

    /home/user/venvs/usvg/bin/python test/check_pack.py --pack out/packs/q4 [--n 20] [--seed 0]

Picks N records at random (always an expert gate|up stack, an expert down stack, the token table, a SAM conv and a
vector, the rest drawn from all records), rebuilds each from the checkpoint with run/quant.py (quant.codes then
quant.dequant on the full fused matrix) and compares with what the pack stores:
  - the stored codes and scales dequantized with quant.dequant must equal the reference exactly (max |diff| 0), and
    the codes and scales themselves must be identical;
  - biases and vectors must equal the checkpoint's bf16 values as float32.
Also checks the layout: 4-byte aligned, non-overlapping arrays inside weights.bin; every array in exactly one shard;
shards contiguous over [0, bytes); each shard's gunzipped content equals its slice of weights.bin (sha256).
Writes the chosen names to test/pack_check_names.json for test/check_pack.mjs. Exit 1 on any mismatch.
"""
import argparse
import gzip
import hashlib
import json
import os
import random
import re
import sys
from pathlib import Path

import numpy as np
import torch
from safetensors import safe_open

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "run"))
import quant  # noqa: E402

SRC = Path(os.environ.get("USVG_MODEL") or ROOT.parents[1] / "models" / "usvg")
NP = {"int8": np.int8, "uint8": np.uint8, "float16": np.float16, "float32": np.float32, "bfloat16": np.uint16}


def read(mm, d):
    return np.frombuffer(mm, dtype=NP[d["dtype"]], count=int(np.prod(d["dims"])), offset=d["offset"]).reshape(d["dims"])


def source_keys(name):
    """Checkpoint tensor names a matrix record is built from, by the naming rule alone."""
    m = re.fullmatch(r"model\.layers\.(\d+)\.mlp\.experts\.(gate_up|down)_proj", name)
    if m:
        ps = ("gate", "up") if m[2] == "gate_up" else ("down",)
        return [f"model.layers.{m[1]}.mlp.experts.{e}.{p}_proj.weight" for e in range(64) for p in ps]
    m = re.fullmatch(r"(model\.layers\.\d+\.self_attn)\.qkv_proj", name)
    if m:
        return [f"{m[1]}.{x}_proj.weight" for x in "qkv"]
    m = re.fullmatch(r"(model\.layers\.\d+\.mlp(?:\.shared_experts)?)\.gate_up_proj", name)
    if m:
        return [f"{m[1]}.{x}_proj.weight" for x in ("gate", "up")]
    return [name + ".weight"]


def decode(mm, rec, r0, r1):
    """float32 [r1-r0, K] and the (codes, scales) the pack stores for rows r0:r1, from the stored bytes only."""
    N, K = rec["N"], rec["K"]
    if rec["fmt"] == "bf16":
        bits = np.array(read(mm, rec["w"])[r0:r1]).astype(np.uint32) << 16
        return torch.from_numpy(bits.view(np.float32)), None, None
    if rec["fmt"] == "q4":
        w = np.array(read(mm, rec["w"])[r0:r1])
        c = np.empty((r1 - r0, K), np.int8)
        c[:, 0::2] = (w & 15).astype(np.int8) - 8
        c[:, 1::2] = (w >> 4).astype(np.int8) - 8
        s = np.array(read(mm, rec["s"])[r0:r1]).astype(np.float32)
    elif rec["fmt"] == "i8":
        c = np.array(read(mm, rec["w"])[r0:r1])
        s = np.array(read(mm, rec["s"])[r0:r1]).reshape(-1, 1)
    else:
        raise ValueError(rec["fmt"])
    ct, st = torch.from_numpy(c), torch.from_numpy(s)
    return quant.dequant(ct, st, K, (r1 - r0, K)), ct, st


def check_record(f, mm, man, name, chunk):
    """chunk: weights per quantization call (None = the whole fused matrix at once, as the pack contract reads; chunking by rows gives the same codes because every scale covers a group inside one row)."""
    rec = man["tensors"][name]
    if "offset" in rec:                      # vector
        stored = read(mm, rec)
        ref = f.get_tensor(name).float().numpy()
        ok = stored.shape == ref.shape and np.array_equal(stored, ref)
        return ok, 0.0 if ok else float("nan"), f"vector {list(stored.shape)}"
    keys = source_keys(name)
    w = torch.cat([f.get_tensor(k).float().reshape(f.get_slice(k).get_shape()[0], -1) for k in keys], 0)
    assert (w.shape[0], w.shape[1]) == (rec["N"], rec["K"]), (name, tuple(w.shape), rec["N"], rec["K"])
    part = quant.part_of(keys[0])
    assert part == rec["part"], (name, part, rec["part"])
    sp = quant.parse(man["scheme"])[part]
    N, K = rec["N"], rec["K"]
    step = N if not chunk else max(1, chunk // K)
    diff, same_codes = 0.0, True
    for r0 in range(0, N, step):
        r1 = min(N, r0 + step)
        deq_stored, c_st, s_st = decode(mm, rec, r0, r1)
        if sp == "bf16":
            ref = w[r0:r1]
        else:
            c, s, Kc, _ = quant.codes(w[r0:r1], sp)
            ref = quant.dequant(c, s, Kc, (r1 - r0, K))
            same_codes = same_codes and bool(torch.equal(c, c_st)) and bool(torch.equal(s.reshape(s_st.shape), s_st))
        if tuple(deq_stored.shape) != tuple(ref.shape):
            return False, float("nan"), "shape differs"
        diff = max(diff, float((deq_stored - ref).abs().max()))
    ok = diff == 0.0 and same_codes
    if "b" in rec:
        bias = f.get_tensor(name + ".bias").float().numpy()
        ok = ok and np.array_equal(read(mm, rec["b"]), bias)
    return ok, diff, f"{rec['fmt']} {N}x{K} spec {sp}" + ("" if same_codes else " CODES DIFFER")


def pick(man, n, rng):
    recs = list(man["tensors"])
    vec = [k for k in recs if "offset" in man["tensors"][k]]
    mat = [k for k in recs if "offset" not in man["tensors"][k]]
    want = [
        [k for k in mat if re.search(r"\.mlp\.experts\.gate_up_proj$", k)],
        [k for k in mat if re.search(r"\.mlp\.experts\.down_proj$", k)],
        [k for k in mat if k == "model.embed_tokens"],
        [k for k in mat if re.search(r"sam_model\.(patch_embed\.proj|neck\.[02]|net_[23])$", k)],
        vec,
    ]
    chosen = []
    for pool in want:
        if pool:
            chosen.append(rng.choice(pool))
        elif not man.get("partial"):
            raise SystemExit("pack lacks a required record kind")
    # the rest: about two matrices to every vector (a plain draw from all records would be mostly vectors)
    rest_mat = [k for k in mat if k not in chosen]
    rest_vec = [k for k in vec if k not in chosen]
    rng.shuffle(rest_mat)
    rng.shuffle(rest_vec)
    k_vec = max(0, (n - len(chosen)) // 3)
    chosen += rest_mat[: max(0, n - len(chosen) - k_vec)] + rest_vec[:k_vec]
    return chosen


def check_layout(man, pack):
    ok = True
    ls = []
    for name, rec in man["tensors"].items():
        for leaf, d in ([(name, rec)] if "offset" in rec else [(f"{name}.{k}", rec[k]) for k in "wsb" if k in rec]):
            if d["offset"] % 4:
                print("  unaligned", leaf); ok = False
            ls.append((d["offset"], d["length"], leaf))
    ls.sort()
    for (o1, l1, n1), (o2, l2, n2) in zip(ls, ls[1:]):
        if o1 + l1 > o2:
            print("  overlap", n1, n2); ok = False
    if ls and ls[-1][0] + ls[-1][1] > man["bytes"]:
        print("  array past the end"); ok = False
    sh = man.get("shards")
    if not sh:
        print("  no shards in the manifest"); return False
    held = {}
    pos = 0
    for i, s in enumerate(sh):
        if s["offset"] != pos:
            print("  shard", i, "not contiguous"); ok = False
        pos = s["offset"] + s["bytes"]
        for t in s["tensors"]:
            if t in held:
                print("  array in two shards", t); ok = False
            held[t] = i
    if pos != man["bytes"]:
        print("  shards end at", pos, "not", man["bytes"]); ok = False
    for o, l, leaf in ls:
        i = held.get(leaf)
        if i is None or not (sh[i]["offset"] <= o and o + l <= sh[i]["offset"] + sh[i]["bytes"]):
            print("  array not inside its shard", leaf); ok = False
    if set(held) != {l for _, _, l in ls}:
        print("  shard lists do not match the manifest's arrays"); ok = False
    with open(pack / "weights.bin", "rb") as f:
        for i, s in enumerate(sh):
            h1 = hashlib.sha256()
            f.seek(s["offset"])
            left = s["bytes"]
            while left:
                b = f.read(min(left, 1 << 24))
                h1.update(b); left -= len(b)
            raw = gzip.decompress((pack / s["file"]).read_bytes())
            if len(raw) != s["bytes"] or hashlib.sha256(raw).digest() != h1.digest():
                print("  shard", i, "differs from weights.bin"); ok = False
            if (pack / s["file"]).stat().st_size != s["gzip"]:
                print("  shard", i, "gzip size wrong"); ok = False
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", required=True)
    ap.add_argument("--n", type=int, default=20)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--names-out", default=str(HERE / "pack_check_names.json"))
    ap.add_argument("--all", action="store_true", help="check every record, not a sample (names file is not written)")
    ap.add_argument("--no-shards", action="store_true", help="skip the shard round-trip (slow on int8)")
    a = ap.parse_args()
    pack = Path(a.pack)
    man = json.loads((pack / "manifest.json").read_text())
    f = safe_open(SRC / "model-00001-of-000001.safetensors", "pt")
    mm = np.memmap(pack / "weights.bin", dtype=np.uint8, mode="r")
    names = list(man["tensors"]) if a.all else pick(man, a.n, random.Random(a.seed))
    bad = 0
    out = []
    for name in names:
        ok, diff, what = check_record(f, mm, man, name, 16 * 1024 * 1024 if a.all else None)
        rec = man["tensors"][name]
        leaves = [name] if "offset" in rec else [f"{name}.{k}" for k in "wsb" if k in rec]
        out.append({"name": name, "leaves": leaves})
        if not ok or not a.all:
            print(f"{'ok  ' if ok else 'FAIL'} max|diff| {diff:g}  {name}  ({what})", flush=True)
        bad += not ok
    lay = True if a.no_shards and not man.get("shards") else check_layout(man, pack)
    print(f"layout and shards: {'ok' if lay else 'FAIL'}")
    if not a.all:
        Path(a.names_out).write_text(json.dumps({"pack": pack.name, "seed": a.seed, "scheme": man["scheme"], "tensors": out}, indent=1))
    print(f"{len(names) - bad}/{len(names)} {'records' if a.all else 'tensors'} exact (max |diff| 0)" + ("" if a.all else f"; names -> {a.names_out}"))
    sys.exit(1 if bad or not lay else 0)


if __name__ == "__main__":
    main()
