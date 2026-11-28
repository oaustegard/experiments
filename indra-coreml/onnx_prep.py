"""Rewrite the pieces of Indra's ONNX graphs that Core ML cannot take, without changing what they compute.

Core ML tensors have at most rank 5. det.onnx has a space-to-depth written as reshapes through rank 6 and
ends in a DepthToSpace (CRD, block 2); each becomes a grouped convolution with one-hot weights, which is
exact (every output is one input times 1 plus zeros). Run on a copy; the original files are not touched.
"""
from __future__ import annotations

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper, shape_inference


def _channels(model: onnx.ModelProto, tensor: str, fixed_input: list[int]) -> int:
    """Channel count of a tensor, by shape inference with the input fixed to `fixed_input`."""
    m = onnx.ModelProto()
    m.CopyFrom(model)
    d = m.graph.input[0].type.tensor_type.shape.dim
    for dim, v in zip(d, fixed_input):
        dim.ClearField("dim_param")
        dim.dim_value = v
    inferred = shape_inference.infer_shapes(m)
    for vi in list(inferred.graph.value_info) + list(inferred.graph.output):
        if vi.name == tensor:
            dims = vi.type.tensor_type.shape.dim
            return int(dims[1].dim_value)
    raise KeyError(tensor)


def prep_det(path: str, out: str, probe=(1, 1, 256, 256)) -> None:
    model = onnx.load(path)
    g = model.graph
    nodes = list(g.node)
    by_name = {n.name: i for i, n in enumerate(nodes)}

    # 1. space-to-depth through rank-6 reshapes: [N,C,H,W] -> [N,4C,H/2,W/2], channel (c, dy, dx)
    chain = ["/Unsqueeze_6", "/Reshape", "/Reshape_1", "/Transpose", "/Reshape_2", "/Squeeze"]
    first, last = nodes[by_name[chain[0]]], nodes[by_name[chain[-1]]]
    C = _channels(model, first.input[0], list(probe))
    w = np.zeros((4 * C, 1, 2, 2), np.float32)
    for c in range(C):
        for dy in range(2):
            for dx in range(2):
                w[c * 4 + dy * 2 + dx, 0, dy, dx] = 1.0
    w_name = "s2d_weight"
    g.initializer.append(numpy_helper.from_array(w, w_name))
    s2d = helper.make_node("Conv", [first.input[0], w_name], [last.output[0]], name="s2d_conv",
                           group=C, kernel_shape=[2, 2], strides=[2, 2], pads=[0, 0, 0, 0])

    # 2. DepthToSpace CRD block 2: [N,4C,h,w] -> [N,C,2h,2w]
    d2s = nodes[by_name["/shuffle/DepthToSpace"]]
    cin = _channels(model, d2s.input[0], list(probe))
    cout = cin // 4
    w2 = np.zeros((cin, 1, 2, 2), np.float32)
    for c in range(cout):
        for dy in range(2):
            for dx in range(2):
                w2[c * 4 + dy * 2 + dx, 0, dy, dx] = 1.0
    g.initializer.append(numpy_helper.from_array(w2, "d2s_weight"))
    d2s_new = helper.make_node("ConvTranspose", [d2s.input[0], "d2s_weight"], [d2s.output[0]], name="d2s_convt",
                               group=cout, kernel_shape=[2, 2], strides=[2, 2], pads=[0, 0, 0, 0])

    new_nodes = []
    for n in nodes:
        if n.name in chain:
            if n.name == chain[0]:
                new_nodes.append(s2d)
            continue
        new_nodes.append(d2s_new if n.name == "/shuffle/DepthToSpace" else n)
    del g.node[:]
    g.node.extend(new_nodes)
    onnx.checker.check_model(model)
    onnx.save(model, out)


def fix_clip(model: onnx.ModelProto) -> int:
    """Clip as Less/Where and Greater/Where. onnx2torch converts a Clip only when both bounds are constants, and
    its Min/Max modules stack their inputs in a way coremltools turns into an empty concat. Clip(x, lo, hi) is
    where(x > lo, where(x < hi, x, hi), lo) with a missing bound skipped: the same values."""
    g = model.graph
    out, fixed = [], 0
    for n in list(g.node):
        if n.op_type != "Clip":
            out.append(n)
            continue
        ins = list(n.input) + [""] * (3 - len(n.input))
        x, lo, hi = ins
        cur = x
        if hi:
            mid = f"{n.name}_lt_out" if lo else n.output[0]
            out.append(helper.make_node("Less", [cur, hi], [f"{n.name}_lt"], name=f"{n.name}_lt"))
            out.append(helper.make_node("Where", [f"{n.name}_lt", cur, hi], [mid], name=f"{n.name}_w1"))
            cur = mid
        if lo:
            out.append(helper.make_node("Greater", [cur, lo], [f"{n.name}_gt"], name=f"{n.name}_gt"))
            out.append(helper.make_node("Where", [f"{n.name}_gt", cur, lo], [n.output[0]], name=f"{n.name}_w2"))
        fixed += 1
    del g.node[:]
    g.node.extend(out)
    return fixed


def prep_generic(path: str, out: str) -> int:
    model = onnx.load(path)
    n = fix_clip(model)
    onnx.checker.check_model(model)
    onnx.save(model, out)
    return n


def fold(path: str, out: str, shapes: dict) -> None:
    """Constant-fold the graph at fixed input shapes (onnxsim): the Shape / Gather / Concat / Range chains that
    compute sizes at run time become constants, which the PyTorch and Core ML converters can take."""
    from onnxsim import simplify

    model = onnx.load(path)
    simp, ok = simplify(model, overwrite_input_shapes=shapes)
    if not ok:
        raise RuntimeError(f"onnxsim could not verify the folded {path}")
    onnx.save(simp, out)
