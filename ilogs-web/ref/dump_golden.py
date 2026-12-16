#!/usr/bin/env python3
"""Golden dump of one ilogs-int-v3 layer step (DESIGN.md 5.1). Runs INSIDE the jail only (it imports the ilogs source).

    python3 ref/dump_golden.py --out golden [--scen A,B,C] [--max-steps N] [--no-forward-check]

Re-runs ilogs/mac/cpu.py IV2CPU.step_rows (lines 241-263) layer by layer, calling the model's own methods, with taps between
them. It proves its own faithfulness (all asserted every step):
  1. the softmax intermediates S, M, dd, P, l, accPV are recomputed in a transcription of iv2.py _softmax_pv and the resulting o
     equals m._softmax_pv(...) (and the o of the real batched attention);
  2. the final residual after all layers equals the real e.step_rows(tok, rslot, rpos, cache) on a second cache;
  3. the same tokens through IntV3M.forward give the same final residual of every row.
Output: hand-written safetensors files (8-byte length, JSON header, little-endian bytes; I8/I32/I64) + index.json (scenario
metadata, shape, dtype, sha256 per tensor).
"""
import argparse
import hashlib
import json
import os
import sys
import time
from collections import defaultdict

import numpy as np
import torch

I64 = torch.int64
NEG = -(1 << 31)
SCEN_LAYERS = {"A": [0, 12], "B": [0], "C": [0, 3]}
SCEN_FULL = {"A": [0, 1, 5, 56, 57, 58, 71], "B": [0, 13, 14, 19], "C": [248, 249, 250, 516, 517, 599]}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ---------------------------------------------------------------------------------------------------- safetensors
def to_np(t, dt):
    """int tensor -> little-endian numpy of dtype dt ('i8'/'i32'/'i64'); asserts that every value fits."""
    t = t.detach().to(I64).contiguous()
    info = {"i8": (-128, 127), "i32": (-(1 << 31), (1 << 31) - 1), "i64": (-(1 << 63), (1 << 63) - 1)}[dt]
    if t.numel():
        assert int(t.min()) >= info[0] and int(t.max()) <= info[1], f"value does not fit {dt}"
    return t.numpy().astype({"i8": "<i1", "i32": "<i4", "i64": "<i8"}[dt])


ST_DT = {"<i1": "I8", "|i1": "I8", "<i4": "I32", "<i8": "I64"}


def write_safetensors(path, tensors):
    """tensors: ordered dict name -> numpy array (little-endian int). Returns {name: {dtype, shape, offset, nbytes, sha256}}
    with offset relative to the start of the data section."""
    hdr, off, info = {}, 0, {}
    for k, a in tensors.items():
        n = a.nbytes
        hdr[k] = {"dtype": ST_DT[a.dtype.str], "shape": list(a.shape), "data_offsets": [off, off + n]}
        info[k] = {"dtype": ST_DT[a.dtype.str], "shape": list(a.shape), "offset": off, "nbytes": n,
                   "sha256": hashlib.sha256(a.tobytes()).hexdigest()}
        off += n
    h = json.dumps(hdr, separators=(",", ":")).encode()
    h += b" " * (-len(h) % 8)
    with open(path, "wb") as f:
        f.write(len(h).to_bytes(8, "little"))
        f.write(h)
        for a in tensors.values():
            f.write(a.tobytes())
    for v in info.values():
        v["offset"] += 8 + len(h)          # absolute file offset of the tensor's bytes
    return info


# ---------------------------------------------------------------------------------------------------- scenarios
def stream():
    here = os.path.dirname(os.path.abspath(__file__))
    import ilogs.mac as _mac
    p = os.path.join(os.path.dirname(_mac.__file__), "selfcheck_ref.json")
    d = json.load(open(p))
    ent = next(v for v in d.values() if isinstance(v, dict) and "tokens" in v)
    toks = [int(t) for row in ent["tokens"] for t in row]
    assert toks[0] == 151643 and toks[1:7] == [15, 23, 16, 16, 15, 24], toks[:8]
    return toks


