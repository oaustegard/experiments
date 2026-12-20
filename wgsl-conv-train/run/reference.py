"""PyTorch reference for training the 64->256 upsampler in WGSL (GPU bridge).

    python3 -I run/reference.py fixtures   # gradcheck fixtures -> fixtures/gradcheck/
    python3 -I run/reference.py selftest   # flat round trip, f32 vs f64 gradients, Adam reference
    python3 -I run/reference.py schedule|traj|eval

Flat parameter layout (what the WGSL trainer's PRM / GRD buffers hold), in layout() order, and inside a block in
forward order (srres: n1, c1, n2, c2, skip if cin != cout; srout: n_out, conv_out):
  conv:      weight as [Cin][K][K][Cout] (torch weight.permute(1,2,3,0)), then bias [Cout]
  GroupNorm: gamma [C], then beta [C]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]          # experiments repo root
sys.path.insert(0, str(ROOT))
from _lib.paths import experiment  # noqa: E402

sys.path.insert(0, str(experiment("wgsl-image-diffusion") / "train"))
import numpy as np  # noqa: E402
import torch  # noqa: E402
import torch.nn.functional as F  # noqa: E402
from upsample import Upsampler, SRRes, degrade, layout, MPDisc  # noqa: E402,F401  (degrade: used by traj, later)
sys.path.insert(0, str(Path(__file__).resolve().parent))
from mpdisc_ref import disc_chans, disc_flat, disc_modules  # noqa: E402

HERE = Path(__file__).resolve().parents[1]
OUT = HERE / "fixtures" / "gradcheck"
NPZ = Path("/tmp/claude-0/s/212859057441/scratchpad/wid/afhq256.npz")
LR, BETAS, EPS, CLIP = 2e-4, (0.9, 0.99), 1e-8, 1.0


# ---------------------------------------------------------------- flat layout
def _conv_entries(prefix, conv):
    cout, cin, k, _ = conv.weight.shape
    return [(f"{prefix}.w", conv.weight, "conv_w", (cin, k, k, cout)),
            (f"{prefix}.b", conv.bias, "conv_b", (cout,))]


def _gn_entries(prefix, gn):
    return [(f"{prefix}.g", gn.weight, "gn_g", None), (f"{prefix}.b", gn.bias, "gn_b", None)]


def _srres_entries(prefix, m):
    e = _gn_entries(f"{prefix}.n1", m.n1) + _conv_entries(f"{prefix}.c1", m.c1)
    e += _gn_entries(f"{prefix}.n2", m.n2) + _conv_entries(f"{prefix}.c2", m.c2)
    if m.skip is not None:
        e += _conv_entries(f"{prefix}.skip", m.skip)
    return e


def entries_of(model):
    """Ordered [(name, tensor, kind, kit_shape)] for the whole Upsampler, layout() order."""
    e = []
    for kind, name, _, _ in model.ops:
        if kind == "conv_in":
            e += _conv_entries(name, model.conv_in)
        elif kind == "srres":
            e += _srres_entries(name, getattr(model, name))
        elif kind == "srout":
            e += _gn_entries("n_out", model.n_out) + _conv_entries("conv_out", model.conv_out)
    return e


def _kit(t, kind):
    return t.detach().permute(1, 2, 3, 0) if kind == "conv_w" else t.detach()


def to_flat(entries, dtype=None):
    parts = [_kit(t, kind).reshape(-1) for _, t, kind, _ in entries]
    f = torch.cat(parts)
    return f if dtype is None else f.to(dtype)


def grads_flat(entries, dtype=None):
    parts = []
    for _, t, kind, _ in entries:
        g = t.grad
        g = g.permute(1, 2, 3, 0) if kind == "conv_w" else g
        parts.append(g.reshape(-1))
    f = torch.cat(parts)
    return f if dtype is None else f.to(dtype)


def from_flat(entries, flat):
    """Write a flat vector back into the entries' tensors in place."""
    o = 0
    with torch.no_grad():
        for _, t, kind, _ in entries:
            n = t.numel()
            v = flat[o:o + n]
            if kind == "conv_w":
                cout, cin, k, _ = t.shape
                t.copy_(v.reshape(cin, k, k, cout).permute(3, 0, 1, 2))
            else:
                t.copy_(v.reshape(t.shape))
            o += n
    assert o == flat.numel(), (o, flat.numel())


def meta_entries(entries):
    out, o = [], 0
    for name, t, kind, kit in entries:
        out.append({"name": name, "torch_shape": list(t.shape), "kit_shape": list(kit) if kit else list(t.shape),
                    "offset": o, "size": t.numel(), "kind": kind})
        o += t.numel()
    return out, o


