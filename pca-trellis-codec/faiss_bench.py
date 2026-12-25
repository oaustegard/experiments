"""FAISS's own quantizers against the trellis code, by size of the code alone and with the shared tables counted.

    python3 faiss_bench.py fiqa-bge ...      appends one JSON line per arm to results/faiss.jsonl

Every FAISS index is trained on all the vectors it then encodes. An arm whose name ends in "+2" also gets what the trellis code has:
centred vectors and two stored numbers per vector, a scale and the inner product with the mean. IVF arms search every list.
"""
import json
import sys
import time
from functools import partial

import faiss
import numpy as np

from baselines import side_scores
from bench import HERE, Judge, load
from codec import PcaTrellis

IP = faiss.METRIC_INNER_PRODUCT


def rotation(d):
    r = faiss.RandomRotationMatrix(d, d)
    r.init(1)
    return r


def beam(ix, width):
    """A wider search than FAISS's default of 5 for the residual quantizers: slower to encode, more accurate."""
    q = faiss.downcast_index(ix.index).prq
    for i in range(q.nsplits):
        faiss.downcast_AdditiveQuantizer(q.subquantizer(i)).max_beam_size = width
    return ix


def arms(d):
    """family, spec, function that makes an empty index, bytes of shared tables: codebooks at 2 bytes per number, rotations at 1"""
    def fac(s):
        return lambda: faiss.index_factory(d, s, IP)

    for M in (32, 64, 96, 128, 192, 256):
        if d % M == 0:
            yield "OPQ+PQ", f"{M}x8", fac(f"OPQ{M}_{d},PQ{M}x8"), d * d + 512 * d
            yield "OPQ+IVF+PQ", f"256 lists, {M}x8", fac(f"OPQ{M}_{d},IVF256,PQ{M}x8"), d * d + 2 * 512 * d
    for m in (3, 4, 6, 8, 12):
        yield "OPQ+PRQ", f"16x{m}x8", lambda m=m: beam(fac(f"OPQ16_{d},PRQ16x{m}x8")(), 16), d * d + 512 * d * m
        yield "OPQ+PLSQ", f"16x{m}x8", fac(f"OPQ16_{d},PLSQ16x{m}x8"), d * d + 512 * d * m
    for b in (1, 2, 3, 4):
        q = getattr(faiss.ScalarQuantizer, f"QT_{b}bit_tqmse")
        yield "TurboQuant", f"{b}-bit", lambda q=q: faiss.IndexPreTransform(rotation(d), faiss.IndexScalarQuantizer(d, q, IP)), 0
        yield "RaBitQ", f"{b}-bit", lambda b=b: faiss.IndexPreTransform(rotation(d), faiss.IndexRaBitQ(d, IP, b)), 0
        yield "IVF+RaBitQ", f"256 lists, {b}-bit", fac(f"RR{d},IVF256,RaBitQ{b}"), 512 * d
    for k in (128, 192, 256, 384, 512):
        yield "PCA+SQ4", f"{k} axes", fac(f"PCA{k},SQ4"), d * k + 4 * k


def record(name, n, d, judge, family, spec, by, shared, S, **kw):
    r = {"data": name, "n": n, "d": d, "family": family, "spec": spec, "code": round(by, 1), "total": round(by + (shared + 2 * d) / n, 1), **judge(S), **kw}
    print(json.dumps(r), flush=True)
    with open(HERE / "results/faiss.jsonl", "a") as f:
        f.write(json.dumps(r) + "\n")


def main():
    only = [a[7:] for a in sys.argv[1:] if a.startswith("--only=")]
    sizes = [a[7:] for a in sys.argv[1:] if a.startswith("--size=")]   # --size=96x8 or --size=16x6x8 runs that size alone
    for name in [a for a in sys.argv[1:] if not a.startswith("--")]:
        X, Q, rel = load(name)
        judge, n, d = Judge(X, Q, rel), len(X), X.shape[1]
        mu, rotations = X.mean(0), {}
        R, eye = np.ascontiguousarray(X - mu), np.eye(d, dtype=np.float32)

        put = partial(record, name, n, d, judge)
        if not only or "trellis" in only:
            for B in (32, 48, 64, 96, 128, 192, 256):
                t0 = time.time()
                c = PcaTrellis(X, B)
                P = c.encode(X)
                fit = time.time() - t0
                put("trellis", f"{B} bytes", P.shape[1], c.shared_bytes - 2 * d, c.scores(Q, P), build_s=round(fit, 1))
        for family, spec, make, shared in arms(d):
            if only and family not in only or sizes and not any(spec.endswith(s) for s in sizes):
                continue
            own = family in ("RaBitQ", "IVF+RaBitQ", "OPQ+IVF+PQ")   # these centre by themselves; rank by FAISS's own search
            for data in (X,) if own else (R,) if family.startswith("OPQ") else (X, R):   # a learned codebook takes in the mean, so R serves both arms
                ix, t0 = make(), time.time()
                key = spec.split("x")[0].split(", ")[-1] if family.startswith("OPQ") else None
                rot = ix.chain.at(0)
                if key in rotations:   # one learned rotation serves every index that asks for the same one
                    rot = rotations[key]
                    faiss.copy_array_to_vector(rot[0], faiss.downcast_VectorTransform(ix.chain.at(0)).A)
                    ix.chain.at(0).is_trained, ix.is_trained = True, False
                ix.train(data)
                if key and key not in rotations:
                    rotations[key] = (faiss.vector_to_array(faiss.downcast_VectorTransform(rot).A),)
                ix.add(data)
                build, core = round(time.time() - t0, 1), faiss.downcast_index(ix.index)
                if own:
                    if "IVF" in family:
                        core.nprobe = core.nlist
                    D, idx = ix.search(Q, 200)
                    S = np.full((len(Q), n), -np.inf, np.float32)
                    np.put_along_axis(S, idx, D, 1)
                    put(family, spec, core.code_size + ("IVF" in family), shared, S, build_s=build)   # one byte says which of 256 lists
                    continue
                Z, by = ix.reconstruct_n(0, n), core.sa_code_size()
                if data is X or family.startswith("OPQ"):
                    put(family, spec, by, shared, Q @ Z.T, build_s=build)
                if data is R:
                    put(family + " +2", spec, by + 2, shared, side_scores(X, Q, mu, eye, R, Z), build_s=build)


if __name__ == "__main__":
    main()
