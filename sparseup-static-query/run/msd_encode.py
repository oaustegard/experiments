"""Encode the MSD fixture with SparseUp v2 on CPU and keep the vectors (run msd_setup.sh first).

    python3 run/msd_encode.py            # -> cache/msd_<variant>_{docs,queries}.npz, cache/msd_<variant>_meta.npz

`raw` is the fixture text; `alias` is the same text after shimmer/domain-msd's alias rewrite.
"""
import pickle
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp

HERE = Path(__file__).resolve().parent
X = HERE.parents[1]
sys.path.insert(0, str(X / "shimmer" / "domain-msd"))
from lib import load_fixture
from su_job import SU, pack_ids

CACHE = HERE.parent / "cache"


def main():
    texts, queries = load_fixture()
    with open(X / "shimmer" / "domain-msd" / "cache_rewrites.pkl", "rb") as f:
        rw = pickle.load(f)
    variants = {"alias": (rw["docsA"], rw["qA"]), "raw": (texts, [q["text"] for q in queries])}
    su = SU(X / "sparseup-v2" / "pack" / "hf", "cpu", threads=4)
    for name in sys.argv[1:] or ["alias", "raw"]:
        if (CACHE / f"msd_{name}_docs.npz").exists():
            print("have", name)
            continue
        d, q = variants[name]
        qt = [su.tokenize(t, "query") for t in q]
        sp.save_npz(CACHE / f"msd_{name}_queries.npz", su.encode_tok(qt, 2048))
        np.savez_compressed(CACHE / f"msd_{name}_meta.npz", **pack_ids(qt))
        sp.save_npz(CACHE / f"msd_{name}_docs.npz", su.encode(d, "document", 512, budget=2048, log=name))
        print(name, "done", flush=True)


if __name__ == "__main__":
    main()