def randomize(model, seed):
    """Every parameter random, zero-initialised c2 / conv_out included, so no gradient is structurally zero."""
    g = torch.Generator().manual_seed(seed)
    for _, t, kind, _ in entries_of(model):
        with torch.no_grad():
            if kind == "conv_w":
                fan = t.shape[1] * t.shape[2] * t.shape[3]
                t.copy_(torch.randn(t.shape, generator=g) / fan ** 0.5)
            elif kind == "gn_g":
                t.copy_(1 + 0.2 * torch.randn(t.shape, generator=g))
            else:
                t.copy_(0.1 * torch.randn(t.shape, generator=g))
            t.copy_(t.float())          # values exactly representable in f32


def _clone(model, dtype):
    import copy
    m = copy.deepcopy(model).to(dtype)
    for p in m.parameters():
        p.grad = None
    return m


# ---------------------------------------------------------------- Adam reference
def adam_step(p, g, m, v, step, lr=LR, betas=BETAS, eps=EPS, clip=CLIP):
    """One torch.optim.Adam step after clip_grad_norm_(clip), on flat tensors. Returns (p, m, v, gnorm)."""
    gn = torch.linalg.vector_norm(g)
    g = g * min(1.0, clip / (gn.item() + 1e-6))
    m = betas[0] * m + (1 - betas[0]) * g
    v = betas[1] * v + (1 - betas[1]) * g * g
    mh = m / (1 - betas[0] ** step)
    vh = v / (1 - betas[1] ** step)
    return p - lr * mh / (vh.sqrt() + eps), m, v, gn.item()


# ---------------------------------------------------------------- network
def network_run(model, x, target, dtype):
    m = _clone(model, dtype)
    ent = entries_of(m)
    y = m(x.to(dtype))
    loss = F.l1_loss(y, target.to(dtype))
    loss.backward()
    return m, ent, y.detach(), loss.item(), grads_flat(ent)


def holdout_images(n, hw_lo, hw_hi, seed=0):
    """(x_lo, target_hi) in [-1,1]. Real holdout from afhq256.npz when present, else deterministic random."""
    if NPZ.exists():
        d = np.load(NPZ)
        idx = np.random.default_rng(0).permutation(len(d["s256"]))[:500][:n]
        hi = torch.from_numpy(d["s256"][idx]).permute(0, 3, 1, 2).float() / 127.5 - 1
        lo = torch.from_numpy(d["s64"][idx]).permute(0, 3, 1, 2).float() / 127.5 - 1
        if hw_hi != 256:
            hi = F.interpolate(hi, size=hw_hi, mode="area")
            lo = F.interpolate(hi, size=hw_lo, mode="area")
        return lo, hi, "afhq256.npz holdout (perm seed 0)"
    g = torch.Generator().manual_seed(1234 + seed)
    hi = torch.rand(n, 3, hw_hi, hw_hi, generator=g) * 2 - 1
    lo = F.interpolate(hi, size=hw_lo, mode="area")
    return lo, hi, "deterministic random images in [-1,1] (afhq256.npz not available); lo = area-downsampled hi"


def rel_l2(a, b):
    return (torch.linalg.vector_norm(a.double() - b.double()) / (torch.linalg.vector_norm(b.double()) + 1e-300)).item()


def _save(d, name, t, dtypes):
    r = {}
    for dt in dtypes:
        fn = f"{name}.{dt}.bin"
        t.detach().to(torch.float32 if dt == "f32" else torch.float64).contiguous().numpy().tofile(d / fn)
        r[dt] = fn
    return r


# ---------------------------------------------------------------- fixtures
def fixture_network(tag, lo, hi_, n, seed):
    meta = {}
    model = Upsampler()
    randomize(model, seed)
    x, tgt, src = holdout_images(n, lo, hi_, seed)
    ent = entries_of(model)
    entm, total = meta_entries(ent)
    m64, e64, y64, l64, g64 = network_run(model, x.double(), tgt.double(), torch.float64)
    m32, e32, y32, l32, g32 = network_run(model, x, tgt, torch.float32)
    p0 = to_flat(ent, torch.float64)
    z = torch.zeros_like(p0)
    p1, m1, v1, gn = adam_step(p0, g64, z, z.clone(), 1)
    files = {"x": _save(OUT, f"{tag}.x", x, ["f32"]), "target": _save(OUT, f"{tag}.target", tgt, ["f32"]),
             "params": _save(OUT, f"{tag}.params", p0, ["f32"]),
             "y": _save(OUT, f"{tag}.y", y64, ["f64", "f32"]),
             "grad": _save(OUT, f"{tag}.grad", g64, ["f64"]),
             "grad_torch_f32": _save(OUT, f"{tag}.grad_t32", g32, ["f32"]),
             "params_after_adam": _save(OUT, f"{tag}.params_adam1", p1, ["f64"])}
    meta.update({"kind": "network", "batch": n, "lo": lo, "hi": hi_, "image_source": src, "numel": total,
                 "loss": "mean L1 (F.l1_loss) between model(x) and target",
                 "loss_f64": l64, "loss_torch_f32": l32, "grad_norm_f64": gn,
                 "adam": {"lr": LR, "betas": list(BETAS), "eps": EPS, "clip": CLIP, "step": 1, "m0": 0, "v0": 0},
                 "tensors": entm, "files": files,
                 "grad_rel_l2_torch_f32_vs_f64": {e["name"]: rel_l2(g32[e["offset"]:e["offset"] + e["size"]],
                                                                      g64[e["offset"]:e["offset"] + e["size"]])
                                                    for e in entm}})
    return meta


