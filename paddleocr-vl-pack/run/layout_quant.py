"""Quantize PP-DocLayoutV4's ONNX weights: Conv and MatMul weights to integer codes per output channel.

    python3 run/layout_quant.py --scheme r127 --mode fake --out out/layout_q/r127.onnx
    python3 run/layout_quant.py --scheme r127 --mode real --out out/layout_q/int8.onnx

The paddle2onnx graph keeps its weights in Constant nodes (sometimes behind an Identity). A Conv weight [O, I, kh, kw]
is quantized per output channel (rows of I * kh * kw); a MatMul weight [K, N] per output column (rows of K).
Schemes as in run/quant.py: rL = codes in [-L, L] with one fp16 scale per row; gGrL = one fp16 scale per G values of
a row (the row zero-padded to a multiple of G). Weights under --min-size values stay fp32.

--mode fake writes the dequantized values back as fp32 (to measure accuracy). --mode real (rL schemes with L <= 127
only) stores int8 codes and an fp32 scale per channel, with a DequantizeLinear node in front of the consumer: the
download shrinks to about a quarter, and the graph computes the same weights as fake mode.
Every other node is kept as it is (some constants feed nested subgraphs).
"""
import argparse
import re
from pathlib import Path

import numpy as np
import onnx
from onnx import helper, numpy_helper

HERE = Path(__file__).resolve().parent


def q_rows(w2, spec):
    """(dequantized rows, codes, scales) for a 2-D float array whose rows are output channels."""
    m = re.fullmatch(r"(?:g(\d+))?r(\d+)", spec)
    G, L = (int(m[1]) if m[1] else None), int(m[2])
    rows, K = w2.shape
    if G:
        Kp = -(-K // G) * G
        g = np.pad(w2, ((0, 0), (0, Kp - K))).reshape(-1, G)
    else:
        Kp, g = K, w2
    amax = np.maximum(np.abs(g).max(axis=1, keepdims=True), 1e-12)
    s = np.maximum((amax / L).astype(np.float16).astype(np.float32), 6.1e-5)
    c = np.clip(np.round(g / s), -L, L)
    deq = (c * s).reshape(rows, Kp)[:, :K]
    return deq.astype(np.float32), c.reshape(rows, Kp)[:, :K].astype(np.int8 if L <= 127 else np.int16), s.reshape(rows, -1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=str(HERE.parent / "out" / "layout_ort" / "layout4_webgpu.onnx"))
    ap.add_argument("--scheme", required=True)
    ap.add_argument("--mode", choices=("fake", "real"), default="fake")
    ap.add_argument("--parts", default="conv,matmul")
    ap.add_argument("--min-size", type=int, default=4096)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    if a.mode == "real" and not re.fullmatch(r"r\d+", a.scheme):
        raise SystemExit("--mode real takes a per-row rL scheme (int8 storage)")
    parts = set(a.parts.split(","))
    m = onnx.load(a.src)
    g = m.graph
    const = {n.output[0]: n for n in g.node if n.op_type == "Constant"}
    alias = {n.output[0]: n.input[0] for n in g.node if n.op_type == "Identity" and n.input[0] in const}
    consumers = {}
    for n in g.node:
        for k, x in enumerate(n.input):
            consumers.setdefault(alias.get(x, x), []).append((n.op_type, k))
    nodes, stats = [], {"conv": [0, 0], "matmul": [0, 0]}
    for n in g.node:
        if n.op_type != "Constant":
            nodes.append(n)
            continue
        name = n.output[0]
        t = next(x.t for x in n.attribute if x.name == "value")
        w = numpy_helper.to_array(t)
        use = set(consumers.get(name, []))
        kind = "conv" if use == {("Conv", 1)} else "matmul" if use == {("MatMul", 1)} and w.ndim == 2 else None
        if kind not in parts or w.dtype != np.float32 or w.size < a.min_size:
            nodes.append(n)
            continue
        w2 = w.reshape(w.shape[0], -1) if kind == "conv" else w.T
        deq, codes, s = q_rows(w2, a.scheme)
        stats[kind][0] += 1
        stats[kind][1] += w.size
        if a.mode == "fake":
            back = deq.reshape(w.shape) if kind == "conv" else deq.T
            nodes.append(helper.make_node("Constant", [], [name], value=numpy_helper.from_array(np.ascontiguousarray(back), name)))
        else:
            qc = codes.reshape(w.shape) if kind == "conv" else codes.T
            axis = 0 if kind == "conv" else 1
            nodes.append(helper.make_node("Constant", [], [name + "_q"], value=numpy_helper.from_array(np.ascontiguousarray(qc), name + "_q")))
            nodes.append(helper.make_node("Constant", [], [name + "_s"], value=numpy_helper.from_array(s[:, 0].astype(np.float32), name + "_s")))
            nodes.append(helper.make_node("DequantizeLinear", [name + "_q", name + "_s"], [name], axis=axis))
    del g.node[:]
    g.node.extend(nodes)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    onnx.save(m, a.out)
    print(a.out, Path(a.out).stat().st_size, stats)


if __name__ == "__main__":
    main()
