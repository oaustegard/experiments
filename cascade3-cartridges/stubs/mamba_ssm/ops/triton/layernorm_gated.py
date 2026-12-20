"""Stub for the one mamba_ssm symbol NemotronH remote code imports unconditionally.

The real package needs compiled CUDA kernels; this driver (cart.py) runs its own scan and
only needs the remote code to import. rmsnorm_fn here is mamba_ssm's rms_norm_ref.
"""
import torch
import torch.nn.functional as F


def rmsnorm_fn(x, weight, bias=None, z=None, eps=1e-6, group_size=None, norm_before_gate=True, **_):
    dtype = x.dtype
    x = x.float()
    w = weight.float()
    if z is not None and not norm_before_gate:
        x = x * F.silu(z.float())
    shp = x.shape
    g = shp[-1] if group_size is None else group_size
    xg = x.reshape(*shp[:-1], shp[-1] // g, g)
    out = (xg * torch.rsqrt(xg.square().mean(-1, keepdim=True) + eps)).reshape(shp) * w
    if bias is not None:
        out = out + bias.float()
    if z is not None and norm_before_gate:
        out = out * F.silu(z.float())
    return out.to(dtype)