def schedule(name, toks, max_steps):
    """list of steps: dict(reset=[slots], rows=[(slot, pos, tok)]); plus (nslots, E, S)."""
    n = len(toks)
    steps = []
    if name == "A":
        nsteps, nsl, E, S = 72, 3, 1, 96
        off = {0: 0, 1: 40, 2: 80}
        for t in range(nsteps):
            reset, rows = [], []
            if t == 36:
                reset.append(2)
                off[2] = 120
            for s, start in ((0, 0), (1, 10), (2, 0)):
                if t < start:
                    continue
                pos = t - (36 if (s == 2 and t >= 36) else start)
                rows.append((s, pos, toks[(off[s] + pos) % n]))
            steps.append(dict(reset=reset, rows=rows))
    elif name == "B":
        nsteps, nsl, E, S = 20, 1, 4, 100
        for t in range(nsteps):
            steps.append(dict(reset=[], rows=[(0, 4 * t + j, toks[(4 * t + j) % n]) for j in range(4)]))
    elif name == "C":
        nsteps, nsl, E, S = 600, 1, 1, 601
        for t in range(nsteps):
            steps.append(dict(reset=[], rows=[(0, t, toks[t % n])]))
    else:
        raise ValueError(name)
    return steps[:max_steps], nsl, E, S


