"""GNM Body reduced to what a figure needs: shape, forward kinematics with limb twist, and linear blend skinning.

Everything is in the axes of the pages: x forward, y to the left, z up, in metres.
"""
import os
import numpy as np
from pathlib import Path

NPZ = Path(os.environ.get("GNM_BODY", Path.home() / ".cache/gnm/gnm_body.npz"))
unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
page = lambda a: np.stack([a[..., 2], a[..., 0], a[..., 1]], -1)


def turn(axis, a):
    x, y, z = unit(np.asarray(axis, float))
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def between(a, b):
    """The smallest rotation that takes a to b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    return np.eye(3) if np.linalg.norm(v) < 1e-9 else turn(v, np.arctan2(np.linalg.norm(v), c))


def basis(d, n):
    """Columns: d, n made square to d, and their cross product."""
    d = unit(d)
    n = unit(n - d * (n @ d))
    return np.stack([d, n, np.cross(d, n)], 1)


class Model:
    def __init__(self):
        d = np.load(NPZ, allow_pickle=False)
        self.V0, self.J0 = page(d["template_vertex_positions"]).astype(float), page(d["template_joint_positions"]).astype(float)
        self.VB, self.JB = page(d["vertex_identity_basis"]).astype(float), page(d["joint_identity_basis"]).astype(float)
        self.names = [str(n) for n in d["joint_names"]]
        self.j = {n: i for i, n in enumerate(self.names)}
        self.parent = d["joint_parent_indices"]
        self.ids = {str(n): i for i, n in enumerate(d["identity_names"])}
        self.tri = d["triangles"]
        self.W = d["deformation_rig/skinning_weights"].T.astype(float)
        self.ctrl, self.driver = d["deformation_rig/control_joint_indices"], d["deformation_rig/twist_driver_indices"]
        self.frac = d["deformation_rig/twist_fractions"]
        self.group = {str(n): w for n, w in zip(d["vertex_group_names"], d["vertex_groups"])}
        self.mirror = d["mirror_indices"]

    def shape(self, beta):
        return self.V0 + np.tensordot(beta, self.VB, 1), self.J0 + np.tensordot(beta, self.JB, 1)
