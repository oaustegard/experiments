"""Export an upsample.py checkpoint to the flat f32 layout the page's web/sr/ upsampler reads.

    python3 -I run/export_upsampler.py CKPT OUTDIR [--upload]

CKPT: a state_dict file (up_ema.pt) or a flat f32 file (*.bin / *.f32). Writes OUTDIR/weights.bin and
OUTDIR/upsampler.json {n_params, layout_sha256, source}; --upload puts both on R2 under
models/wgsl-image-diffusion/upsampler/.
"""
import argparse, hashlib, json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "wgsl-conv-train" / "run"))
import numpy as np  # noqa: E402
import torch  # noqa: E402
import reference as ref  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("ckpt"); p.add_argument("out"); p.add_argument("--upload", action="store_true")
a = p.parse_args()

model = ref.Upsampler()
entries = ref.entries_of(model)
meta, n = ref.meta_entries(entries)
if Path(a.ckpt).suffix in (".bin", ".f32"):
    flat = torch.from_numpy(np.fromfile(a.ckpt, dtype="<f4").copy())
else:
    sd = torch.load(a.ckpt, map_location="cpu", weights_only=False)
    if "Gema" in sd: sd = sd["Gema"]
    model.load_state_dict(sd)
    flat = ref.to_flat(entries, torch.float32)
if flat.numel() != n: sys.exit(f"{flat.numel()} values, layout has {n}")
sha = hashlib.sha256(json.dumps([[m["name"], m["offset"], m["size"], m["kind"]] for m in meta]).encode()).hexdigest()
out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
flat.numpy().astype("<f4").tofile(out / "weights.bin")
(out / "upsampler.json").write_text(json.dumps({"n_params": n, "layout_sha256": sha, "source": Path(a.ckpt).name}, indent=1))
print(f"n_params {n}  bytes {n * 4}  sha256 {sha[:12]}")
if a.upload:
    sys.path.insert(0, "/home/user/claude-workspace/scripts")
    import embstore
    for f, ct in (("weights.bin", "application/octet-stream"), ("upsampler.json", "application/json")):
        embstore._put(f"models/wgsl-image-diffusion/upsampler/{f}", out / f, ct)
        print("uploaded", f)
