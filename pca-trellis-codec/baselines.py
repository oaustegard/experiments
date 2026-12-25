"""The other ways to spend the same bytes: PCA with separately rounded axes, remex, and FAISS product quantization and RaBitQ."""
import heapq

import faiss
import numpy as np
import remex
from codec import Side, quantize_columns, scale_of
from scipy.stats import norm


def lloyd(b):
    """Error-minimising codebook of 2^b values for a unit Gaussian: thresholds, values, remaining variance."""
    c = norm.ppf((np.arange(2 ** b) + 0.5) / 2 ** b)
    for _ in range(600):
        t = np.r_[-np.inf, (c[1:] + c[:-1]) / 2, np.inf]
        p = np.diff(norm.cdf(t))
        c = (norm.pdf(t[:-1]) - norm.pdf(t[1:])) / p
    return ((c[1:] + c[:-1]) / 2).astype(np.float32), c.astype(np.float32), 1 - float((p * c * c).sum())


CB = {b: lloyd(b) for b in range(1, 8)}
LEFT = [1.0] + [CB[b][2] for b in range(1, 8)]


class PcaScalar:
    """Same axes, scale and mean term as PcaTrellis, but each axis gets a whole number of bits and its own rounding."""

    def __init__(self, X, code_bytes, basis_bits=8):
        self.mu = X.mean(0).astype(np.float32)
        R = X - self.mu
        var, V = np.linalg.eigh((R.T @ R / len(R)).astype(np.float64))
        var = np.maximum(var, 0)
        b = np.zeros(len(var), int)
        h = [(-v * (LEFT[0] - LEFT[1]), i) for i, v in enumerate(var)]
        heapq.heapify(h)
        for _ in range(8 * code_bytes):
            _, i = heapq.heappop(h)
            b[i] += 1
            if b[i] < 7:
                heapq.heappush(h, (-var[i] * (LEFT[b[i]] - LEFT[b[i] + 1]), i))
        act = np.flatnonzero(b)
        self.b, self.sd = b[act], np.sqrt(var[act]).astype(np.float32)
        self.V = quantize_columns(V[:, act].astype(np.float32), basis_bits)
        self.bytes, self.shared_bytes = code_bytes + 2, 2 * X.shape[1] + 5 * len(act) + X.shape[1] * len(act) * basis_bits // 8 + 16

    def scores(self, X, Q):
        R = X - self.mu
        Y = R @ self.V
        Z = np.stack([CB[b][1][np.searchsorted(CB[b][0], Y[:, i] / s)] * s for i, (b, s) in enumerate(zip(self.b, self.sd))], 1)
        return side_scores(X, Q, self.mu, self.V, Y, Z)


def side_scores(X, Q, mu, V, Y, Z):
    """Scores from reconstructed axes Z plus the two 8-bit numbers per vector that every PCA arm here shares."""
    f, m = scale_of(((X - mu) ** 2).sum(1), np.einsum("ij,ij->i", Y, Z)), (X - mu) @ mu
    f, m = (Side(a).unpack(Side(a).pack(a)) for a in (f, m))
    return ((Q - mu) @ V) @ (Z * f[:, None]).T + m + (Q @ mu)[:, None]


def leading_axes(X, dims):
    mu = X.mean(0).astype(np.float32)
    R = X - mu
    V = np.linalg.eigh((R.T @ R / len(R)).astype(np.float64))[1][:, ::-1][:, :dims]
    V = quantize_columns(V.astype(np.float32), 8)
    return mu, V, np.ascontiguousarray(R @ V)


def remex_scores(X, Q, bits):
    """remex as released, with the corpus mean, ranked by its own search."""
    q = remex.Quantizer(d=X.shape[1], bits=bits, mean=X.mean(0), seed=42)
    c = q.encode(X)
    S = np.full((len(Q), len(X)), -np.inf, np.float32)
    for i, v in enumerate(Q):   # q.decode alone would leave out the stored mean term and lose 0.03 recall@10 at 1 bit
        idx, sc = q.search(c, v, k=min(200, len(X)))
        S[i, np.asarray(idx).ravel()] = np.asarray(sc).ravel()
    return S, c.nbytes / len(X), 2 * X.shape[1]


def pca_remex_scores(X, Q, bits, dims):
    """remex codes on the leading principal axes, with the 2 bytes of side numbers in place of remex's 8."""
    mu, V, Y = leading_axes(X, dims)
    q = remex.Quantizer(d=dims, bits=bits, seed=42)
    Z = q.decode(q.encode(Y))
    return side_scores(X, Q, mu, V, Y, Z), dims * bits / 8 + 2, 2 * X.shape[1] + X.shape[1] * dims + 2 * dims


def pca_opq_scores(X, Q, dims, M):
    """Product quantization with a learned rotation (OPQ) on the leading principal axes, with the same side numbers."""
    mu, V, Y = leading_axes(X, dims)
    opq = faiss.OPQMatrix(dims, M)
    opq.niter = 10
    ix = faiss.IndexPreTransform(opq, faiss.IndexPQ(dims, M, 8, faiss.METRIC_INNER_PRODUCT))
    ix.train(Y[np.random.default_rng(0).permutation(len(Y))[:20000]])
    ix.add(Y)
    Z = ix.reconstruct_n(0, len(Y))   # the OPQ rotation folds into V, so only the tables of 256 values per axis are extra
    return side_scores(X, Q, mu, V, Y, Z), M + 2, 2 * X.shape[1] + X.shape[1] * dims + 2 * dims + 2 * 256 * dims


def faiss_scores(X, Q, spec):
    d = X.shape[1]
    if spec.startswith("RaBitQ"):
        rot = faiss.RandomRotationMatrix(d, d)
        rot.init(1)
        ix = faiss.IndexPreTransform(rot, faiss.IndexRaBitQ(d, faiss.METRIC_INNER_PRODUCT, int(spec[6:])))
        ix.train(X)
        ix.add(X)
        shared, by = 2 * d, faiss.downcast_index(ix.index).code_size
        D, idx = ix.search(Q, 200)
        S = np.full((len(Q), len(X)), -np.inf, np.float32)
        np.put_along_axis(S, idx, D, 1)
        return S, by, shared
    ix = faiss.index_factory(d, spec, faiss.METRIC_INNER_PRODUCT)
    ix.train(X[np.random.default_rng(0).permutation(len(X))[:40000]])
    ix.add(X)
    out = int(spec.split("_")[1].split(",")[0]) if "_" in spec else d
    shared = 2 * 256 * out + (2 * d * out if spec.startswith("OPQ") else 0)   # tables and rotation at 16 bits
    return Q @ ix.reconstruct_n(0, len(X)).T, ix.sa_code_size(), shared