class Layer:
    """A layer fixture: build() -> (module, entries); fwd(module, *inputs); input shapes."""


def fixture_layers():
    N = 2
    res = {}
    specs = []

    def mk_srres(cin, cout, up, hw, seed, label):
        def build():
            blk = SRRes(cin, cout)
            return blk, _srres_entries("blk", blk)

        def fwd(blk, x):
            if up:
                x = F.interpolate(x, scale_factor=2, mode="nearest")
            return blk(x)
        specs.append((label, build, fwd, [(N, cin, hw, hw)], seed))

    mk_srres(64, 64, False, 32, 11, "srres_64_64_32")
    mk_srres(64, 32, True, 32, 12, "up_srres_64_32_32to64")      # r8-type: up + 64->32 + 1x1 skip
    mk_srres(64, 64, True, 32, 13, "up_srres_64_64_32to64")      # r6-type: up + identity skip

    class Out(torch.nn.Module):
        def __init__(s):
            super().__init__()
            s.n_out = torch.nn.GroupNorm(16, 32)
            s.conv_out = torch.nn.Conv2d(32, 3, 3, padding=1)

    def build_out():
        m = Out()
        return m, _gn_entries("n_out", m.n_out) + _conv_entries("conv_out", m.conv_out)

    def fwd_out(m, h, x):
        return m.conv_out(F.silu(m.n_out(h))) + F.interpolate(x, scale_factor=4, mode="nearest")
    specs.append(("srout_32_3_32", build_out, fwd_out, [(N, 32, 32, 32), (N, 3, 8, 8)], 14))

    for label, build, fwd, shapes, seed in specs:
        g = torch.Generator().manual_seed(seed)
        mod, ent = build()
        for _, t, kind, _ in ent:
            with torch.no_grad():
                fan = t.shape[1] * t.shape[2] * t.shape[3] if kind == "conv_w" else 1
                t.copy_((torch.randn(t.shape, generator=g) / fan ** 0.5 if kind == "conv_w" else
                         (1 + 0.2 * torch.randn(t.shape, generator=g) if kind == "gn_g" else
                          0.1 * torch.randn(t.shape, generator=g))).float())
        xs = [torch.randn(s, generator=g) for s in shapes]
        with torch.no_grad():
            dy_shape = fwd(mod, *xs).shape
        dy = torch.randn(dy_shape, generator=g)
        entm, total = meta_entries(ent)
        files = {}
        out = {}
        for dt, tt in (("f64", torch.float64), ("f32", torch.float32)):
            m2 = _clone(mod, tt)
            # rebuild entries on the clone
            if label.startswith("srout"):
                e2 = _gn_entries("n_out", m2.n_out) + _conv_entries("conv_out", m2.conv_out)
            else:
                e2 = _srres_entries("blk", m2)
            ins = [x.to(tt).requires_grad_(True) for x in xs]
            y = fwd(m2, *ins)
            (y * dy.to(tt)).sum().backward()
            out[dt] = (y.detach(), [i.grad for i in ins], grads_flat(e2))
        p0 = to_flat(ent, torch.float32)
        files["params"] = _save(OUT, f"layer_{label}.params", p0, ["f32"])
        for i, x in enumerate(xs):
            files[f"x{i}"] = _save(OUT, f"layer_{label}.x{i}", x, ["f32"])
        files["dy"] = _save(OUT, f"layer_{label}.dy", dy, ["f32"])
        files["y"] = {"f64": _save(OUT, f"layer_{label}.y", out["f64"][0], ["f64"])["f64"],
                      "f32": _save(OUT, f"layer_{label}.y", out["f32"][0], ["f32"])["f32"]}
        for i in range(len(xs)):
            files[f"dx{i}"] = {"f64": _save(OUT, f"layer_{label}.dx{i}", out["f64"][1][i], ["f64"])["f64"],
                               "f32": _save(OUT, f"layer_{label}.dx{i}", out["f32"][1][i], ["f32"])["f32"]}
        files["dparams"] = {"f64": _save(OUT, f"layer_{label}.dparams", out["f64"][2], ["f64"])["f64"],
                            "f32": _save(OUT, f"layer_{label}.dparams", out["f32"][2], ["f32"])["f32"]}
        res[label] = {"kind": "layer", "loss": "sum(y * dy)", "input_shapes": [list(s) for s in shapes],
                      "output_shape": list(dy_shape), "numel": total, "tensors": entm, "files": files,
                      "dparams_rel_l2_f32_vs_f64": rel_l2(out["f32"][2], out["f64"][2]),
                      "dx_rel_l2_f32_vs_f64": [rel_l2(a, b) for a, b in zip(out["f32"][1], out["f64"][1])]}
    return res


