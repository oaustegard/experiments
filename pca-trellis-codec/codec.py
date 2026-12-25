"""Embedding vectors in few bytes: rotate to principal axes, spend bits where the variance is, code the axes jointly.

One vector becomes `code_bytes` of trellis code plus 2 bytes: a scale and its inner product with the corpus mean.
The corpus shares one table set (mean, axes at 8 bits, amplitudes, bits per axis); `shared_bytes` counts it.
"""
import ctypes
import subprocess
from pathlib import Path

import numpy as np
from scipy.stats import norm

HERE = Path(__file__).resolve().parent
_f, _i, _u = (ctypes.POINTER(t) for t in (ctypes.c_float, ctypes.c_int, ctypes.c_uint8))


def _lib():
    so, src = HERE / "trellis.so", HERE / "trellis.c"
    if not so.exists() or so.stat().st_mtime < src.stat().st_mtime:
        subprocess.run(["gcc", "-O3", "-march=native", "-ffast-math", "-fopenmp", "-shared", "-fPIC", str(src), "-o", str(so)], check=True)
    return ctypes.CDLL(str(so))


def _p(a, t):
    return a.ctypes.data_as(t)


MAX_BITS = 8   # new bits one axis may get; the encoder keeps its back-pointers in one byte


def water_fill(var, bits, cap):
    """Rate per direction, at most `cap`, that minimises the summed error of Gaussian directions at a total of `bits`."""
    if bits > cap * len(var):
        raise ValueError(f"{bits} bits do not fit in {len(var)} axes of at most {cap} bits")

    def rate(m):
        return np.clip(0.5 * np.log2(np.maximum(var / m, 1)), 0, cap)

    lo, hi = 1e-30, float(var.max())
    for _ in range(200):
        m = (lo * hi) ** 0.5
        if rate(m).sum() > bits:
            lo = m
        else:
            hi = m
    return rate(lo), var * 4.0 ** -rate(lo)


def quantize_columns(V, bits):
    """Uniform signed integers, one scale per column; returns the matrix the integers stand for."""
    top = 2 ** (bits - 1) - 1
    s = np.abs(V).max(0) / top
    return (np.round(V / s) * s).astype(np.float32)


class Side:
    """One number per vector at 8 bits, uniform between the smallest and largest seen."""

    def __init__(self, x):
        self.lo, self.step = float(x.min()), max(float(x.max() - x.min()) / 255, 1e-12)

    def pack(self, x):
        return np.clip(np.round((x - self.lo) / self.step), 0, 255).astype(np.uint8)

    def unpack(self, c):
        return (self.lo + self.step * c).astype(np.float32)


def scale_of(rr, rz):
    """|r|^2 / <r, z>, the factor that makes <r, f z> exact. A vector at the mean gets 1; outliers stop at 3 times the median."""
    f = np.where(rz > 1e-9, rr / np.maximum(rz, 1e-9), 1.0)
    return np.minimum(f, 3 * np.median(f))


