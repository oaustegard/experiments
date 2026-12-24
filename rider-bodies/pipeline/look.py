"""A quick picture of a mesh: a million points on its surface, the nearest to the eye kept."""
import numpy as np
from PIL import Image


def shot(V, F, view=(1, 0, 0), size=(300, 620), scale=330, at=(0, 0, .9), col=None, n=900_000):
    e = np.array(view, float); e /= np.linalg.norm(e)
    r = np.cross([0, 0, 1], e); r /= np.linalg.norm(r); u = np.cross(e, r)
    A, B, C = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    N = np.cross(B - A, C - A); a = np.linalg.norm(N, axis=1); N /= a[:, None] + 1e-12
    g = np.random.default_rng(0); t = g.choice(len(F), n, p=a / a.sum()); p = g.random((n, 2)); s = p.sum(1) > 1; p[s] = 1 - p[s]
    P = A[t] + (B - A)[t] * p[:, :1] + (C - A)[t] * p[:, 1:] - np.array(at)
    x, y, z = (P @ r * scale + size[0] / 2).astype(int), (size[1] / 2 - P @ u * scale).astype(int), P @ e
    ok = (x >= 0) & (x < size[0]) & (y >= 0) & (y < size[1]); o = np.argsort(z[ok]); x, y, t = x[ok][o], y[ok][o], t[ok][o]
    sh = .25 + .75 * np.clip(N[t] @ (e * .7 + u * .6 + r * .4) / 1.0, 0, 1)
    c = np.full((len(t), 3), 210.) if col is None else col[F[t, 0]].astype(float)
    im = np.full((size[1], size[0], 3), 245, np.uint8); im[y, x] = (c * sh[:, None]).clip(0, 255); return im


def sheet(rows, path):
    Image.fromarray(np.concatenate([np.concatenate(r, 1) for r in rows], 0)).save(path)