def cmd_fixtures():
    OUT.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(4)
    meta = {"flat_layout": "conv: weight [Cin][K][K][Cout] then bias [Cout]; GroupNorm: gamma then beta; "
                           "layout() order, forward order inside a block (srres: n1,c1,n2,c2,skip; srout: n_out,conv_out)",
            "dtype_note": "inputs and params are f32 values (exact in f64); *.f64.bin / *.f32.bin hold outputs/grads",
            "adam": {"lr": LR, "betas": list(BETAS), "eps": EPS, "clip": CLIP},
            "layers": fixture_layers(), "networks": {}}
    for tag, lo, hi_, n, seed in (("net16to64", 16, 64, 2, 21), ("net64to256", 64, 256, 2, 22)):
        print("network fixture", tag, flush=True)
        meta["networks"][tag] = fixture_network(tag, lo, hi_, n, seed)
        print("  loss f64 %.9g  f32 %.9g" % (meta["networks"][tag]["loss_f64"], meta["networks"][tag]["loss_torch_f32"]))
    (OUT / "meta.json").write_text(json.dumps(meta, indent=1))
    print("wrote", OUT)


# ---------------------------------------------------------------- selftest
def cmd_selftest():
    torch.set_num_threads(4)
    model = Upsampler()
    randomize(model, 5)
    ent = entries_of(model)
    flat = to_flat(ent, torch.float64)
    entm, total = meta_entries(ent)
    assert total == flat.numel() == sum(p.numel() for p in model.parameters()), total
    ref = flat.clone()
    other = Upsampler()
    oe = entries_of(other)
    from_flat(oe, flat)
    assert torch.equal(to_flat(oe, torch.float64), ref)
    for (_, a, _, _), (_, b, _, _) in zip(ent, oe):
        assert torch.equal(a, b)
    print(f"round trip ok: {len(entm)} tensors, {total} params")

    x, tgt, src = holdout_images(2, 16, 64)
    m64, e64, _, l64, g64 = network_run(model, x.double(), tgt.double(), torch.float64)
    m32, e32, _, l32, g32 = network_run(model, x, tgt, torch.float32)
    print(f"image source: {src}\nloss f64 {l64:.9g}  f32 {l32:.9g}  rel {abs(l32 - l64) / abs(l64):.2e}")
    worst = 0.0
    for e in entm:
        s = slice(e["offset"], e["offset"] + e["size"])
        r = rel_l2(g32[s], g64[s])
        worst = max(worst, r)
        print(f"  {e['name']:12s} {e['kind']:7s} n={e['size']:6d} f32-vs-f64 rel L2 {r:.2e}")
    print(f"worst {worst:.2e}")
    assert worst < 1e-3 and all(torch.isfinite(g64))
    zero = [e["name"] for e in entm if torch.count_nonzero(g64[e["offset"]:e["offset"] + e["size"]]) == 0]
    assert not zero, f"structurally zero gradient: {zero}"

    # Adam reference vs torch.optim.Adam + clip_grad_norm_ (f64)
    mm = _clone(model, torch.float64)
    me = entries_of(mm)
    _, _, _, _, gg = network_run(model, x.double(), tgt.double(), torch.float64)
    for (_, t, k, _), (_, s, _, _) in zip(me, e64):
        t.grad = s.grad.clone()
    opt = torch.optim.Adam(mm.parameters(), lr=LR, betas=BETAS, eps=EPS)
    torch.nn.utils.clip_grad_norm_(mm.parameters(), CLIP)
    opt.step()
    z = torch.zeros_like(flat)
    p1, _, _, gn = adam_step(flat, g64, z, z.clone(), 1)
    d = rel_l2(to_flat(me, torch.float64) - flat, p1 - flat)
    print(f"adam+clip one step: grad norm {gn:.4g}, update rel L2 vs torch.optim {d:.2e}")
    assert d < 1e-6
    print("selftest ok")


# ---------------------------------------------------------------- batch plan, noise mirror, data
import time  # noqa: E402
import argparse  # noqa: E402

WID = Path("/tmp/claude-0/s/212859057441/scratchpad/wid")
SHARDS = WID / "shards"
RES = HERE / "results"
TRAJ = HERE / "fixtures" / "traj"
N_IMG, N_HOLD = 15803, 500


def split(n=N_IMG):
    perm = np.random.default_rng(0).permutation(n)
    return perm[:N_HOLD], perm[N_HOLD:]


def make_schedule(seed, steps, bs, n=N_IMG):
    """Numpy batch plan. Matches upsample.py batch()/degrade() in distribution (not its torch stream)."""
    _, train = split(n)
    r = np.random.default_rng(1000 + seed)
    idx = train[r.integers(0, len(train), size=(steps, bs))].astype(np.uint32)
    flip = (r.random((steps, bs)) < 0.5).astype(np.uint32)
    on = r.random((steps, bs)) < 0.5
    sigma = (on * r.random((steps, bs)) * 0.03).astype(np.float32)
    blur = (r.random((steps, bs)) < 0.25).astype(np.uint32)
    return idx, flip, sigma, blur


