"""Torch side of `train_run:smoke`: a 3-step schedule restricted to shards 0-1 (images < 800), torch's losses for it
from params0 (fixtures/traj/params0.f32.bin), and the holdout PSNR of params0 on a few holdout images in shards 0-1.
Writes fixtures/smoke/{idx,flip,sigma,blur}.bin, schedule.json and expected.json.
    python3 -I run/smoke_ref.py
With --lpips W it only recomputes the same three steps with the loss L1 + W * LPIPS(clamp(sr), hi) (the schedule is the
same, deterministic from the seed) and writes fixtures/smoke/expected_lpips.json for `train_run:smokeLpips`; the
other fixtures are left as they are.
    python3 -I run/smoke_ref.py --lpips 1.0
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import torch  # noqa: E402
import reference as R  # noqa: E402

OUT = R.HERE / "fixtures" / "smoke"
STEPS, BS, SEED, LIM, NHOLD = 3, 2, 0, 800, 3


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lpips", type=float, default=0.0)
    LW = ap.parse_args().lpips
    torch.set_num_threads(4)
    OUT.mkdir(parents=True, exist_ok=True)
    hold, train = R.split()
    small = train[train < LIM]
    idx, flip, sigma, blur = R.make_schedule(SEED, STEPS, BS)
    idx = small[idx.astype(np.int64) % len(small)].astype(np.uint32)
    # Step 1 is clean (no noise, no blur): its Adam step is sign-like on zero-initialized layers, and L1's sign(Y - T)
    # flips on pixels where the 1-ulp-different blur/noise (GPU vs numpy) lands |Y - T| ~ 0, which then flips a weight by
    # 2 lr and moves later losses by 1e-4. The degradation itself is checked on the batch below instead.
    sigma[0] = 0
    blur[0] = 0
    if not LW:
        for nm, v in (("idx", idx), ("flip", flip), ("sigma", sigma), ("blur", blur)):
            v.tofile(OUT / f"{nm}.bin")
    print("flip", flip.tolist(), "\nsigma", np.round(sigma, 4).tolist(), "\nblur", blur.tolist())
    data = object.__new__(R.Data)   # reference.Data looks for shard names under "name"; the manifest says "file"
    m = json.loads((R.SHARDS / "manifest.json").read_text())
    data.kind, data.m, data.per = "shards", m, m["per_shard"]
    data.files = [f["file"] for f in m["shards"]]
    torch.manual_seed(0)
    G = R.Upsampler()
    ent = R.entries_of(G)
    p0 = np.fromfile(R.TRAJ / "params0.f32.bin", dtype=np.float32)
    assert np.array_equal(R.to_flat(ent, torch.float32).numpy(), p0), "params0 differs from torch init"
    opt = torch.optim.Adam(G.parameters(), lr=R.LR, betas=R.BETAS, eps=R.EPS)
    lp = R.load_lpips() if LW else None
    losses, l1s, lps = [], [], []
    for t in range(STEPS):
        lo, hi = R.plan_batch(data, (idx, flip, sigma, blur), t, SEED)
        sr = G(lo)
        l1 = (sr - hi).abs().mean()
        lpv = lp(sr.clamp(-1, 1), hi).mean() if lp is not None else None
        loss = l1 if lp is None else l1 + LW * lpv
        opt.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(G.parameters(), R.CLIP)
        opt.step()
        losses.append(float(loss))
        l1s.append(float(l1))
        lps.append(float(lpv) if lp is not None else 0.0)
        if t == 0 and not LW:
            R.to_flat(ent, torch.float32).numpy().tofile(OUT / "params_step1.f32.bin")
        print("step", t + 1, losses[-1], "l1", l1s[-1], "lpips", lps[-1])
    if LW:
        (OUT / "expected_lpips.json").write_text(json.dumps({"lpips_w": LW, "loss": losses, "l1": l1s, "lpips": lps}, indent=1))
        return
    # the degraded step-2 batch (noise + blur) as numpy builds it, to check the GPU data path elementwise
    lo1, hi1 = R.plan_batch(data, (idx, flip, sigma, blur), 1, SEED)
    lo1.numpy().tofile(OUT / "batch1_lo.f32.bin")
    hi1.numpy().tofile(OUT / "batch1_hi.f32.bin")
    # holdout PSNR of params0 (upsample.py's psnr: clamp, mse over CHW, 10 log10(4 / mse), mean over images)
    hids = hold[hold < LIM][:NHOLD]
    G0 = R.Upsampler().eval().requires_grad_(False)
    R.from_flat(R.entries_of(G0), torch.from_numpy(p0))
    lo8, hi8 = data.get(hids)
    lo = torch.from_numpy(R.img_load(lo8, np.zeros(len(hids))))
    hi = torch.from_numpy(R.img_load(hi8, np.zeros(len(hids))))
    with torch.no_grad():
        sr = G0(lo).clamp(-1, 1)
    mse = ((sr - hi) ** 2).mean(dim=(1, 2, 3)).double()
    ps = (10 * torch.log10(4 / mse)).tolist()
    (OUT / "schedule.json").write_text(json.dumps({"seed": SEED, "steps": STEPS, "bs": BS}))
    (OUT / "expected.json").write_text(json.dumps({"loss": losses, "holdout": [int(i) for i in hids], "psnr_each": ps,
                                                   "psnr": float(np.mean(ps))}, indent=1))
    print("psnr", np.mean(ps), "holdout", hids.tolist())


if __name__ == "__main__":
    main()
