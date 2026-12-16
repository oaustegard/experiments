#!/usr/bin/env python3
"""Convert an ilogs-int-v3 model.safetensors into the ilogs-web browser pack (DESIGN.md 4.1, 4.2, 2.3).

numpy + json + stdlib only; the safetensors file is parsed by hand.  Every parameter range the WGSL kernels rely on and
every per-column certificate of 2.3 is recomputed first; one failure raises PackError and nothing is written.

usage: make_pack.py MODEL_DIR OUT_DIR      (MODEL_DIR has model.safetensors, config.json, ilogs.json)
"""
import hashlib
import json
import os
import struct
import sys

import numpy as np

FORMAT = "ilogs-web-pack-1"
ROPE_ROWS = 32768
HEAD_SHARD_MAX = 64 << 20
I32_MIN, I32_MAX = -(1 << 31), (1 << 31) - 1
DT = {"I8": np.int8, "I16": np.int16, "I32": np.int32, "I64": np.int64}
DTN = {"I8": "i8", "I16": "i16", "I32": "i32", "I64": "i64"}


class PackError(Exception):
    pass


def need(cond, msg):
    if not cond:
        raise PackError(msg)


class Source:
    """a safetensors file read by hand: 8-byte LE header length, JSON header, raw bytes"""

    def __init__(self, path):
        self.path = path
        with open(path, "rb") as f:
            (n,) = struct.unpack("<Q", f.read(8))
            self.header = json.loads(f.read(n))
        self.base = 8 + n
        self.meta = json.loads(self.header.pop("__metadata__", {}).get("ilogs", "{}"))
        self.mm = np.memmap(path, dtype=np.uint8, mode="r")

    def names(self):
        return list(self.header)

    def info(self, name):
        v = self.header[name]
        a, b = v["data_offsets"]
        return v["dtype"], v["shape"], self.base + a, b - a

    def get(self, name):
        dt, shape, off, nb = self.info(name)
        return self.mm[off:off + nb].view(DT[dt]).reshape(shape)


def to_i32(name, a):
    a = np.asarray(a)
    need(a.size == 0 or (int(a.min()) >= I32_MIN and int(a.max()) <= I32_MAX), f"{name}: value outside i32")
    return np.ascontiguousarray(a.astype(np.int32))


def in_range(name, a, lo, hi):
    a = np.asarray(a)
    need(int(a.min()) >= lo and int(a.max()) <= hi, f"{name}: range [{int(a.min())}, {int(a.max())}] outside [{lo}, {hi}]")


def rnd_shift(acc, m, sh):
    """the column's rounded requant, exact in int64 (acc * m < 2^63 is checked by the caller's bounds)"""
    return (acc * m + (np.int64(1) << (sh - 1))) >> sh


# parameter tensors written to the layer shard after the matrices, in this order (all as i32)
LAYER_PARAMS = ["qkv.m", "qkv.sh", "o.m", "o.sh", "gu.m", "gu.sh", "down.m", "down.sh", "G1", "G2", "Gq", "Gk",
                "qk", "n1", "n2", "sa", "sd", "ev", "static"]
LAYER_MATS = ["qkv.w", "o.w", "gu.w", "down.w"]