def cmd_schedule(a):
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    idx, flip, sigma, blur = make_schedule(a.seed, a.steps, a.bs)
    for nm, v in (("idx", idx), ("flip", flip), ("sigma", sigma), ("blur", blur)):
        v.tofile(out / f"{nm}.bin")
    (out / "schedule.json").write_text(json.dumps({
        "seed": a.seed, "steps": a.steps, "bs": a.bs, "n": N_IMG, "holdout": N_HOLD,
        "files": {"idx": "u32[T,B]", "flip": "u32[T,B]", "sigma": "f32[T,B]", "blur": "u32[T,B]"},
        "order": "img_load(flip) -> noise(sigma, seed, step, n=batch index) -> blur3(flag)"}, indent=1))
    print("wrote", out)


U32 = np.uint32
NOISE_XOR = 0x2545f491      # R1's e uses the WGSL noise kernel with seed (cfg.seed ^ NOISE_XOR); web/train_run.js R1_SEED_XOR


def pcg(v):
    v = np.asarray(v, dtype=U32)
    with np.errstate(over="ignore"):
        s = v * U32(747796405) + U32(2891336453)
        w = ((s >> ((s >> U32(28)) + U32(4))) ^ s) * U32(277803737)
        return (w >> U32(22)) ^ w


def noise_g(seed, step, n, chw):
    """g[chw] for image n (float64), the WGSL noise kernel's hash with e = c*H*W + y*W + x within the image."""
    k = pcg(U32(seed) ^ pcg(U32(step) ^ pcg(U32(n))))
    i = np.arange(chw, dtype=U32)
    h1 = pcg(k ^ (U32(2) * i))
    h2 = pcg(k ^ (U32(2) * i + U32(1)))
    u1 = ((h1 >> U32(8)).astype(np.float64) + 1) * 2.0 ** -24
    u2 = (h2 >> U32(8)).astype(np.float64) * 2.0 ** -24
    return np.sqrt(-2 * np.log(u1)) * np.cos(2 * np.pi * u2)


def add_noise(x, sigma, seed, step):
    """x f32 [B,C,H,W]; image n gets sigma[n] * g (n = batch index)."""
    B = x.shape[0]
    chw = int(np.prod(x.shape[1:]))
    g = np.stack([noise_g(seed, step, n, chw) for n in range(B)]).reshape(x.shape)
    return (x + np.asarray(sigma, np.float32)[:, None, None, None] * g.astype(np.float32)).astype(np.float32)


def blur3(x, flag):
    """Separable [.25,.5,.25], reflect padding, where flag[n] != 0 (f32 numpy [B,C,H,W])."""
    p = np.pad(x, ((0, 0), (0, 0), (1, 1), (1, 1)), mode="reflect")
    k = (0.25, 0.5, 0.25)
    v = sum(k[i] * p[:, :, i:i + x.shape[2], :] for i in range(3))
    v = sum(k[j] * v[:, :, :, j:j + x.shape[3]] for j in range(3))
    return np.where(np.asarray(flag)[:, None, None, None] != 0, v.astype(np.float32), x)


def img_load(u8, flip):
    """u8 NHWC [B,H,W,3] -> f32 NCHW in [-1,1], h-flip where flip[n] != 0."""
    x = np.ascontiguousarray(u8.transpose(0, 3, 1, 2)).astype(np.float32) / np.float32(127.5) - np.float32(1)
    return np.where(np.asarray(flip)[:, None, None, None] != 0, x[..., ::-1], x).astype(np.float32)


class Data:
    """s64/s256 u8 NHWC by global index: from the shards dir if complete, else the npz."""
    def __init__(self, wait=0):
        t0 = time.time()
        while True:
            man = SHARDS / "manifest.json"
            if man.exists():
                m = json.loads(man.read_text())
                files = [f["file"] if isinstance(f, dict) else f for f in m["shards"]] if "shards" in m else None
                if files and all((SHARDS / f).exists() for f in files):
                    self.kind, self.m, self.files = "shards", m, files
                    self.per = m["per_shard"]
                    return
            if NPZ.exists():
                try:
                    d = np.load(NPZ)
                    self.s64, self.s256 = d["s64"], d["s256"]
                    self.kind = "npz"
                    return
                except Exception as e:  # being written
                    print("npz not readable yet:", e, flush=True)
            if time.time() - t0 > wait:
                raise SystemExit("no data: neither shards nor afhq256.npz available")
            time.sleep(10)

    def get(self, ids):
        ids = np.asarray(ids)
        if self.kind == "npz":
            return self.s64[ids], self.s256[ids]
        lo, hi = [], []
        for i in ids:
            k, j = divmod(int(i), self.per)
            raw = np.memmap(SHARDS / self.files[k], dtype=np.uint8, mode="r")
            cnt = len(raw) // (64 * 64 * 3 + 256 * 256 * 3)
            lo.append(np.array(raw[j * 12288:(j + 1) * 12288]).reshape(64, 64, 3))
            o = cnt * 12288 + j * 196608
            hi.append(np.array(raw[o:o + 196608]).reshape(256, 256, 3))
        return np.stack(lo), np.stack(hi)


