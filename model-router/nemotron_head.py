#!/usr/bin/env python3
"""Fit the shipping head for 4-bit Nemotron on every turn, and save it with the four-number calibration.

    python3 nemotron_head.py     # writes data/nemotron_stash/head_<layout>.npz

p = softmax(((x - mu) / sd) / sqrt(d) @ W + b), over (trivial, routine, moderate, hard). x is the 4,096-wide input of lm_head at
the readout token, followed by the four option logits with their mean removed. Calibration alone: softmax(z * exp(w[0]) + [0, w[1:]]).
The penalty is the one cross-fitting picked most often (student_fit.py); held-out scores are in results/nemotron.json.
"""
import json
import numpy as np
from local_prompts import H
from local_score import fit_offset, soft
from student_data import ratings
from student_fit import KL, fit_head

R_ = ratings()
turns = json.loads((H / "data/student/turns.json").read_text())
J = np.array([R_[i] for i in turns]); J = J / J.sum(1, keepdims=True)
out = H / "data/nemotron_stash"; out.mkdir(exist_ok=True)
for lay in ("state_sees_own_question", "state_sees_no_questions"):
    z = np.fromfile(H / f"data/nemotron/q4_{lay}_z.bin", np.float32).reshape(-1, 4)
    h = np.fromfile(H / f"data/nemotron/q4_{lay}_h.bin", np.float16).reshape(len(turns), -1).astype(np.float32)
    F = np.c_[h, z - z.mean(1, keepdims=True)]
    mu, sd = F.mean(0), F.std(0) + 1e-6
    X = (F - mu) / sd / np.sqrt(F.shape[1])
    W, b = fit_head(X, J, 3e-5, J.mean(0))
    np.savez(out / f"head_{lay}.npz", mu=mu, sd=sd, W=W, b=b, calib=fit_offset(z, J))
    print(lay, F.shape, "KL on its own training turns", round(KL(soft(X @ W + b), J), 3))