def check_layer(src, l):
    """range-check the layer's parameters and recompute its certificates; returns (params dict, certs dict)"""
    p = {}
    for k in LAYER_PARAMS:
        p[k] = to_i32(f"l{l}.{k}", src.get(f"l{l}.{k}"))
    for k in ("qkv", "o", "gu", "down"):
        in_range(f"l{l}.{k}.m", p[k + ".m"], 16384, 32639)
    in_range(f"l{l}.qkv.sh", p["qkv.sh"], 4, 26)
    in_range(f"l{l}.o.sh", p["o.sh"], 8, 16)
    in_range(f"l{l}.gu.sh", p["gu.sh"], 8, 17)
    in_range(f"l{l}.down.sh", p["down.sh"], 17, 22)
    mq, shq, mk, shk, SH = (int(x) for x in p["qk"])
    need(18025 <= mq <= 31929, f"l{l}: mq {mq} outside 18025..31929")
    need(13 <= shq <= 15, f"l{l}: shq {shq} outside 13..15")
    need(mk == 23216, f"l{l}: mk {mk} != 23216")
    need(22 <= shk <= 23, f"l{l}: shk {shk} outside 22..23")
    need(7 <= SH <= 9, f"l{l}: SH {SH} outside 7..9")
    for k in ("n1", "n2"):
        mN, shN = (int(x) for x in p[k])
        need(16768 <= mN <= 29056, f"l{l}.{k}: mN {mN} outside 16768..29056")
        need(31 <= shN <= 34, f"l{l}.{k}: shN {shN} outside 31..34")
    for k in ("G1", "G2", "Gq", "Gk"):
        in_range(f"l{l}.{k}", p[k], -16384, 16384)
    in_range(f"l{l}.ev", p["ev"], 0, 3)
    in_range(f"l{l}.sa", p["sa"], 16, 17)

    cert = {}
    ws = {}
    for k in LAYER_MATS:
        w = src.get(f"l{l}.{k}")
        need(w.dtype == np.int8, f"l{l}.{k}: not int8")
        need(int(w.min()) >= -127, f"l{l}.{k}: weight -128 present (certificates assume |w| <= 127)")
        ws[k] = w
    qkv = ws["qkv.w"]
    need(qkv.shape == (4096, 1024) and ws["o.w"].shape == (1024, 2048) and ws["gu.w"].shape == (6144, 1024)
         and ws["down.w"].shape == (1024, 3072), f"l{l}: unexpected matrix shape")
    a = 127 * np.abs(qkv).astype(np.int64).sum(1)
    m, sh = p["qkv.m"].astype(np.int64), p["qkv.sh"].astype(np.int64)
    y = rnd_shift(a, m, sh)
    cert["qkv"] = {"acc_max": int(a.max()),
                   "acc_max_q": int(a[:2048].max()), "yq_max": int(y[:2048].max()),
                   "acc_max_k": int(a[2048:3072].max()), "yk_max": int(y[2048:3072].max()),
                   "acc_max_v": int(a[3072:].max()), "yv_max": int(y[3072:].max())}
    for k in ("o", "gu"):
        a = 127 * np.abs(ws[k + ".w"]).astype(np.int64).sum(1)
        y = rnd_shift(a, p[k + ".m"].astype(np.int64), p[k + ".sh"].astype(np.int64))
        cert[k] = {"acc_max": int(a.max()), "y_max": int(y.max())}
    wd = np.abs(ws["down.w"]).astype(np.int64).reshape(1024, 24, 128)
    blk = 127 * wd.sum(2)
    pcol = blk.sum(1) << 20  # d_ecap = 20: every block shifted by its largest allowed exponent
    m, sh = p["down.m"].astype(np.int64), p["down.sh"].astype(np.int64)
    pm = pcol * m
    y = (pm + (np.int64(1) << (sh - 1))) >> sh
    cert["down"] = {"blk_max": int(blk.max()), "p_max": int(pcol.max()), "pm_max": int(pm.max()), "y_max": int(y.max())}
    cert["gq_abs_max"] = int(np.abs(p["Gq"]).max())
    cert["gk_abs_max"] = int(np.abs(p["Gk"]).max())

    c = cert
    need(c["qkv"]["acc_max"] < 1 << 24 and c["o"]["acc_max"] < 1 << 24 and c["gu"]["acc_max"] < 1 << 24,
         f"l{l}: accumulator bound exceeds 2^24")
    need(c["qkv"]["yq_max"] < 1 << 31, f"l{l}: qkv q-column output {c['qkv']['yq_max']} >= 2^31")
    need(c["qkv"]["yk_max"] < 1 << 31, f"l{l}: qkv k-column output {c['qkv']['yk_max']} >= 2^31")
    need(c["o"]["y_max"] < 1 << 31, f"l{l}: o output {c['o']['y_max']} >= 2^31")
    need(c["gu"]["y_max"] < 1 << 31, f"l{l}: gu output {c['gu']['y_max']} >= 2^31")
    need(c["down"]["blk_max"] < 1 << 20, f"l{l}: down block bound {c['down']['blk_max']} >= 2^20")
    need(c["down"]["p_max"] <= 1 << 44, f"l{l}: down p {c['down']['p_max']} > 2^44")
    need(c["down"]["pm_max"] <= 1 << 59, f"l{l}: down p*m {c['down']['pm_max']} > 2^59")
    need(c["down"]["y_max"] < 1 << 40, f"l{l}: down y {c['down']['y_max']} >= 2^40")
    return p, ws, cert