def plan_batch(data, sched, t, seed):
    idx, flip, sigma, blur = sched
    lo8, hi8 = data.get(idx[t])
    lo = img_load(lo8, flip[t])
    hi = img_load(hi8, flip[t])
    lo = add_noise(lo, sigma[t], seed, t)
    lo = blur3(lo, blur[t])
    return torch.from_numpy(lo), torch.from_numpy(hi)


# ---------------------------------------------------------------- traj
def load_lpips():
    """The `lpips` package's AlexNet LPIPS (version 0.1), frozen, as run/lpips_ref.py loads it: its linear-layer
    weights are in torch's legacy format, which torch >= 2.6 refuses under the default weights_only."""
    import lpips
    _load = torch.load
    torch.load = lambda *x, **k: _load(*x, **{**k, "weights_only": False})
    try:
        return lpips.LPIPS(net="alex", version="0.1", verbose=False).eval().requires_grad_(False)
    finally:
        torch.load = _load


def cmd_traj(a):
    """L1 (+ w * LPIPS) trajectory of the upsampler: bs images a step, Adam + clip + EMA as upsample.py. With --lpips W the
    loss is l1 + W * lpips(sr.clamp(-1, 1), hi).mean(). --lo 16 runs the 16 -> 64 net on the plan's batches box-averaged
    down by 4 (fast), and --dump saves those batches (fixtures/traj/<tag>/lo.f32.bin, hi.f32.bin, [steps, bs, 3, h, h])
    for the WGSL side (web/lpips_check.js traj16). --tag names the outputs (results/torch_traj_<tag>.json, params_<tag>...).

    --gan W adds upsample.py's GAN term (MPDisc on the output, --r1-mode fd, no ADA, all f32): once step >= --gan-start the
    generator's loss gains W * mean softplus(-D(sr)); from step >= gan_start - 500 D trains on mean softplus(-D(real)) +
    mean softplus(D(sr.detach())) (+ 0.5 * r1 * r1_every * mean(((D(real + s e) - D(real)) / s)^2) when step % r1_every == 0,
    e from the WGSL noise kernel's hash: seed ^ NOISE_XOR, step t, image index), Adam(lr_d, betas (0, 0.99)) with clip 1 and
    the MP renorm. D is built right after G and its initial weights are exported in the kit layout (the file named in
    files.d_params0 of results/torch_traj_<tag>.json). Logged per step: gan_g, gan_d, r1 (unweighted; 0 when not computed).
    --state-every K dumps the full training state (G and D params, Adam m, v; kit layout; 6 flat vectors) at every step
    that is a multiple of K to fixtures/traj/<tag>/state_<t>.f32.bin, so a WGSL run can restart from torch's exact state
    at those steps and be compared over K steps (a GAN trajectory amplifies f32 rounding: see web/mpdisc_check.js)."""
    steps = 3 if a.smoke else a.steps
    torch.set_num_threads(4)
    nth = torch.get_num_threads()
    RES.mkdir(exist_ok=True)
    TRAJ.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(0)
    G = Upsampler()
    ent = entries_of(G)
    to_flat(ent, torch.float32).numpy().tofile(TRAJ / "params0.f32.bin")
    Gema = Upsampler()
    Gema.load_state_dict(G.state_dict())
    Gema.requires_grad_(False)
    sched = make_schedule(a.seed, steps, a.bs)
    data = Data(wait=a.wait)
    print("data:", data.kind, flush=True)
    opt = torch.optim.Adam(G.parameters(), lr=LR, betas=BETAS, eps=EPS)
    lp = load_lpips() if a.lpips > 0 else None
    gan_on_any = a.gan > 0
    Dn = opt_d = None
    ggs, gds, r1s, dgn = [], [], [], []
    if gan_on_any:
        chans = disc_chans(4 * a.lo, [int(c) for c in a.d_chans.split(",")] if a.d_chans else None)
        Dn = MPDisc(chans)
        opt_d = torch.optim.Adam(Dn.parameters(), lr=a.lr_d, betas=(0.0, 0.99), eps=EPS)
        d0 = TRAJ / f"d_params0_{a.tag or 'final'}.f32.bin"
        disc_flat(Dn).numpy().tofile(d0)
    def adam_flat(opt, tensors):
        out = []
        for key in ("exp_avg", "exp_avg_sq"):
            parts = []
            for p_ in tensors:
                v = opt.state[p_][key] if p_ in opt.state else torch.zeros_like(p_)
                parts.append((v.permute(1, 2, 3, 0) if v.ndim == 4 else v).reshape(-1))
            out.append(torch.cat(parts))
        return out

    def dump_state(t):
        d = TRAJ / name_
        d.mkdir(parents=True, exist_ok=True)
        gm, gv = adam_flat(opt, [e[1] for e in ent])
        parts = [to_flat(ent, torch.float32), gm, gv]
        if gan_on_any:
            dm, dv = adam_flat(opt_d, [m.weight for _, m in disc_modules(Dn)] + [Dn.gain])
            parts += [disc_flat(Dn), dm, dv]
        torch.cat(parts).float().contiguous().numpy().tofile(d / f"state_{t}.f32.bin")
    name_ = a.tag or ("smoke" if a.smoke else "final")
    losses, l1s, lps, ms, gn, dump = [], [], [], [], [], ([], [])
    for t in range(steps):
        lo, hi = plan_batch(data, sched, t, a.seed)
        if a.state_every and t % a.state_every == 0:
            dump_state(t)
        if a.lo != 64:
            f = 64 // a.lo
            lo, hi = F.avg_pool2d(lo, f), F.avg_pool2d(hi, f)
        if a.dump:
            dump[0].append(lo.numpy()); dump[1].append(hi.numpy())
        t0 = time.time()
        sr = G(lo)
        l1 = (sr - hi).abs().mean()
        lpv = lp(sr.clamp(-1, 1), hi).mean() if lp is not None else None
        loss = l1 if lp is None else l1 + a.lpips * lpv
        gan_on = gan_on_any and t >= a.gan_start
        lg = torch.zeros(())
        if gan_on:
            Dn.requires_grad_(False)
            lg = F.softplus(-Dn(sr)).mean()
            loss = loss + a.gan * lg
        opt.zero_grad(set_to_none=True)
        loss.backward()
        gn.append(float(torch.nn.utils.clip_grad_norm_(G.parameters(), CLIP)))
        opt.step()
        d = min(0.999, (1 + t) / (10 + t))
        with torch.no_grad():
            torch._foreach_lerp_(list(Gema.parameters()), list(G.parameters()), 1 - d)
        ld, r1 = torch.zeros(()), torch.zeros(())
        if gan_on_any:
            Dn.requires_grad_(True)
        if gan_on_any and t >= a.gan_start - 500:
            real, fake = hi, sr.detach()
            do_r1 = a.r1 > 0 and t % a.r1_every == 0
            dr, df = Dn(real), Dn(fake)
            ld = F.softplus(-dr).mean() + F.softplus(df).mean()
            lossd = ld
            if do_r1:
                e = torch.from_numpy(add_noise(np.zeros(tuple(real.shape), np.float32), np.ones(real.shape[0], np.float32), (a.seed ^ NOISE_XOR), t))
                d1 = Dn(real + a.r1_sigma * e)
                r1 = ((d1 - dr) / a.r1_sigma).square().mean()
                lossd = ld + 0.5 * a.r1 * a.r1_every * r1
            opt_d.zero_grad(set_to_none=True)
            lossd.backward()
            dgn.append(float(torch.nn.utils.clip_grad_norm_(Dn.parameters(), CLIP)))
            opt_d.step()
            Dn.renorm()
        if gan_on_any:
            ggs.append(float(lg)); gds.append(float(ld)); r1s.append(float(r1))
        ms.append((time.time() - t0) * 1000)
        losses.append(float(loss))
        l1s.append(float(l1))
        lps.append(float(lpv) if lp is not None else 0.0)
        if t % 20 == 0 or a.smoke or (gan_on_any and t % 4 == 0):
            print(f"step {t + 1} loss {losses[-1]:.6f} (l1 {l1s[-1]:.6f} lpips {lps[-1]:.6f}" + (
                f" gan_g {ggs[-1]:.5f} gan_d {gds[-1]:.5f} r1 {r1s[-1]:.4f}" if gan_on_any else "") + f") {ms[-1]:.0f} ms", flush=True)
    name = a.tag or ("smoke" if a.smoke else "final")
    if a.dump:
        d = TRAJ / name
        d.mkdir(parents=True, exist_ok=True)
        np.stack(dump[0]).astype("<f4").tofile(d / "lo.f32.bin")
        np.stack(dump[1]).astype("<f4").tofile(d / "hi.f32.bin")
    to_flat(ent, torch.float32).numpy().tofile(TRAJ / f"params_{name}.f32.bin")
    to_flat(entries_of(Gema), torch.float32).numpy().tofile(TRAJ / f"ema_{name}.f32.bin")
    res = {"loss": losses, "l1": l1s, "lpips": lps, "lpips_w": a.lpips, "lo": a.lo, "hi": 4 * a.lo,
           "grad_norm": gn, "steps": steps, "bs": a.bs, "seed": a.seed, "dtype": "f32",
           "ms_per_step_mean": float(np.mean(ms)), "ms_per_step": ms, "torch_threads": nth,
           "torch": torch.__version__, "data": data.kind,
           **({"gan_g": ggs, "gan_d": gds, "r1": r1s, "d_grad_norm": dgn,
               "gan": {"w": a.gan, "start": a.gan_start, "r1": a.r1, "r1_every": a.r1_every, "r1_sigma": a.r1_sigma,
                       "lr_d": a.lr_d, "chans": list(chans), "state_every": a.state_every, "noise_seed": (a.seed ^ NOISE_XOR),
                       "mode": "fd, ada off, f32; D from step gan_start - 500, Adam(0, 0.99) clip 1 + MP renorm"}} if gan_on_any else {}),
           "optim": {"lr": LR, "betas": list(BETAS), "eps": EPS, "clip": CLIP, "ema": "min(0.999,(1+t)/(10+t)), t from 0"},
           "files": {"params0": "fixtures/traj/params0.f32.bin", "params": f"fixtures/traj/params_{name}.f32.bin",
                     "ema": f"fixtures/traj/ema_{name}.f32.bin",
                     **({"d_params0": f"fixtures/traj/{d0.name}"} if gan_on_any else {})}}
    out = RES / (f"torch_traj_{a.tag}.json" if a.tag else "torch_traj_smoke.json" if a.smoke else "torch_traj.json")
    out.write_text(json.dumps(res))
    print("wrote", out, "mean ms", res["ms_per_step_mean"])


