"""Checks for the ported optimizer and gate (run: python3 -I run/check_masked.py).
1. With a full mask, MaskedAdamW matches torch.optim.AdamW step for step.
2. With a prefix mask b, components >= b keep their weights, moments and step clocks exactly.
3. A gated rank-R module at b computes the same output as a rank-b module holding the first b components."""
import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nested as N

torch.manual_seed(0)
A = torch.randn(16, 32, requires_grad=True); B = torch.randn(24, 16, requires_grad=True)
A2 = A.detach().clone().requires_grad_(True); B2 = B.detach().clone().requires_grad_(True)
mo = N.MaskedAdamW([(A, 0), (B, 1)], 16)
to = torch.optim.AdamW([A2, B2], lr=1e-2, weight_decay=N.WD)
for s in range(5):
    g1, g2 = torch.randn_like(A), torch.randn_like(B)
    A.grad, B.grad, A2.grad, B2.grad = g1.clone(), g2.clone(), g1.clone(), g2.clone()
    mo.step(torch.ones(16, dtype=torch.bool), 1e-2); to.step()
d1 = max((A - A2).abs().max().item(), (B - B2).abs().max().item())
print(f"1. full-mask vs torch AdamW max diff {d1:.2e}"); assert d1 < 1e-6
A0, B0, m0, steps0 = A.detach().clone(), B.detach().clone(), [m.clone() for m in mo.m], mo.steps.clone()
A.grad, B.grad = torch.randn_like(A), torch.randn_like(B)
act = torch.arange(16) < 4
mo.step(act, 1e-2)
ok = torch.equal(A[4:], A0[4:]) and torch.equal(B[:, 4:], B0[:, 4:]) and torch.equal(mo.m[0][4:], m0[0][4:]) \
    and torch.equal(mo.m[1][:, 4:], m0[1][:, 4:]) and torch.equal(mo.steps[4:], steps0[4:]) and bool((mo.steps[:4] == steps0[:4] + 1).all())
print(f"2. inactive components untouched: {ok}"); assert ok
base = torch.nn.Linear(32, 24, bias=False)
g = N.GatedLoRA(base, 16); g.B.data.normal_(); g.b = 4
small = N.GatedLoRA(base, 4); small.A.data.copy_(g.A.data[:4]); small.B.data.copy_(g.B.data[:, :4])
x = torch.randn(5, 32)
d3 = (g(x) - small(x)).abs().max().item()
print(f"3. gated R=16 at b=4 vs rank-4 module max diff {d3:.2e}"); assert d3 < 1e-5
print("ALL OK")