class Writer:
    def __init__(self, out, name):
        self.name, self.f, self.n, self.h = name, open(os.path.join(out, name), "wb"), 0, hashlib.sha256()

    def add(self, buf):
        b = bytes(memoryview(np.ascontiguousarray(buf)).cast("B")) if isinstance(buf, np.ndarray) else bytes(buf)
        need(len(b) % 4 == 0, f"{self.name}: unaligned piece of {len(b)} bytes")
        off = self.n
        self.f.write(b)
        self.h.update(b)
        self.n += len(b)
        return off, len(b)

    def close(self):
        self.f.close()
        return {"file": self.name, "bytes": self.n, "sha256": self.h.hexdigest()}


def entry(w, off, nb, dtype, shape, **kw):
    return dict({"src": w.name, "offset": off, "bytes": nb, "dtype": dtype, "shape": list(shape)}, **kw)


def build_pack(model_dir, out_dir, src=None, log=print):
    src = src or Source(os.path.join(model_dir, "model.safetensors"))
    cfg = json.load(open(os.path.join(model_dir, "config.json")))
    ij = json.load(open(os.path.join(model_dir, "ilogs.json")))
    meta = src.meta
    L = int(cfg["num_hidden_layers"])
    need(L == int(ij["layers"]) == int(meta["layers"]), "layer count mismatch between config, ilogs.json, header")
    # 1. validate everything before writing anything
    checked = []
    for l in range(L):
        checked.append(check_layer(src, l))
        log(f"layer {l}: ok")
    head_q = to_i32("head.q", src.get("head.q"))
    for k in ("head.m", "Gf", "pair.in.m", "pair.out.m", "tab.sig", "tab.exp_cdf"):
        to_i32(k, src.get(k))
    rope = {k: src.get(k) for k in ("rope.cos", "rope.sin")}
    need(rope["rope.cos"].shape[0] >= ROPE_ROWS, "rope table shorter than rope_rows")

    os.makedirs(out_dir, exist_ok=True)
    tensors, shards, layers, certs = {}, [], [], {}
    for l, (p, ws, cert) in enumerate(checked):
        w = Writer(out_dir, f"layer-{l:02d}.bin")
        for k in LAYER_MATS:
            off, nb = w.add(ws[k])
            tensors[f"L{l}.{k}"] = entry(w, off, nb, "i8", ws[k].shape)
        need(w.n == 15728640, "layer matrices are not 15,728,640 bytes")
        for k in LAYER_PARAMS:
            off, nb = w.add(p[k])
            tensors[f"L{l}.{k}"] = entry(w, off, nb, "i32", p[k].shape)
        shards.append(w.close())
        mq, shq, mk, shk, SH = (int(x) for x in p["qk"])
        layers.append({"mq": mq, "shq": shq, "mk": mk, "shk": shk, "SH": SH, "n1": [int(x) for x in p["n1"]],
                       "n2": [int(x) for x in p["n2"]], "sa": int(p["sa"][0]), "sd": int(p["sd"][0]),
                       "static": [int(x) for x in p["static"]]})
        certs[f"L{l}"] = cert
        log(f"wrote {w.name}")

    w = Writer(out_dir, "tables.bin")
    cos = rope["rope.cos"][:ROPE_ROWS].astype(np.int64) & 0xFFFF
    sin = rope["rope.sin"][:ROPE_ROWS].astype(np.int64) & 0xFFFF
    words = (cos | (sin << 16)).astype(np.uint32)
    off, nb = w.add(words)
    tensors["rope"] = entry(w, off, nb, "u32", words.shape, note="cos in the low 16 bits, sin in the high 16 bits")
    for name, key in (("tab.sig", "tab.sig"), ("tab.exp_cdf", "tab.exp_cdf"), ("Gf", "Gf")):
        a = to_i32(key, src.get(key))
        off, nb = w.add(a)
        tensors[name] = entry(w, off, nb, "i32", a.shape)
    off, nb = w.add(head_q)
    tensors["head.q"] = entry(w, off, nb, "i32", head_q.shape)
    shards.append(w.close())

    hw = src.get("head.w")
    rows_per = HEAD_SHARD_MAX // hw.shape[1]
    parts, r = [], 0
    while r < hw.shape[0]:
        w = Writer(out_dir, f"head-{len(parts)}.bin")
        n = min(rows_per, hw.shape[0] - r)
        off, nb = w.add(hw[r:r + n])
        tensors[f"head.w.{len(parts)}"] = entry(w, off, nb, "i8", (n, hw.shape[1]), row0=r)
        need(w.n <= HEAD_SHARD_MAX, "head shard over 64 MiB")
        shards.append(w.close())
        parts.append(n)
        r += n
    w = Writer(out_dir, f"head-{len(parts)}.bin")
    for k in ("head.m", "pair.in.m", "pair.out.m", "pair.in.w", "pair.out.w"):
        a = src.get(k)
        a = to_i32(k, a) if a.dtype != np.int8 else a
        off, nb = w.add(a)
        tensors[k] = entry(w, off, nb, "i8" if a.dtype == np.int8 else "i32", a.shape)
    need(w.n <= HEAD_SHARD_MAX, "head sidecar shard over 64 MiB")
    shards.append(w.close())

    glob = {
        "qkv_yq_max": max(c["qkv"]["yq_max"] for c in certs.values()),
        "qkv_yk_max": max(c["qkv"]["yk_max"] for c in certs.values()),
        "qkv_yv_max": max(c["qkv"]["yv_max"] for c in certs.values()),
        "o_y_max": max(c["o"]["y_max"] for c in certs.values()),
        "gu_y_max": max(c["gu"]["y_max"] for c in certs.values()),
        "down_y_max": max(c["down"]["y_max"] for c in certs.values()),
        "down_blk_max": max(c["down"]["blk_max"] for c in certs.values()),
        "down_p_max": max(c["down"]["p_max"] for c in certs.values()),
        "down_pm_max": max(c["down"]["pm_max"] for c in certs.values()),
        "gq_abs_max": max(c["gq_abs_max"] for c in certs.values()),
        "gk_abs_max": max(c["gk_abs_max"] for c in certs.values()),
    }
    certs["global"] = glob
    manifest = {
        "format": FORMAT,
        "model": {"name": "ilogs-lm", "weights_sha256": ij["weights_sha256"], "layers": L, "hidden": cfg["hidden_size"],
                  "q_heads": cfg["num_attention_heads"], "kv_heads": [cfg["num_key_value_heads"]] * L,
                  "head_dim": cfg["head_dim"], "mlp": cfg["intermediate_size"], "vocab": meta["vocab"],
                  "emb_log2step": meta["emb_log2step"], "windows": meta["windows"], "sinks": meta["window_sinks"],
                  "head_windows": meta["head_windows"], "d_block": meta["d_block"], "d_ecap": meta["d_ecap"],
                  "pairs": {"base": meta["pairs"]["base"], "n": meta["pairs"]["n"]}, "rope_rows": ROPE_ROWS},
        "layers": layers, "tensors": tensors, "shards": shards, "certs": certs,
    }
    with open(os.path.join(out_dir, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    return manifest


def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 2
    try:
        m = build_pack(argv[1], argv[2])
    except PackError as e:
        print(f"make_pack: REFUSED: {e}", file=sys.stderr)
        return 1
    for s in m["shards"]:
        print(f"{s['file']:16s} {s['bytes']:>12,d}  {s['sha256'][:16]}")
    print("certs:", json.dumps(m["certs"]["global"]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
