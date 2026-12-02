"""Run Unlimited-SVG on test images; log timing and token counts per image."""
import json, re, sys, time
from pathlib import Path
from tempfile import TemporaryDirectory

import torch
from PIL import Image, ImageOps
from huggingface_hub import snapshot_download
from transformers import AutoModel, AutoTokenizer

DTYPE = {"bf16": torch.bfloat16, "fp16": torch.float16}[sys.argv[1] if len(sys.argv) > 1 else "bf16"]
JOBS = json.loads(sys.argv[2]) if len(sys.argv) > 2 else [
    ["chart.png", 0.0], ["starry_night.jpg", 0.6]]
MAX_NEW = int(sys.argv[3]) if len(sys.argv) > 3 else 20000
OUT = Path("/content/out"); OUT.mkdir(exist_ok=True)

def log(*a):
    print(*a, flush=True)
    with open(OUT / "run.log", "a") as f:
        print(*a, file=f)

def flatten_alpha(image):
    if image.mode not in ("RGBA", "LA", "PA") and "transparency" not in image.info:
        return image.convert("RGB")
    rgba = image.convert("RGBA")
    white = Image.new("RGB", rgba.size, (255, 255, 255))
    white.paste(rgba, mask=rgba.getchannel("A"))
    return white

import safetensors, transformers.modeling_utils as mu

class _SafeOpen:
    """The published shard has no header metadata; transformers 4.46 requires format=pt."""
    def __init__(self, *a, **k): self._f = safetensors.safe_open(*a, **k)
    def __enter__(self): self._h = self._f.__enter__(); return self
    def __exit__(self, *a): return self._f.__exit__(*a)
    def metadata(self): return self._h.metadata() or {"format": "pt"}
    def __getattr__(self, n): return getattr(self._h, n)

mu.safe_open = _SafeOpen

t0 = time.time()
path = snapshot_download("baidu/Unlimited-SVG")
tok = AutoTokenizer.from_pretrained(path, trust_remote_code=True)
model = AutoModel.from_pretrained(path, trust_remote_code=True, use_safetensors=True,
                                  torch_dtype=DTYPE, attn_implementation="eager").eval().cuda()
log(f"loaded {DTYPE} in {time.time()-t0:.0f}s, vram {torch.cuda.memory_allocated()/1e9:.1f} GB")
import torch.nn.functional as F

def chunked_forward(self, x, chunk=2048):
    """SAM attention with the rel-pos bias built per query chunk (dense bias is 12 GiB at 2048px)."""
    B, H, W, _ = x.shape
    N = H * W
    qkv = self.qkv(x).reshape(B, N, 3, self.num_heads, -1).permute(2, 0, 3, 1, 4)
    q, k, v = qkv.reshape(3, B * self.num_heads, N, -1).unbind(0)
    if not self.use_rel_pos:
        out = F.scaled_dot_product_attention(q.view(B, self.num_heads, N, -1), k.view(B, self.num_heads, N, -1),
                                             v.view(B, self.num_heads, N, -1))
    else:
        rel_h, rel_w = ATTN_MOD.add_decomposed_rel_pos(q, self.rel_pos_h, self.rel_pos_w, (H, W), (H, W))
        qh, kh, vh = (t.view(B, self.num_heads, N, -1) for t in (q, k, v))
        rel_h = rel_h.view(B, self.num_heads, N, H, 1)
        rel_w = rel_w.view(B, self.num_heads, N, 1, W)
        outs = []
        for i in range(0, N, chunk):
            bias = (rel_h[:, :, i:i + chunk] + rel_w[:, :, i:i + chunk]).reshape(B, self.num_heads, -1, H * W)
            outs.append(F.scaled_dot_product_attention(qh[:, :, i:i + chunk], kh, vh, attn_mask=bias))
        out = torch.cat(outs, dim=2)
    out = out.view(B, self.num_heads, H, W, -1).permute(0, 2, 3, 1, 4).reshape(B, H, W, -1)
    return self.proj(out)

ATTN_MOD = None
for m in model.modules():
    if type(m).__name__ == "Attention" and hasattr(m, "rel_pos_h") is not None and hasattr(m, "use_rel_pos"):
        ATTN_MOD = sys.modules[type(m).__module__]
        type(m).forward = chunked_forward
        break
log(f"patched SAM attention: {ATTN_MOD is not None}")
orig = model.generate
STATE = {}

def generate(*args, **kw):
    kw.pop("temperature", None)
    t = STATE["temp"]
    kw.update(max_new_tokens=MAX_NEW, no_repeat_ngram_size=0, repetition_penalty=1)
    kw.update(dict(do_sample=True, temperature=t, top_p=1.0) if t > 0 else dict(do_sample=False))
    torch.cuda.synchronize(); s = time.time()
    out = orig(*args, **kw)
    torch.cuda.synchronize(); STATE["gen_s"] = time.time() - s
    return out

model.generate = generate

for name, temp in JOBS:
    STATE["temp"] = temp
    stem = f"{Path(name).stem}_t{temp}"
    with TemporaryDirectory() as d:
        prep = Path(d) / "input.png"
        with Image.open(f"/content/{name}") as im:
            ImageOps.pad(flatten_alpha(ImageOps.exif_transpose(im)), (2048, 2048),
                         method=Image.Resampling.BICUBIC, color=(127, 127, 127)).save(prep)
        s = time.time()
        with torch.inference_mode():
            raw = model.infer(tok, prompt="<image> SVG:", image_file=str(prep), output_path=d,
                              base_size=2048, image_size=2048, crop_mode=False, eval_mode=True)
        wall = time.time() - s
    (OUT / f"{stem}.txt").write_text(raw)
    n = len(tok.encode(raw, add_special_tokens=False))
    m = re.search(r"<svg\b.*?</svg>", raw, re.DOTALL)
    if m:
        (OUT / f"{stem}.svg").write_text(m.group())
    log(json.dumps(dict(image=name, temp=temp, tokens=n, chars=len(raw), wall_s=round(wall, 1),
                        gen_s=round(STATE.get("gen_s", 0), 1), tok_per_s=round(n / max(STATE.get("gen_s", 1), 1e-6), 1),
                        complete=bool(m))))
log("ALL_DONE")