class PcaTrellis:
    def __init__(self, X, code_bytes, L=10, seed=0, basis_bits=8, threads=4):
        if len(X) < 2:
            raise ValueError("at least two vectors are needed to fit the axes")
        self.B, self.L, self.threads = code_bytes, L, threads
        self.mu = X.mean(0).astype(np.float32)
        R = X - self.mu
        var, V = np.linalg.eigh((R.T @ R / len(R)).astype(np.float64))
        rate, dist = water_fill(np.maximum(var, 1e-12), 8 * code_bytes, min(L, MAX_BITS))
        act = np.flatnonzero(rate > 0)                       # eigh sorts upward: lowest variance first
        ends = np.floor(np.cumsum(rate[act]) + 1e-9).astype(int)
        ends[-1] = 8 * code_bytes
        self.K = np.diff(np.r_[0, ends]).astype(np.int32)    # new bits per direction
        self.V = quantize_columns(V[:, act].astype(np.float32), basis_bits)
        amp = np.sqrt(np.maximum(var[act] - dist[act], 0))
        self.limit, S = float(dist.sum()), 1 << L
        g = norm.ppf((np.arange(S) + 0.5) / S)
        g /= np.sqrt((g * g).mean())
        self.amp, self.mult = amp.astype(np.float32), np.array([self._mult(i, k, seed) for i, k in enumerate(self.K)])
        self.val = (g[(self.mult[:, None] * np.arange(S)) % S] * amp[:, None]).astype(np.float32)
        self.f = self.m = None
        # mean, amplitudes, axis scales and multipliers at 16 bits, bits per axis at 4 bits, 4 floats for the side numbers
        self.shared_bytes = 2 * X.shape[1] + 4 * len(act) + (len(act) + 1) // 2 + X.shape[1] * len(act) * basis_bits // 8 + 2 * len(act) + 16

    def _mult(self, i, k, seed):
        """Odd multiplier that permutes the states. This family had the lowest error of the three tried; it was not derived."""
        S = 1 << self.L
        j = int(np.random.default_rng((seed, i)).integers(1 << 30))
        if k == 0:
            return (j % (S // 2)) * 2 + 1
        step = S >> k
        odd = 2 * (j % (1 << max(k - 1, 0))) + 1
        off = (2 * ((j >> 12) % max(step // 4, 1)) + 1) * (1 if (j >> 5) & 1 else -1)
        return (step * odd + off) % S

    def encode(self, X, keep=False):
        R = X - self.mu
        Y = np.ascontiguousarray(R @ self.V, dtype=np.float32)
        n, d = Y.shape
        code, Z = np.zeros((n, self.B), np.uint8), np.empty_like(Y)
        _lib().tcq(_p(Y, _f), ctypes.c_long(n), d, d, _p(self.K, _i), _p(self.val, _f), self.L, _p(Z, _f), _p(code, _u), self.B, self.threads)
        f = scale_of((R * R).sum(1), np.einsum("ij,ij->i", Y, Z))
        m = R @ self.mu
        if self.f is None:
            self.f, self.m = Side(f), Side(m)
        packed = np.concatenate([code, self.f.pack(f)[:, None], self.m.pack(m)[:, None]], 1)
        return (packed, Z) if keep else packed

    def decode(self, packed):
        """Reconstructed coordinates (already multiplied by the scale) and the mean term, from the stored bytes alone."""
        code = np.ascontiguousarray(packed[:, :self.B])
        Z = np.empty((len(code), len(self.K)), np.float32)
        _lib().untcq(_p(code, _u), ctypes.c_long(len(code)), self.B, len(self.K), _p(self.K, _i), _p(self.val, _f), self.L, _p(Z, _f), self.threads)
        return Z * self.f.unpack(packed[:, self.B])[:, None], self.m.unpack(packed[:, self.B + 1])

    def scores(self, Q, packed):
        Z, m = self.decode(packed)
        return ((Q - self.mu) @ self.V) @ Z.T + m + (Q @ self.mu)[:, None]


if __name__ == "__main__":   # self-check on awkward shapes: stored bytes decode to the encoder's choice, and more bytes mean less error
    rng = np.random.default_rng(0)
    for n, d, sizes in ((4000, 64, (4, 9, 16, 32, 63)), (4000, 8, (1, 4, 7, 8)), (3000, 256, (64, 192, 250)), (100, 768, (96, 192)), (2, 32, (4,))):
        X = rng.standard_normal((n, d)).astype(np.float32) * np.linspace(2, 0.1, d, dtype=np.float32) + 0.3
        X /= np.linalg.norm(X, axis=1, keepdims=True)
        last = np.inf
        for B in sizes:
            c = PcaTrellis(X, B)
            E = np.r_[X, c.mu[None]] if n > 2 else X      # one vector exactly at the mean must not spoil the rest
            P, Z = c.encode(E, keep=True)
            D, _ = c.decode(P)
            assert np.allclose(D, Z * c.f.unpack(P[:, B])[:, None], atol=1e-6), "decoder and encoder disagree"
            err = float((X[:200] @ X.T - c.scores(X[:200], P)[:, :n]).std())
            mse = float((((X - c.mu) @ c.V - Z[:n]) ** 2).sum(1).mean())
            print(f"n={n} d={d} {B} bytes, most bits on one axis {c.K.max()}: rms score error {err:.4f}, coded-axes error {mse:.5f}, Gaussian limit {c.limit:.5f}")
            assert np.isfinite(err) and err < last * 1.05 and c.K.max() <= MAX_BITS and c.K.sum() == 8 * B
            last = err
    try:
        PcaTrellis(X, 64)
    except ValueError as e:
        print("refused:", e)
