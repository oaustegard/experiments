"""Pack upstream's fp32 ONNX files for download: every Conv / ConvTranspose / MatMul / Gemm weight of 1,024 or
more values as int8 per output channel (symmetric, absmax scale) behind a DequantizeLinear, every other float
weight as float16 behind a Cast. onnxruntime and webgpu-kit's executor both read the result.

    python3 run/pack.py ONNX_DIR OUT_DIR [--mode int8|fp16] [--fold] [--keep-fp16 net,net]

--fold writes the packed weights back out as float32: the values a browser computes with. Score these, not the
packed files, in onnxruntime: its default session also quantizes the activations of a MatMul whose weight is int8.
--keep-fp16 names nets (file stems) that stay float16 throughout. Configs are copied as they are.
"""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

MIN = 1024


def channel_axes(graph) -> dict[str, int | None]:
    """initializer -> its output-channel axis; None when two readers disagree."""
    out: dict[str, int | None] = {}
    for n in graph.node:
        if n.op_type == "Conv":
            use = (n.input[1], 0)
        elif n.op_type == "ConvTranspose":
            use = (n.input[1], 1)
        elif n.op_type == "MatMul":
            use = (n.input[1], -1)
        elif n.op_type == "Gemm":
            use = (n.input[1], 0 if next((a.i for a in n.attribute if a.name == "transB"), 0) else 1)
        else:
            continue
        out[use[0]] = use[1] if out.get(use[0], use[1]) == use[1] else None
    return out


def pack(src: Path, dst: Path, int8: bool, fold: bool = False) -> None:
    m = onnx.load(str(src))
    g = m.graph
    axes = channel_axes(g) if int8 else {}
    inits, pre = [], []
    for t in g.initializer:
        a = numpy_helper.to_array(t)
        if a.dtype != np.float32 or a.size < 16:
            inits.append(t)
            continue
        ax = axes.get(t.name)
        if ax is not None and a.size >= MIN and a.ndim >= 2:
            ax %= a.ndim
            other = tuple(i for i in range(a.ndim) if i != ax)
            s = np.abs(a).max(other) / 127.0
            s[s == 0] = 1.0
            sh = [1] * a.ndim
            sh[ax] = -1
            q = np.clip(np.rint(a / s.reshape(sh)), -127, 127).astype(np.int8)
            if fold:
                inits.append(numpy_helper.from_array((q * s.reshape(sh).astype(np.float32)).astype(np.float32), t.name))
                continue
            inits += [numpy_helper.from_array(q, t.name + "__q"), numpy_helper.from_array(s.astype(np.float32), t.name + "__s")]
            pre.append(helper.make_node("DequantizeLinear", [t.name + "__q", t.name + "__s"], [t.name], axis=ax))
        else:
            h = a.astype(np.float16)
            if not np.isfinite(h).all():
                inits.append(t)
                continue
            if fold:
                inits.append(numpy_helper.from_array(h.astype(np.float32), t.name))
                continue
            inits.append(numpy_helper.from_array(h, t.name + "__h"))
            pre.append(helper.make_node("Cast", [t.name + "__h"], [t.name], to=TensorProto.FLOAT))
    nodes = pre + list(g.node)
    del g.initializer[:], g.node[:]
    g.initializer.extend(inits)
    g.node.extend(nodes)
    onnx.checker.check_model(m)
    onnx.save(m, str(dst))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("src", type=Path)
    ap.add_argument("dst", type=Path)
    ap.add_argument("--mode", choices=["int8", "fp16"], default="int8")
    ap.add_argument("--fold", action="store_true")
    ap.add_argument("--keep-fp16", default="")
    a = ap.parse_args()
    a.dst.mkdir(parents=True, exist_ok=True)
    keep = set(filter(None, a.keep_fp16.split(",")))
    tot = [0, 0]
    for f in sorted(a.src.iterdir()):
        d = a.dst / f.name
        if f.suffix == ".onnx":
            pack(f, d, a.mode == "int8" and f.stem not in keep, a.fold)
        elif f.suffix == ".npy":
            np.save(d, np.load(f).astype(np.float16))
        else:
            shutil.copy(f, d)
        tot = [tot[0] + f.stat().st_size, tot[1] + d.stat().st_size]
        print(f"{f.name:28s} {f.stat().st_size / 1e6:7.2f} -> {d.stat().st_size / 1e6:6.2f} MB")
    print(f"total {tot[0] / 1e6:.1f} -> {tot[1] / 1e6:.1f} MB")
