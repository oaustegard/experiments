"""Weight-only block quantization of the fp32 step graph.

    python3 quantize.py --src .../basil1b_step_fp32.onnx --out .../basil1b_step_int4.onnx

* every MatMul with a constant weight (attn_qkv, attn_out, mlp.0, mlp.2 of the
  14 blocks, loop_write.proj, and the output head) -> com.microsoft MatMulNBits,
  symmetric (no zero_points input: the kernel's default zero point 2^(bits-1)),
  block_size 32 along the input (K) axis, scales [N, K/32] fp32.
  A looped layer's weight is quantized once and shared by its 4 nodes.
* the token embedding Gather -> com.microsoft GatherBlockQuantized (uint8 data,
  bits 4 or 8, block 32 along the row).
* adaLN Gemm layers (128 -> 6*2048, one input row per pass) stay fp32 unless
  --adaln int4/int8, which turns them into MatMulNBits + Add.

Scale per block: round-to-nearest with a small search over clipping ratios and
both signs, picking the least squared error (--no-search = plain max-abs RTN).
"""
import argparse
import time
from pathlib import Path

import numpy as np
import onnx
import torch
from onnx import helper, numpy_helper

BLOCK = 32
RATIOS = (1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5)


def quant_blocks(w, bits, search=True):
    """w [N, K] fp32, K % 32 == 0 -> (q uint8 [N, K] in 0..2^bits-1, scales fp32 [N, K/32]).
    dequant = (q - 2^(bits-1)) * scale."""
    w = torch.from_numpy(np.ascontiguousarray(w))
    n, k = w.shape
    assert k % BLOCK == 0
    zp = 1 << (bits - 1)
    wb = w.view(n, k // BLOCK, BLOCK)
    amax = wb.abs().amax(dim=-1, keepdim=True).clamp_min(1e-12)
    best_err = torch.full(amax.shape, float("inf"))
    best_s = torch.zeros_like(amax)
    for r in (RATIOS if search else (1.0,)):
        for sign in (1.0, -1.0):
            s = sign * r * amax / zp
            q = torch.round(wb / s).clamp_(-zp, zp - 1)
            err = ((q * s - wb) ** 2).sum(dim=-1, keepdim=True)
            better = err < best_err
            best_err = torch.where(better, err, best_err)
            best_s = torch.where(better, s, best_s)
    q = (torch.round(wb / best_s).clamp_(-zp, zp - 1) + zp).to(torch.uint8)
    rel = float(best_err.sum() / (w ** 2).sum())
    return q.view(n, k).numpy(), best_s.squeeze(-1).numpy().astype(np.float32), rel


def pack(q, bits):
    """[N, K] values -> uint8 [N, K/32, blob]; 4-bit: element 2i in the low nibble, 2i+1 in the high."""
    n, k = q.shape
    if bits == 8:
        return q.reshape(n, k // BLOCK, BLOCK)
    return (q[:, 0::2] | (q[:, 1::2] << 4)).reshape(n, k // BLOCK, BLOCK // 2)


def self_test():
    """The packing convention above against the installed onnxruntime kernels."""
    import onnxruntime as ort
    rng = np.random.default_rng(0)
    for bits in (4, 8):
        w = rng.standard_normal((48, 64)).astype(np.float32)
        q, s, _ = quant_blocks(w, bits)
        deq = (q.astype(np.float32) - (1 << (bits - 1))) * np.repeat(s, BLOCK, axis=1)
        a = rng.standard_normal((1, 5, 64)).astype(np.float32)
        ids = np.array([[3, 47, 0]], np.int64)
        nodes = [helper.make_node("MatMulNBits", ["a", "B", "S"], ["y"], domain="com.microsoft", K=64, N=48, bits=bits, block_size=BLOCK),
                 helper.make_node("GatherBlockQuantized", ["G", "ids", "S"], ["g"], domain="com.microsoft", bits=bits,
                                  block_size=BLOCK, gather_axis=0, quantize_axis=1)]
        g = helper.make_graph(nodes, "t", [helper.make_tensor_value_info("a", 1, [1, 5, 64]), helper.make_tensor_value_info("ids", 7, [1, 3])],
                              [helper.make_tensor_value_info("y", 1, None), helper.make_tensor_value_info("g", 1, None)],
                              [numpy_helper.from_array(pack(q, bits), "B"), numpy_helper.from_array(s, "S"),
                               numpy_helper.from_array(pack(q, bits).reshape(48, -1), "G")])
        m = helper.make_model(g, opset_imports=[helper.make_opsetid("", 17), helper.make_opsetid("com.microsoft", 1)], ir_version=9)
        y, gq = ort.InferenceSession(m.SerializeToString(), providers=["CPUExecutionProvider"]).run(None, {"a": a, "ids": ids})
        e1, e2 = np.abs(y - a @ deq.T).max(), np.abs(gq - deq[ids]).max()
        assert e1 < 1e-4 and e2 < 1e-6, (bits, e1, e2)
    print("self-test: MatMulNBits and GatherBlockQuantized (4 and 8 bit) match our dequantization")


ap = argparse.ArgumentParser()
ap.add_argument("--src", default="/home/user/basil-artifacts/basil1b_step_fp32.onnx")
ap.add_argument("--out", default="/home/user/basil-artifacts/basil1b_step_int4.onnx")
ap.add_argument("--blocks", type=int, default=4, choices=(4, 8))
ap.add_argument("--head", default="int4", choices=("int4", "int8", "fp32"))
ap.add_argument("--emb", default="int4", choices=("int4", "int8", "fp32"))
ap.add_argument("--adaln", default="fp32", choices=("int4", "int8", "fp32"))
ap.add_argument("--no-search", action="store_true")
a = ap.parse_args()
self_test()
t0 = time.time()
m = onnx.load(a.src, load_external_data=True)
g = m.graph
inits = {i.name: i for i in g.initializer}
done, drop, sizes, new_nodes = {}, set(), {}, []
search = not a.no_search


def nbits(name, w, bits, tag):
    """Quantize initializer `name` (given as [N, K]) once; returns (B name, scales name)."""
    if name not in done:
        q, s, rel = quant_blocks(w, bits, search)
        qb = numpy_helper.from_array(pack(q, bits), name + f"_Q{bits}")
        sc = numpy_helper.from_array(s, name + "_scales")
        g.initializer.extend([qb, sc])
        done[name] = (qb.name, sc.name)
        drop.add(name)
        sizes[tag] = sizes.get(tag, 0) + q.size * bits // 8 + s.nbytes
        print(f"  {tag:10s} {name:44s} {str(w.shape):14s} int{bits}  rel sq err {rel:.2e}", flush=True)
    return done[name]


bits_of = {"int4": 4, "int8": 8}
for node in g.node:
    if node.op_type == "MatMul" and node.input[1] in inits:
        w = numpy_helper.to_array(inits[node.input[1]]).T  # stored [K, N] -> [N, K]
        is_head = w.shape[0] == 65536
        choice = a.head if is_head else f"int{a.blocks}"
        if choice == "fp32":
            new_nodes.append(node)
            continue
        b, s = nbits(node.input[1], w, bits_of[choice], "head" if is_head else "blocks")
        new_nodes.append(helper.make_node("MatMulNBits", [node.input[0], b, s], list(node.output), name=node.name + "_Q",
                                          domain="com.microsoft", K=w.shape[1], N=w.shape[0], bits=bits_of[choice], block_size=BLOCK))
    elif node.op_type == "Gemm" and a.adaln != "fp32" and numpy_helper.to_array(inits[node.input[1]]).shape[1] == 128 \
            and numpy_helper.to_array(inits[node.input[1]]).shape[0] > 128:
        attrs = {x.name: helper.get_attribute_value(x) for x in node.attribute}
        assert attrs.get("transB", 0) == 1 and attrs.get("alpha", 1.0) == 1.0 and attrs.get("beta", 1.0) == 1.0
        w = numpy_helper.to_array(inits[node.input[1]])  # [N, K]
        b, s = nbits(node.input[1], w, bits_of[a.adaln], "adaLN")
        mid = node.output[0] + "_nb"
        new_nodes.append(helper.make_node("MatMulNBits", [node.input[0], b, s], [mid], name=node.name + "_Q", domain="com.microsoft",
                                          K=w.shape[1], N=w.shape[0], bits=bits_of[a.adaln], block_size=BLOCK))
        new_nodes.append(helper.make_node("Add", [mid, node.input[2]], list(node.output), name=node.name + "_bias"))
    elif node.op_type == "Gather" and node.input[0] in inits and node.input[1] == "input_ids" and a.emb != "fp32":
        bits = bits_of[a.emb]
        w = numpy_helper.to_array(inits[node.input[0]])  # [V, D]
        q, s, rel = quant_blocks(w, bits, search)
        data = pack(q, bits).reshape(w.shape[0], -1)
        g.initializer.extend([numpy_helper.from_array(data, "emb_Q"), numpy_helper.from_array(s, "emb_scales")])
        drop.add(node.input[0])
        sizes["embedding"] = data.nbytes + s.nbytes
        print(f"  embedding  {str(w.shape)} int{bits}  rel sq err {rel:.2e}", flush=True)
        new_nodes.append(helper.make_node("GatherBlockQuantized", ["emb_Q", "input_ids", "emb_scales"], list(node.output), name="emb_gather_Q",
                                          domain="com.microsoft", bits=bits, block_size=BLOCK, gather_axis=0, quantize_axis=1))
    else:
        new_nodes.append(node)
del g.node[:]
g.node.extend(new_nodes)
keep = [i for i in g.initializer if i.name not in drop]
del g.initializer[:]
g.initializer.extend(keep)
if not any(o.domain == "com.microsoft" for o in m.opset_import):
    m.opset_import.append(helper.make_opsetid("com.microsoft", 1))
out = Path(a.out)
for f in (out, Path(str(out) + ".data")):
    f.unlink(missing_ok=True)
onnx.save(m, str(out), save_as_external_data=True, all_tensors_to_one_file=True, location=out.name + ".data", size_threshold=1024)
tot = out.stat().st_size + Path(str(out) + ".data").stat().st_size
print("quantized bytes by group:", {k: f"{v / 1e6:.1f} MB" for k, v in sizes.items()})
print(f"{out.name}: graph {out.stat().st_size / 1e6:.2f} MB + data {Path(str(out) + '.data').stat().st_size / 1e6:.1f} MB = {tot / 1e6:.1f} MB"
      f"  ({time.time() - t0:.0f}s)")
