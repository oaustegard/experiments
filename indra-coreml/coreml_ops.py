"""PyTorch ops that onnx2torch emits and coremltools' torch frontend lacks: each maps to an op it already has.

Import this module before ct.convert. Only ops these three Indra graphs need are registered."""
from coremltools.converters.mil.frontend.torch import ops
from coremltools.converters.mil.frontend.torch.torch_op_registry import register_torch_op


def less(context, node):  # torch.less is torch.lt
    return ops.lt(context, node)


register_torch_op(less)


def greater(context, node):  # torch.greater is torch.gt
    return ops.gt(context, node)


register_torch_op(greater)