# ---------------------------------------------------------------------------------------------------- the run
class Run:
    def __init__(self, e, O, iv2, name, args):
        self.e, self.O, self.iv2, self.name, self.args = e, O, iv2, name, args
        m = e.m
        self.m = m
        self.layers = SCEN_LAYERS[name]
        self.light = {l: defaultdict(list) for l in self.layers}
        self.full = {l: defaultdict(list) for l in self.layers}
        self.rows = defaultdict(list)
        self.n_light = 0
        self.n_full = 0
        self.full_idx = []

    # -- helpers --------------------------------------------------------------------------------------------
    def norm_taps(self, x, Gn, mN, shN, real):
        """transcription of IntV3M.norm8s (spec L1/L10); asserts the real output."""
        O = self.O
        s0 = (O.bitlen(x.abs().amax(-1, keepdim=True)) - 18).clamp(min=0)
        xs = x >> s0
        n = O.isqrt((xs * xs).sum(-1, keepdim=True)) + 1
        R = torch.div(torch.full_like(n, mN << 30), n, rounding_mode="floor")
        y = (xs * R + (1 << 15)) >> 16
        X8 = ((y * Gn + (1 << (shN - 1))) >> shN).clamp(-127, 127)
        assert torch.equal(X8, real[0]), "norm taps differ from norm8s"
        return s0[:, 0], n[:, 0], R[:, 0], X8

    def qk_taps(self, raw, Gn):
        O, iv2 = self.O, self.iv2
        s0 = (O.bitlen(raw.abs().amax(-1, keepdim=True)) - 18).clamp(min=0)
        xs = raw >> s0
        s = O.isqrt((xs * xs).sum(-1, keepdim=True)) + 1
        Rn = torch.div(torch.full_like(s, iv2.TQ << 30), s, rounding_mode="floor")
        Nn = (xs * Rn + (1 << 29)) >> 30
        Xr, sr, s0r = O.normalize(raw, iv2.TQ)
        assert torch.equal(Nn, Xr) and torch.equal(s, sr) and torch.equal(s0, s0r), "qk taps differ from O.normalize"
        return s0[..., 0], s[..., 0], Rn[..., 0]

    def attn_row(self, l, c, q8, SH, b, p, nmax):
        """transcription of iv2._softmax_pv for one row (slot b, position p): q8 [H,128], SH [H,1] ->
        dict of taps; asserts o equals m._softmax_pv over the same operands."""
        m, O, iv2 = self.m, self.O, self.iv2
        H, HK = m.nh, c.hk[l]
        G = H // HK
        win = m.win[l]
        if c.ring[l]:
            Kt, Vv, kp = c.Kt[l][b], c.V[l][b], c.kpos[l][b]
        else:
            Kt, Vv, kp = c.Kt[l][b, :, :, :nmax], c.V[l][b, :, :nmax], c.kpos[l][b, :nmax]
        n = kp.shape[0]
        hw = (getattr(m, "head_win", None) or {}).get(l)
        vis = (kp >= 0) & (kp <= p)
        if win is not None:
            wh = torch.tensor([(hw.get(h, win)[0] if hw else win[0]) for h in range(HK)])[:, None]
            vis = vis[None] & ((kp[None] >= p - (wh - 1)) | (kp[None] < win[1]))
        else:
            vis = vis[None].expand(HK, n)
        vis4 = vis[:, None, :].expand(HK, G, n)[None]                                   # [1, HK, G, n]
        qg = q8.reshape(1, HK, G, iv2.HD)
        shg = SH.reshape(1, HK, G, 1)
        s = m._scores(qg, Kt[None])                                                      # [1, HK, G, n] int64
        C1, C2, C3 = iv2.POLY
        Mx = torch.where(vis4, s, torch.full_like(s, -(1 << 62))).amax(-1, keepdim=True)
        dd = m._shift(Mx - torch.where(vis4, s, Mx), shg)
        e_, f = dd >> 6, dd & 63
        y = 32768 - ((f * (C1 - ((f * (C2 - ((f * C3) >> 6))) >> 6))) >> 6)
        P = ((y >> 3).clamp(max=4095) >> e_.clamp(max=31)) * vis4
        l_ = P.sum(-1, keepdim=True).clamp(min=1)
        accPV = torch.einsum("xjgn,jnd->xjgd", P, Vv.to(I64))
        a16 = accPV << iv2.OSH
        o = torch.sign(a16) * O.idiv(a16.abs() + (l_ >> 1), l_, qbits=40)
        o_ref = m._softmax_pv(s, vis4, Vv[None], n, shg)
        assert torch.equal(o, o_ref), "softmax transcription differs from m._softmax_pv"
        Sm = torch.where(vis4, s, torch.full_like(s, NEG))
        return dict(S=Sm.reshape(H, n), M=Mx.reshape(H), P=P.reshape(H, n), l=l_.reshape(H), accPV=accPV.reshape(H, iv2.HD),
                    o=o.reshape(H, iv2.HD))

    # -- one step ---------------------------------------------------------------------------------------------
    @torch.no_grad()
    def step(self, tok, rslot, rpos, c, full):
        e, m, O, iv2 = self.e, self.m, self.O, self.iv2
        F32 = torch.float32
        tok, rslot, rpos = (torch.as_tensor(t, dtype=I64) for t in (tok, rslot, rpos))
        R, H = tok.shape[0], m.nh
        x = m.embed(tok).view(R, m.dm)
        # ---- grouping of cpu.py step_rows, verbatim
        sl_np = rslot.numpy()
        U_np, inv_np, cnt = np.unique(sl_np, return_inverse=True, return_counts=True)
        T = int(cnt.max())
        order = np.argsort(inv_np, kind="stable")
        start = np.concatenate([[0], np.cumsum(cnt)[:-1]])
        col = np.arange(R) - np.repeat(start, cnt)
        idx_np = np.zeros((len(U_np), T), np.int64); pad_np = np.ones((len(U_np), T), bool)
        idx_np[inv_np[order], col] = order; pad_np[inv_np[order], col] = False
        U, idx, pad = torch.from_numpy(U_np.astype(np.int64)), torch.from_numpy(idx_np), torch.from_numpy(pad_np)
        ps = rpos[idx]
        sel = ~pad.reshape(-1)
        dest = idx.reshape(-1)[sel]
        nmax = int(rpos.max()) + 1
        if full:
            base = self.n_light
            self.full_idx.extend(range(base, base + R))
            self.n_full += R
        self.n_light += R
        for l, p in enumerate(m.layers):
            s1, s2, sa, sd = p["static"]
            assert (s1, s2, sa, sd) == (1, 1, 1, 0) and m.dblock == 128, ("unsupported model", p["static"], m.dblock)
            tap = l in self.light
            lt, fl = (self.light[l], self.full[l]) if tap else (None, None)
            fa = (lambda k, t: fl[k].append(t)) if (tap and full) else (lambda k, t: None)
            if tap:
                lt["x_in"].append(to_np(x, "i32"))
            fa("x_in", to_np(x, "i32"))
            # norm 1
            X1 = m.norm8s(x, p["G1"], *p["n1"])
            s0, n_, R_, X8 = self.norm_taps(x, p["G1"], *p["n1"], X1)
            fa("n1_s0", to_np(s0, "i32")); fa("n1_n", to_np(n_, "i32")); fa("n1_R", to_np(R_, "i64")); fa("X8_1", to_np(X8, "i8"))
            # qkv
            lin = p["qkv"]
            acc = lin.acc(X1[0])
            yq_full = O.requant(acc * X1[1] * lin.m, lin.sh - X1[2])
            qkv_real = lin(*X1).view(R, -1)
            assert torch.equal(yq_full, qkv_real), "qkv taps differ"
            qkv = qkv_real
            hk = c.hk[l]
            qraw = qkv[:, :H * iv2.HD].reshape(R, H, iv2.HD)
            kraw = qkv[:, H * iv2.HD:(H + hk) * iv2.HD].reshape(R, hk, iv2.HD)
            q = e._qk(qraw, p["Gq"], p["mq"], p["shq"], iv2.QMAX, rpos)
            k = e._qk(kraw, p["Gk"], p["mk"], p["shk"], 127, rpos)
            v = qkv[:, (H + hk) * iv2.HD:].clamp(-127, 127).reshape(R, hk, iv2.HD)
            Q15 = q
            q, eq = m.q8_rows(q)
            SH = p["SH"] - eq
            cs = c.slot_of(l, rpos)
            c.Kt[l][rslot, :, :, cs] = k.to(F32)
            c.V[l][rslot, :, cs, :] = v.to(F32)
            c.kpos[l][rslot, cs] = rpos
            if tap:
                lt["K8"].append(to_np(k, "i8")); lt["V8"].append(to_np(v, "i8")); lt["cslot"].append(to_np(cs, "i32"))
            if tap and full:
                a0 = self.qk_taps(qraw, p["Gq"]); a1 = self.qk_taps(kraw, p["Gk"])
                fa("acc_qkv", to_np(acc, "i32")); fa("y_qkv", to_np(yq_full, "i64"))
                yq = yq_full.clone(); yq[:, (H + hk) * iv2.HD:] = yq[:, (H + hk) * iv2.HD:].clamp(-127, 127)
                fa("yq", to_np(yq, "i32"))
                fa("qk_s0", to_np(torch.cat([a0[0], a1[0]], 1), "i32")); fa("qk_s", to_np(torch.cat([a0[1], a1[1]], 1), "i32"))
                fa("qk_R", to_np(torch.cat([a0[2], a1[2]], 1), "i64"))
                fa("Q15", to_np(Q15, "i32")); fa("K8", to_np(k, "i8")); fa("V8", to_np(v, "i8"))
                fa("qe", to_np(eq[..., 0], "i32")); fa("Q8", to_np(q, "i8")); fa("qshift", to_np(SH[..., 0], "i32"))
                fa("cslot", to_np(cs, "i32")); fa("kpos", to_np(c.kpos[l][rslot], "i32"))
            # attention (the real batched path)
            ob = e._attend_batch(l, q, SH, U, idx, pad, ps, c).reshape(-1, H * iv2.HD)
            o = torch.empty(R, H * iv2.HD, dtype=I64)
            o[dest] = ob[sel]
            if tap and full:
                rows = defaultdict(list)
                for r in range(R):
                    d = self.attn_row(l, c, q[r], SH[r], int(rslot[r]), int(rpos[r]), nmax)
                    assert torch.equal(d["o"].reshape(-1), o[r]), "transcribed o differs from the real batched attention"
                    for kk, vv in d.items():
                        rows[kk].append(vv)
                for kk, dt in (("S", "i32"), ("M", "i32"), ("P", "i32"), ("l", "i32"), ("accPV", "i32"), ("o", "i32")):
                    fa(kk, to_np(torch.stack(rows[kk]), dt))
            # o site and residual
            A8 = O.requant(o << p["ev"], torch.tensor(p["sa"])).clamp(-127, 127)
            site = m.site8(o << p["ev"], sa, p["sa"])
            assert torch.equal(A8, site[0]) and bool((site[1] == 1).all()) and bool((site[2] == 0).all())
            lo_ = p["o"]
            acc_o = lo_.acc(A8)
            y_o = O.requant(acc_o * lo_.m, lo_.sh)
            assert torch.equal(y_o, lo_(*site))
            x = (x + y_o).clamp(-iv2.SAT, iv2.SAT)
            if tap and full:
                fa("A8", to_np(A8, "i8")); fa("acc_o", to_np(acc_o, "i32")); fa("y_o", to_np(y_o, "i64")); fa("x_mid", to_np(x, "i32"))
            # norm 2, gu, silu, block-scaled down
            X2 = m.norm8s(x, p["G2"], *p["n2"])
            if tap and full:
                self.norm_taps(x, p["G2"], *p["n2"], X2)
                fa("X8_2", to_np(X2[0], "i8"))
            lg_ = p["gu"]
            acc_gu = lg_.acc(X2[0])
            ygu = O.requant(acc_gu * lg_.m, lg_.sh)
            assert torch.equal(ygu, lg_(*X2))
            gg, u = ygu.chunk(2, -1)
            h = m.silu_mul(gg, u)
            yd, De = m.down_block(p["down"], h)
            if tap and full:
                ld = p["down"]
                cap = 127 << m.decap
                hb = h.clamp(-cap, cap).unflatten(-1, (-1, m.dblock))
                ee = (O.bitlen(hb.abs().amax(-1, keepdim=True)) - 7).clamp(min=0)
                d8 = O.requant(hb, ee).clamp(-127, 127)
                pp = None
                for j in range(hb.shape[-2]):
                    k0 = j * m.dblock
                    a = torch._int_mm(d8[:, j].to(torch.int8).contiguous(), ld.wt[k0:k0 + m.dblock].contiguous()).to(I64) << ee[:, j]
                    pp = a if pp is None else pp + a
                y_d = O.requant(pp * ld.m, ld.sh)
                assert torch.equal(y_d, yd) and torch.equal(ee[..., 0], De), "down taps differ from down_block"
                fa("acc_gu", to_np(acc_gu, "i32")); fa("g", to_np(gg, "i32")); fa("u", to_np(u, "i32")); fa("h", to_np(h, "i64"))
                fa("De", to_np(De, "i32")); fa("D8", to_np(d8.reshape(R, -1), "i8")); fa("p", to_np(pp, "i64"))
                fa("y_d", to_np(y_d, "i64"))
            x = (x + yd).clamp(-iv2.SAT, iv2.SAT)
            if tap:
                lt["x_out"].append(to_np(x, "i32"))
            fa("x_out", to_np(x, "i32"))
        return x


