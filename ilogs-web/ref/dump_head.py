"""Golden dump of the output head (ilogs/mac/cpu.py IV2CPU._logits and head_cdf, lines 269-340). Runs INSIDE the jail only
(it imports the ilogs source), after dump_golden.py, from whose x_final rows it starts:

  sh scripts/jail.sh -C /tmp/jail/ilogs -e PYTHONPATH=/tmp/jail/ilogs/.deps:/tmp/jail/ilogs \
     -e ILOGS_HOME=/tmp/jail/ilogs/home -e ILOGS_DEVICE=cpu -e HF_HUB_OFFLINE=1 -e OMP_NUM_THREADS=4 \
     -- python3 ref_dump/dump_head.py --golden golden --out golden

Per scenario S it writes S_head.safetensors and adds to index.json:
  S/head/X8 i8 [R, 1024], rs, rs0 i32 [R]   final norm8 with Gf (iv2.norm8: req8 and rowscale)
  S/head/M i32 [R]                          row max of the logits; C i64 [R] the total of w_j; k i32 [R]
  S/head/m1_key i64 [R], m1 i64 [R, 3]      mode 1 with the row's next token (pairs included): (id, cdf(s), cdf(s + 1))
  S/head/m0_b i64 [R, 4], m0 i64 [R, 4, 3]  mode 0 for b* = cdf(s) and cdf(s + 1) - 1 of the mode-1 answer, and two random b*
  S/head/mx_dl i64 [R, 2], mx_b i64 [R], mx1 i64 [R, 3], mx0 i64 [R, 3]   the v20 n-gram mixture (draft column, weight L):
                                            mode 1 with the next token, then mode 0 at a random b*
  S/head/lg i32 [8, Vc]                     the logits of the first 8 rows (packed columns: V tokens, then the pairs)
"""
import argparse
import json
import os
import sys

import numpy as np
import torch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dump_golden import log, write_safetensors


def read(golden, idx, name):
    t = idx["tensors"][name]
    with open(os.path.join(golden, t["file"]), "rb") as f:
        f.seek(t["offset"])
        dt = {"I8": np.int8, "I32": np.int32, "I64": np.int64}[t["dtype"]]
        return np.frombuffer(f.read(t["nbytes"]), dt).reshape(t["shape"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--golden", default="golden")
    ap.add_argument("--out", default="golden")
    ap.add_argument("--scen", default="A,B,C")
    args = ap.parse_args()
    home = os.environ.get("ILOGS_HOME", os.path.expanduser("~/.ilogs"))
    import ilogs.archive.pairs as P
    P.PAIRS_DIR = os.path.join(home, "ilogs-lm", "pairs")
    from ilogs.mac import cpu, iv2
    m = iv2.load_model(os.path.join(home, "ilogs-lm", "ilogs-lm", "model.safetensors"), "cpu")
    e = cpu.IV2CPU(m)
    pk = e._pk
    Vc = int(pk["P"])
    log(f"head: Vc {Vc} V {m.V} pbase {m.pbase} mh {m.mh} shh {m.shh}")
    with open(os.path.join(args.golden, "index.json")) as f:
        idx = json.load(f)
    rng = np.random.default_rng(20261216)
    for sc in args.scen.split(","):
        x = torch.from_numpy(read(args.golden, idx, f"{sc}/rows/x_final").astype(np.int64))
        tok = read(args.golden, idx, f"{sc}/rows/tok").astype(np.int64)
        slot = read(args.golden, idx, f"{sc}/rows/rslot").astype(np.int64)
        pos = read(args.golden, idx, f"{sc}/rows/rpos").astype(np.int64)
        R = x.shape[0]
        # next token of the row's slot (the row at pos + 1 in the same slot, else the row's own token)
        nxt = tok.copy()
        where = {(int(s), int(p)): i for i, (s, p) in enumerate(zip(slot, pos))}
        for i in range(R):
            j = where.get((int(slot[i]), int(pos[i]) + 1))
            if j is not None:
                nxt[i] = tok[j]
        X8, rs, rs0 = m.norm8(x, m.Gf)
        lg = e._logits(x)
        assert lg.shape == (R, Vc), lg.shape
        M = lg.amax(-1)
        Cv = torch.cumsum(m.exp_cdf[(M[:, None] - lg).clamp(max=17407)], -1)[:, -1]
        kk = (torch.tensor([int(c).bit_length() for c in Cv]) - 32).clamp(min=0)
        m1 = e.head_cdf(x, torch.from_numpy(nxt), mode=1)
        b = np.stack([m1[:, 1].numpy(), np.maximum(m1[:, 2].numpy() - 1, 0), rng.integers(0, 1 << 30, R), rng.integers(0, 1 << 30, R)], 1)
        m0 = torch.stack([e.head_cdf(None, torch.from_numpy(b[:, q].copy()), mode=0) for q in range(4)], 1)
        # mode 0 at cdf(s) must give back the token (when its interval is not empty)
        nonempty = (m1[:, 2] > m1[:, 1]).numpy()
        assert (m0[:, 0, 0].numpy()[nonempty] == nxt[nonempty]).all(), "mode 0 at cdf(s) does not return the token"
        dcol = rng.integers(0, Vc, R)
        dcol[rng.random(R) < 0.25] = -1
        dl = np.stack([dcol, rng.integers(1, 65536, R)], 1).astype(np.int64)
        mx1 = e.head_cdf(None, torch.from_numpy(nxt), mode=1, dl=torch.from_numpy(dl))
        mxb = rng.integers(0, 1 << 30, R)
        mx0 = e.head_cdf(None, torch.from_numpy(mxb), mode=0, dl=torch.from_numpy(dl))
        t = {
            f"{sc}/head/X8": X8.to(torch.int8).numpy(), f"{sc}/head/rs": rs[:, 0].to(torch.int32).numpy(),
            f"{sc}/head/rs0": rs0[:, 0].to(torch.int32).numpy(), f"{sc}/head/M": M.to(torch.int32).numpy(),
            f"{sc}/head/C": Cv.numpy(), f"{sc}/head/k": kk.to(torch.int32).numpy(),
            f"{sc}/head/m1_key": nxt, f"{sc}/head/m1": m1.numpy(), f"{sc}/head/m0_b": b.astype(np.int64), f"{sc}/head/m0": m0.numpy(),
            f"{sc}/head/mx_dl": dl, f"{sc}/head/mx_b": mxb.astype(np.int64), f"{sc}/head/mx1": mx1.numpy(), f"{sc}/head/mx0": mx0.numpy(),
            f"{sc}/head/lg": lg[:8].to(torch.int32).numpy(),
        }
        assert int(lg.abs().max()) <= 1 << 30
        fn = f"{sc}_head.safetensors"
        info = write_safetensors(os.path.join(args.out, fn), dict(sorted(t.items())))
        idx["files"][fn] = sum(v["nbytes"] for v in info.values())
        for k, v in info.items():
            idx["tensors"][k] = dict(file=fn, **v)
        log(f"{sc}: {R} rows; C max 2^{max(int(c).bit_length() for c in Cv)}; rs max {int(rs.max())}; empty intervals "
            f"{int((~torch.from_numpy(nonempty)).sum())}")
    idx["head"] = {"Vc": Vc, "V": int(m.V), "pbase": int(m.pbase), "mh": int(m.mh), "shh": int(m.shh)}
    with open(os.path.join(args.out, "index.json"), "w") as f:
        json.dump(idx, f, indent=1)


if __name__ == "__main__":
    main()
