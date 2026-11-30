#!/usr/bin/env python3
"""Refit KEEP's per-layer ridge map T from results/routing.npz (written by keep_probe.py) and save it
as results/keep_T_f32.bin: 24 layers x 128 x 128 float32, row-major, score = r_prefill @ T[layer]."""
import numpy as np, sys
NCAL, LAM = 160, 0.1
d = np.load(sys.argv[1] if len(sys.argv) > 1 else "results/routing.npz")
R, S = d["R"][:NCAL], d["S"][:NCAL]
Ts = []
for a in range(R.shape[1]):
    X, Y = R[:, a], np.sqrt(S[:, a])
    G = X.T @ X
    Ts.append(np.linalg.solve(G + LAM * np.trace(G) / 128 * np.eye(128), X.T @ Y))
T = np.stack(Ts).astype(np.float32)
T.tofile("results/keep_T_f32.bin")
print(T.shape, "saved results/keep_T_f32.bin")