def run_scenario(e, O, iv2, name, args, out_tensors, out_meta):
    m = e.m
    toks = stream()
    steps, nsl, E, S = schedule(name, toks, args.max_steps)
    full_steps = [s for s in SCEN_FULL[name] if s < len(steps)]
    run = Run(e, O, iv2, name, args)
    c, c2 = e.new_rcache(nsl, S, E), e.new_rcache(nsl, S, E)
    xs_final, segs, offs = [], defaultdict(list), [0]
    t0 = time.time()
    for t, st in enumerate(steps):
        if st["reset"]:
            c.reset(st["reset"]); c2.reset(st["reset"])
            for s in st["reset"]:
                segs[s].append([])
        rows = st["rows"]
        tok = [r[2] for r in rows]; rslot = [r[0] for r in rows]; rpos = [r[1] for r in rows]
        seen = defaultdict(int)
        for s_, p_, k_ in rows:
            if not segs[s_]:
                segs[s_].append([])
            assert p_ == len(segs[s_][-1]) + seen[s_], "positions of a slot must be consecutive from 0"
            seen[s_] += 1
        base = run.n_light
        # light rows taps (scenario level)
        tt = torch.tensor(tok, dtype=I64)
        run.rows["tok"].append(to_np(tt, "i32")); run.rows["rslot"].append(to_np(torch.tensor(rslot), "i32"))
        run.rows["rpos"].append(to_np(torch.tensor(rpos), "i32")); run.rows["step"].append(np.full(len(rows), t, "<i4"))
        run.rows["emb_w8"].append(to_np(m.emb_w8[tt], "i8")); run.rows["emb_m"].append(to_np(m.emb_m[tt], "i64"))
        x = run.step(tok, rslot, rpos, c, t in full_steps)
        x2 = e.step_rows(tok, rslot, rpos, c2)
        assert torch.equal(x, x2), f"{name} step {t}: tapped step differs from e.step_rows"           # self-assert 2
        run.rows["x_final"].append(to_np(x, "i32"))
        for i, (s_, p_, k_) in enumerate(rows):
            segs[s_][-1].append((k_, base + i))
        xs_final.append(x)
        offs.append(offs[-1] + len(rows))
        if t % 10 == 0 or t == len(steps) - 1:
            log(f"[{name}] step {t + 1}/{len(steps)}  rows {offs[-1]}  {time.time() - t0:.1f}s")
    # self-assert 3: IntV3M.forward over each slot segment
    if not args.no_forward_check:
        X = torch.cat(xs_final)
        nseg = 0
        for s_, ss in segs.items():
            for seg in ss:
                if not seg:
                    continue
                tk = torch.tensor([[k for k, _ in seg]], dtype=I64)
                cache = m.new_cache(1, len(seg), ring=False)
                xf = m.forward(tk, cache, 0)[0]
                assert torch.equal(xf, X[[i for _, i in seg]]), f"{name} slot {s_}: IntV3M.forward differs"
                nseg += 1
        log(f"[{name}] self-assert 3: IntV3M.forward matches on {nseg} segments")
    log(f"[{name}] self-asserts 1, 2 and 3 passed ({time.time() - t0:.1f}s)")
    # collect
    nl, nf = run.n_light, run.n_full
    rowsd = {f"{name}/rows/{k}": np.concatenate(v) for k, v in run.rows.items()}
    out_tensors[(name, "rows")] = rowsd
    for l in run.layers:
        d = {}
        for k, v in run.light[l].items():
            d[f"{name}/L{l}/{k}"] = np.concatenate(v)
        d[f"{name}/L{l}/full_idx"] = np.asarray(run.full_idx, "<i4")
        for k, v in run.full[l].items():
            key = f"{name}/L{l}/{k}"
            if key not in d or k in ("x_in", "x_out", "K8", "V8", "cslot"):
                key = f"{name}/L{l}/full/{k}" if key in d else key
            d[key] = np.concatenate(v)
        out_tensors[(name, f"L{l}")] = d
    out_meta[name] = dict(
        slots=nsl, E=E, S=S, steps=len(steps), rows=nl, full_rows=nf, layers=run.layers, full_steps=full_steps,
        step_offsets=offs, resets=[[t, s] for t, st in enumerate(steps) for s in st["reset"]],
        layer_cfg={str(l): dict(window=(m.win[l][0] if m.win[l] else None), sinks=(m.win[l][1] if m.win[l] else None),
                               ring=bool(c.ring[l]), n=int(c.n[l]), Wr=int(c.Wr[l]), kv_heads=int(c.hk[l]),
                               head_windows={str(h): list(w) for h, w in (m.head_win.get(l) or {}).items()})
                   for l in run.layers},
        row_order="rows flattened step-major (offsets: step_offsets); light taps: [rows, ...] for every row; full taps "
                  "(no 'full/' prefix on names not shared with light) have leading dim = full rows, in order of L<l>/full_idx",
        self_asserts=dict(softmax_transcription=True, step_rows_equal=True, forward_equal=not args.no_forward_check))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="golden")
    ap.add_argument("--scen", default="A,B,C")
    ap.add_argument("--max-steps", type=int, default=10 ** 9)
    ap.add_argument("--no-forward-check", action="store_true")
    ap.add_argument("--model", default=None)
    args = ap.parse_args()
    home = os.environ.get("ILOGS_HOME", os.path.expanduser("~/.ilogs"))
    model = args.model or os.path.join(home, "ilogs-lm", "ilogs-lm", "model.safetensors")
    import ilogs.archive.pairs as P
    P.PAIRS_DIR = os.path.join(home, "ilogs-lm", "pairs")
    from ilogs.mac import cpu, iv2
    from ilogs.mac import intops as O
    t0 = time.time()
    m = iv2.load_model(model, "cpu")
    e = cpu.IV2CPU(m)
    log(f"model loaded in {time.time() - t0:.1f}s; layers {m.L} windows {m.win} head_win {m.head_win} dblock {m.dblock}")
    os.makedirs(args.out, exist_ok=True)
    tensors, meta = {}, {}
    T0 = time.time()
    for name in args.scen.split(","):
        run_scenario(e, O, iv2, name, args, tensors, meta)
    index = {"format": "ilogs-golden-v1", "dtype_note": "I8/I32/I64 little-endian; offsets are absolute file offsets",
             "model": dict(layers=m.L, dm=m.dm, heads=m.nh, vocab=m.V, dblock=m.dblock, windows=[w[0] if w else None for w in m.win]),
             "scenarios": meta, "files": {}, "tensors": {}}
    total = 0
    for (name, part), d in tensors.items():
        fn = f"{name}_{part}.safetensors"
        info = write_safetensors(os.path.join(args.out, fn), dict(sorted(d.items())))
        index["files"][fn] = sum(v["nbytes"] for v in info.values())
        for k, v in info.items():
            index["tensors"][k] = dict(file=fn, **v)
        total += os.path.getsize(os.path.join(args.out, fn))
    with open(os.path.join(args.out, "index.json"), "w") as f:
        json.dump(index, f, indent=1)
    log(f"wrote {len(index['tensors'])} tensors in {len(index['files'])} files, {total / 1e6:.2f} MB; total run {time.time() - T0:.1f}s")


if __name__ == "__main__":
    main()
