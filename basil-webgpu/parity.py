"""Parity of basil_ref.py against the jailed reference (Rhine-AI-Lab/basil).

    python3 parity.py --ckpt /home/user/basil-artifacts/hf

Stages fixed inputs, runs jail_ref_driver.py inside scripts/jail.sh on a copy of
the reference repo, then compares: 29x2 KV tensors after two clean-cache extend
passes, and logits + latent for a noisy-block pass without and with a latent.
Also checks our prompt builder against their build_prompt.
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from basil_ref import BasilRef, N_STEPS  # noqa: E402
from prompt import PromptBuilder  # noqa: E402

# fp32 vs fp32 with a different op order (SDPA vs explicit matmul). Stated as a
# relative tolerance on each tensor's own scale: logits are O(10), the latent
# (pre-norm residual stream) is O(700), so one absolute number cannot serve both.
RTOL = 1e-4
PROMPTS = ["What is 2+2?", "Tom has 3 boxes with 12 apples each. He eats 5. How many are left?",
           "Write a Python function that reverses a string."]

ap = argparse.ArgumentParser()
ap.add_argument("--ckpt", default="/home/user/basil-artifacts/hf")
ap.add_argument("--ref-repo", default="/home/user/rhine-ai-lab/basil")
ap.add_argument("--jail", default="/home/user/claude-workspace/scripts/jail.sh")
ap.add_argument("--jail-dir", default="/tmp/jail/basil")
ap.add_argument("--reuse", action="store_true", help="reuse an existing jailed output")
a = ap.parse_args()

g = torch.Generator().manual_seed(0)
x0 = torch.randint(0, 65536, (1, 64), generator=g)
xt = torch.randint(0, 65536, (1, 32), generator=g)
xt2 = xt.clone()
noise = {k: torch.randn(1, 32, 2048, generator=g) for k in ("noise_e0", "noise_e1", "noise_d0", "noise_d1")}
alpha, alpha2 = 0.001, 0.001 + 0.999 * (1 - 31 / 32)

jd = Path(a.jail_dir)
out_path = jd / "parity" / "out.npz"
if not (a.reuse and out_path.exists()):
    if not jd.exists():
        jd.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(a.ref_repo, jd, ignore=shutil.ignore_patterns(".git"))
    (jd / "parity").mkdir(exist_ok=True)
    shutil.copy(HERE / "jail_ref_driver.py", jd / "parity" / "jail_ref_driver.py")
    np.savez(jd / "parity" / "in.npz", x0=x0.numpy(), xt=xt.numpy(), xt2=xt2.numpy(), alpha=alpha, alpha2=alpha2,
             prompts=np.array(json.dumps(PROMPTS)), **{k: v.numpy() for k, v in noise.items()})
    subprocess.run(["chown", "-R", "nobody:nogroup", str(jd)], check=True)
    subprocess.run(["sh", a.jail, "-C", str(jd), "--", "python3", "-I", "parity/jail_ref_driver.py",
                    a.ckpt, "parity/in.npz", "parity/out.npz"], check=True)
ref = np.load(out_path, allow_pickle=False)

model = BasilRef.load(a.ckpt)
bb = model.backbone
diffs = {}
scale = {}
with torch.no_grad():
    z = torch.zeros(1)
    _, _, kv0 = bb.logits(x0[:, :32], torch.arange(32)[None], z, None, noise["noise_e0"], None)
    _, _, kv1 = bb.logits(x0[:, 32:], torch.arange(32, 64)[None], z, None, noise["noise_e1"], kv0)
    diffs["extend KV (29 keys)"] = max(float(np.abs(kv1[i][0].numpy() - ref[f"k{i}"]).max()) for i in range(N_STEPS))
    scale["extend KV (29 keys)"] = max(float(np.abs(ref[f"k{i}"]).max()) for i in range(N_STEPS))
    scale["extend KV (29 values)"] = max(float(np.abs(ref[f"v{i}"]).max()) for i in range(N_STEPS))
    diffs["extend KV (29 values)"] = max(float(np.abs(kv1[i][1].numpy() - ref[f"v{i}"]).max()) for i in range(N_STEPS))
    pos = torch.arange(64, 96)[None]
    sig = -torch.log(torch.tensor([alpha]))
    lg0, lat0, _ = bb.logits(xt, pos, sig, None, noise["noise_d0"], kv1)
    lgz, latz, _ = bb.logits(xt, pos, sig, torch.zeros(1, 32, 2048), noise["noise_d0"], kv1)
    sig2 = -torch.log(torch.tensor([alpha2]))
    lg1, lat1, _ = bb.logits(xt2, pos, sig2, lat0, noise["noise_d1"], kv1)
for name, ours, key in (("noisy pass, no latent: logits", lg0, "logits_d0"), ("noisy pass, no latent: latent", lat0, "latent_d0"),
                        ("noisy pass, zero latent input: logits", lgz, "logits_d0"),
                        ("noisy pass, past KV + latent: logits", lg1, "logits_d1"), ("noisy pass, past KV + latent: latent", lat1, "latent_d1")):
    diffs[name] = float(np.abs(ours.numpy() - ref[key]).max())
    scale[name] = float(np.abs(ref[key]).max())
agree = float((lg1.argmax(-1).numpy() == ref["logits_d1"].argmax(-1)).mean())
print(f"reference magnitudes: max|logits|={np.abs(ref['logits_d1']).max():.2f} max|latent|={np.abs(ref['latent_d1']).max():.2f}")
ok = True
for k, v in diffs.items():
    good = v < RTOL * scale[k]
    print(f"max abs diff  {k:40s} {v:.3e}  (max|ref| {scale[k]:8.2f}, rel {v / scale[k]:.1e})  {'ok' if good else 'FAIL'}")
    ok &= good
print(f"top-1 agreement on the latent pass: {agree:.3f}")
pb = PromptBuilder(Path(a.ckpt) / "tokenizer" / "tokenizer.json")
theirs = json.loads(str(ref["prompt_ids"]))
p_ok = all(pb.build(p, think=False) == t[0] and pb.build(p, think=True) == t[1] for p, t in zip(PROMPTS, theirs))
print(f"prompt builder matches reference build_prompt on {len(PROMPTS)} prompts x think/no-think: {p_ok}")
print("special ids:", str(ref["special_ids"]))
print(f"tolerance: max abs diff < {RTOL} * max|ref| per tensor")
print("PARITY", "PASS" if ok and p_ok else "FAIL")
sys.exit(0 if ok and p_ok else 1)
