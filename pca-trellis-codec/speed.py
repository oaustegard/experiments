"""One-thread search time over 100,000 vectors: the trellis code read straight from its packed bytes, and FAISS's indexes.

    python3 speed.py        writes results/speed.json; run it on an otherwise idle machine
"""
import ctypes
import json
import subprocess
import time
from pathlib import Path

import faiss
import numpy as np

from bench import HERE, load
from codec import PcaTrellis, _f, _i, _p, _u
from faiss_bench import IP, rotation

CPU = Path("/proc/cpuinfo").read_text()
AVX = "avx512bw" in CPU
QUERIES, TIMED, REPEATS = 200, 50, 5   # recall over the first, time over the second


def scanner():
    flags = [] if AVX else ["-DNO512"]
    subprocess.run(["gcc", "-O3", "-march=native", "-ffast-math", "-shared", "-fPIC", *flags, str(HERE / "scan.c"), "-o", str(HERE / "scan.so")], check=True)
    return ctypes.CDLL(str(HERE / "scan.so"))


class TrellisScan:
    def __init__(self, X, code_bytes):
        self.c, self.n = PcaTrellis(X, code_bytes), len(X)
        P = self.c.encode(X)
        self.f, self.m = self.c.f.unpack(P[:, code_bytes]), self.c.m.unpack(P[:, code_bytes + 1])
        self.packed, self.bytes = P, P.shape[1]
        self.P = np.pad(P, ((0, 1), (0, 2)))      # room for 4-byte reads
        self.out = np.empty(self.n, np.float32)

    def scores(self, fn, q):
        c = self.c
        T = np.ascontiguousarray(c.val * ((q - c.mu) @ c.V)[:, None], np.float32)
        fn(_p(self.P, _u), ctypes.c_long(self.n), self.P.shape[1], len(c.K), _p(c.K, _i), _p(T, _f), c.L, _p(self.out, _f))
        return self.out * self.f + self.m

    def check(self, fn, Q):
        want, whole = self.c.scores(Q, self.packed), self.n // 16 * 16   # the AVX-512 scan does whole groups of 16
        for q, w in zip(Q, want):
            assert np.abs(self.scores(fn, q) + q @ self.c.mu - w)[:whole].max() < 1e-4

    def search(self, fn, q):
        return np.argpartition(-self.scores(fn, q), 10)[:10]


def faiss_search(ix, q):
    return ix.search(q[None], 10)[1][0]


def faiss_arms(d):
    """A random rotation stands in for OPQ's learned one: it costs the same to apply and saves many minutes of training."""
    def pre(ix):
        return faiss.IndexPreTransform(rotation(d), ix)

    def ivf(bits):
        ix = faiss.IndexIVFRaBitQ(faiss.IndexFlatIP(d), d, 1024, IP, True, bits)
        ix.nprobe = 64
        return pre(ix)

    sq = faiss.ScalarQuantizer
    yield "PQ 192x4 fast scan", lambda: faiss.index_factory(d, f"RR{d},PQ192x4fs", IP)
    yield "PQ 96x8", lambda: faiss.index_factory(d, f"RR{d},PQ96x8", IP)
    for b in (1, 2):
        yield f"RaBitQ {b}-bit", lambda b=b: pre(faiss.IndexRaBitQ(d, IP, b))
        yield f"TurboQuant {b}-bit", lambda b=b: pre(faiss.IndexScalarQuantizer(d, getattr(sq, f"QT_{b}bit_tqmse"), IP))
        yield f"IVF 1024 + RaBitQ {b}-bit, 64 lists", lambda b=b: ivf(b)
    yield "exact float32", lambda: faiss.IndexFlatIP(d)


def main():
    X, Q, _ = load("quora-eg2")
    Q = Q[:QUERIES]
    true = np.argsort(-(Q @ X.T), axis=1, kind="stable")[:, :10]
    out = {"cpu": CPU.split("model name")[1].split(":")[1].split("\n")[0].strip(), "avx512bw": AVX, "vectors": len(X), "threads": 1, "rows": []}

    def bench(name, by, search):
        search(Q[0])
        ms = []
        for _ in range(REPEATS):
            t = time.perf_counter()
            for q in Q[:TIMED]:
                search(q)
            ms.append((time.perf_counter() - t) / TIMED * 1000)
        hit = float(np.mean([len(set(search(q)) & set(b)) / 10 for q, b in zip(Q, true)]))
        out["rows"].append({"name": name, "bytes": by, "ms": round(min(ms), 2), "ms_median": round(sorted(ms)[REPEATS // 2], 2), "recall10": round(hit, 4)})
        print(json.dumps(out["rows"][-1]), flush=True)
        (HERE / "results/speed.json").write_text(json.dumps(out, indent=1))

    lib = scanner()
    for by in (48, 96):
        t = TrellisScan(X, by)
        for name, fn in [("trellis, plain C", lib.scan)] + ([("trellis, AVX-512", lib.scan16)] if AVX else []):
            t.check(fn, Q[:5])
            bench(name, t.bytes, lambda q, t=t, fn=fn: t.search(fn, q))
    for name, make in faiss_arms(X.shape[1]):
        faiss.omp_set_num_threads(4)
        ix = make()
        ix.train(X[:40000])
        ix.add(X)
        core = faiss.downcast_index(ix.index) if isinstance(ix, faiss.IndexPreTransform) else ix
        faiss.omp_set_num_threads(1)
        bench(name, int(core.code_size), lambda q, ix=ix: faiss_search(ix, q))


if __name__ == "__main__":
    main()
