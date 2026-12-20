"""PyTorch reference for Reciprocal HRC, and the fixtures the WGSL engine is checked against.

`literal_fluence` is Orion Reed's posted code (bsky 3n52urh6ptk2x), with the copy-paste damage repaired:
over(p, q) = [q0 + q2*p0, p1 + p2*q1, p2*q2], i.e. light leaving q's far end, light leaving p's near end, and
the product of transmittances.

`energy` is the same algorithm written so the WGSL port can follow it line for line: the two bent paths of an
odd slope (and the one of an even slope) are bends beta = D - 2a with a weight each, and `mode="tent"` adds the
three-path tent at even slopes 2 <= |D| <= L - 2 (weights 1/8, 3/4, 1/8 for beta = -2, 0, 2) that the published page uses to remove
spokes at slopes 1/2, 1/4, 1/8. `grad_field` returns dE/de / 2 for every pixel and channel, with no
where(opacity > 0, ...) applied: that is the quantity the GPU computes.

    python3 run/reference.py check          # literal == general (mode ref), float64
    python3 run/reference.py fixtures       # writes results/fixtures/*.bin + index.json for run/parity.mjs
"""
import json
import math
import sys
from pathlib import Path

import torch
import torch.nn.functional as F

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "results" / "fixtures"


# ---------------------------------------------------------------- the posted code, repaired

def cone(L, D):
    return math.atan(min(1, (D + 0.5) / L)) - math.atan(max(-1, (D - 0.5) / L))


def over(p, q):
    return torch.stack([q[0] + q[2] * p[0], p[1] + p[2] * q[1], p[2] * q[2]])


def literal_energy(e, opacity):
    half = F.pad(torch.stack([e, e, 1 - opacity]), (0, 1))
    rays = {r: torch.stack([half, half.roll(-r, -1)], 2).flatten(1, 2) for r in (-1, 0, 1)}
    total, L = 0, 1
    while L <= len(e):
        joins = [(D, rays[a][:, ::2], rays[D - a][:, 1::2].roll(-a, -1))
                 for D in range(-L, L + 1) for a in (D // 2, (D + 1) // 2)]
        total += sum(cone(L, D) / 2 * (p[0] * q[1]).sum() for D, p, q in joins)
        rays = {D: sum(over(p, q) for d, p, q in joins if d == D) / 2 for D in range(-L, L + 1)}
        L *= 2
    return total


def literal_fluence(emission, opacity):
    E = lambda e: literal_energy(e, opacity) + literal_energy(e.T, opacity.T)
    return torch.where(opacity > 0, 2 * math.pi * emission, torch.func.grad(E)(emission) / 2)


# ---------------------------------------------------------------- the general form the shaders follow

def bends(D, K, mode):
    """(beta, weight) pairs for a ray of rise D built from children whose rises lie in [-K, K]."""
    if D % 2:
        return [(-1, 0.5), (1, 0.5)]
    if mode == "tent" and 2 <= abs(D) and abs(D) + 2 <= 2 * K:    # not at D = 0, as on Orion's page
        return [(-2, 0.125), (0, 0.75), (2, 0.125)]
    if mode == "tent0" and abs(D) + 2 <= 2 * K:                     # tent at D = 0 too (run/isotropy.py only)
        return [(-2, 0.125), (0, 0.75), (2, 0.125)]
    return [(0, 1.0)]


def energy(e, T, mode="ref"):
    """e, T: (H, W). Rays march along dim 0; dim 1 wraps through one dark opaque row."""
    half = F.pad(torch.stack([e, e, T]), (0, 1))
    rays = {r: torch.stack([half, half.roll(-r, -1)], 2).flatten(1, 2) for r in (-1, 0, 1)}
    total, L, K = 0, 1, 1
    while L <= len(e):
        new = {}
        for D in range(-L, L + 1):
            acc = 0
            for beta, w in bends(D, K, mode):
                a = (D - beta) // 2
                p, q = rays[a][:, ::2], rays[D - a][:, 1::2].roll(-a, -1)
                total = total + w * cone(L, D) * (p[0] * q[1]).sum()
                acc = acc + w * over(p, q)
            new[D] = acc
        rays, K, L = new, L, L * 2
    return total


def grad_field(e, T, mode="ref"):
    """dE/de / 2 for E = rows + columns. e, T: (C, N, N) per channel; returns (C, N, N)."""
    out = []
    for c in range(e.shape[0]):
        Tc = T[c]
        E = lambda x, Tc=Tc: energy(x, Tc, mode) + energy(x.T, Tc.T, mode)
        out.append(torch.func.grad(E)(e[c]) / 2)
    return torch.stack(out)


# ---------------------------------------------------------------- fixtures

def random_scene(N, seed):
    g = torch.Generator().manual_seed(seed)
    u = lambda *s: torch.rand(*s, generator=g, dtype=torch.float64)
    kind = u(N, N)
    lit = (u(N, N) < 0.08).double()
    e = lit * u(3, N, N) * 3.0                       # sparse coloured emitters
    op = torch.zeros(3, N, N, dtype=torch.float64)
    op[:, kind < 0.12] = 1.0                         # walls
    glass = (kind >= 0.12) & (kind < 0.30)
    op[:, glass] = u(3, N, N)[:, glass]              # coloured partial media
    op[:, lit.bool()] = torch.maximum(op[:, lit.bool()], u(1, N, N).expand(3, N, N)[:, lit.bool()])
    return e, 1 - op


def write_fixtures():
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    for N, seed in ((8, 1), (32, 2), (64, 3)):
        e, T = random_scene(N, seed)
        for mode in ("ref", "tent"):
            G = grad_field(e, T, mode)
            name = f"n{N}-{mode}"
            for tag, t in (("e", e), ("T", T), ("G", G)):
                # channel-last, row-major: [y][x][c], what the GPU scene buffers hold (padded to vec4 there)
                t.permute(1, 2, 0).contiguous().float().numpy().tofile(OUT / f"{name}.{tag}.bin")
            index.append({"name": name, "N": N, "mode": mode, "seed": seed,
                          "max_abs_G": float(G.abs().max())})
            print(name, "max|G|", float(G.abs().max()))
    (OUT / "index.json").write_text(json.dumps(index, indent=1))


def check_literal():
    """The general form in mode 'ref' must equal the posted code where opacity == 0."""
    worst = 0.0
    for N, seed in ((8, 11), (16, 12), (32, 13)):
        e, T = random_scene(N, seed)
        for c in range(3):
            op = 1 - T[c]
            lit = literal_fluence(e[c].clone(), op)
            gen = grad_field(e[c:c + 1], T[c:c + 1], "ref")[0]
            gen = torch.where(op > 0, 2 * math.pi * e[c], gen)
            d = float((lit - gen).abs().max() / lit.abs().max())
            worst = max(worst, d)
    print(f"literal vs general (ref): max rel diff {worst:.3e}")
    return worst


if __name__ == "__main__":
    torch.set_default_dtype(torch.float64)
    cmd = sys.argv[1] if len(sys.argv) > 1 else "check"
    if cmd == "check":
        check_literal()
    elif cmd == "fixtures":
        write_fixtures()