# ---------------------------------------------------------------- eval
def cmd_eval(a):
    import upsample as U
    from distill import grid_png
    torch.set_num_threads(4)
    pf = Path(a.params)
    flat = torch.from_numpy(np.fromfile(pf, dtype=np.float32))
    G = Upsampler().eval().requires_grad_(False)
    from_flat(entries_of(G), flat)
    import lpips
    _load = torch.load
    torch.load = lambda *x, **k: _load(*x, **{**k, "weights_only": False})
    try:
        lp = lpips.LPIPS(net="alex", verbose=False).eval().requires_grad_(False)
    finally:
        torch.load = _load
    data = Data(wait=a.wait)
    hold, _ = split()
    Lh, Hh = data.get(np.sort(hold) if False else hold)
    name = a.name or pf.name.split(".")[0]
    RES.mkdir(exist_ok=True)
    out = RES / f"_eval_tmp_{name}"
    out.mkdir(exist_ok=True)
    U.evaluate(G, lp, torch.from_numpy(Lh), torch.from_numpy(Hh), out, "cpu", 0)
    res = json.loads((out / "eval.json").read_text())
    res["params"] = str(pf)
    (RES / f"eval_{name}.json").write_text(json.dumps(res, indent=1))
    (out / "holdout_000000.png").replace(RES / f"eval_{name}_grid.png")
    (out / "eval.json").unlink()
    out.rmdir()
    print(json.dumps(res))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd")
    sp.add_parser("fixtures"); sp.add_parser("selftest")
    s = sp.add_parser("schedule")
    s.add_argument("--seed", type=int, default=0); s.add_argument("--steps", type=int, default=400)
    s.add_argument("--bs", type=int, default=8); s.add_argument("--out", required=True)
    t = sp.add_parser("traj")
    t.add_argument("--steps", type=int, default=400); t.add_argument("--bs", type=int, default=8)
    t.add_argument("--seed", type=int, default=0); t.add_argument("--smoke", action="store_true")
    t.add_argument("--wait", type=int, default=3600)
    t.add_argument("--lpips", type=float, default=0.0, help="weight of the LPIPS(alex) term; 0 = L1 only")
    t.add_argument("--lo", type=int, default=64, choices=(16, 32, 64), help="input size; 16 and 32 run the net on box-averaged batches")
    t.add_argument("--gan", type=float, default=0.0, help="weight of the GAN term (MPDisc, fd R1, no ADA, f32); 0 = none")
    t.add_argument("--gan-start", type=int, default=2000); t.add_argument("--r1", type=float, default=1.0)
    t.add_argument("--r1-every", type=int, default=4); t.add_argument("--r1-sigma", type=float, default=0.02)
    t.add_argument("--lr-d", type=float, default=1e-3)
    t.add_argument("--state-every", type=int, default=0, help="dump the full training state every K steps (needs --tag)")
    t.add_argument("--d-chans", default=None, help="D channels, comma separated (levels + 1 of them); default upsample.py's cut to the size")
    t.add_argument("--tag", default=None, help="name for the outputs instead of final/smoke")
    t.add_argument("--dump", action="store_true", help="write the (lo, hi) batches to fixtures/traj/<tag>/")
    e = sp.add_parser("eval")
    e.add_argument("--params", required=True); e.add_argument("--name", default=None)
    e.add_argument("--wait", type=int, default=3600)
    a = ap.parse_args()
    if a.cmd == "fixtures":
        cmd_fixtures()
    elif a.cmd == "selftest":
        cmd_selftest()
    elif a.cmd == "schedule":
        cmd_schedule(a)
    elif a.cmd == "traj":
        cmd_traj(a)
    elif a.cmd == "eval":
        cmd_eval(a)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
