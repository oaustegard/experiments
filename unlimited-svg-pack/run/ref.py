"""fp32 CPU reference for baidu/Unlimited-SVG, and the dumps the WGSL engines are checked against.

    run/ref.py run icon512-q4              # S=512, weights fake-quantized with quant.py scheme all=g32r7
    run/ref.py run icon512 icon2048        # exact bf16 checkpoint values, upcast to fp32 (S=512 and S=2048)
    run/ref.py show [out/ref]              # print every finished case: arrays, shapes, dtypes, decoded greedy text
    run/ref.py verify-unpatched            # icon512: greedy ids of the memory-patched reference == the model's own
                                           # unpatched generate path on CPU fp32 (max_new_tokens 32)

Run it with the venv that has the pinned stack (torch 2.6 CPU, transformers 4.46.3):
/home/user/venvs/usvg/bin/python run/ref.py ...

What a case directory out/ref/<case>/ holds (meta.json is written LAST, so its presence means the case is complete):
every array listed in PLAN.md as float32 .npy (greedy_ids int32, greedy_logits float16) plus a few extras
(dec_final, router1_topk_idx, router1_topk_w, greedy_margin). meta.json says, per array, which module it came from.

The model's own code runs unchanged except for these patches, none of which changes a value:
  * `.cuda()` is the identity and the "cuda" autocast is a no-op (CPU only).
  * Every SAM attention call is chunked over query rows (`chunked_sam_attention`): the 2048 case would otherwise build a
    16,384 x 16,384 x 12 head float32 bias (12.9 GB). Rows of a softmax attention are independent.
  * Routed experts are `LazyExpert`s: bf16 weights (or int8 codes + fp16 scales for a quant scheme) stay in RAM and are
    upcast per call (bf16 -> fp32 is exact; codes go through quant.dequant, exactly what the engine computes).
    All 3.3 B parameters in fp32 would be 13.3 GB.
`verify-unpatched` runs the model with none of the memory patches (fp32 nn.Linear experts, memory-mapped from a 9.7 GB
file, original SAM attention) and compares greedy ids.
"""
from __future__ import annotations

import os
import sys

if __name__ == "__main__" and "MALLOC_MMAP_THRESHOLD_" not in os.environ:
    # glibc's default malloc raises its mmap threshold as blocks are freed, so the thousands of 1-5 MB temporaries made while
    # quantizing 2,112 expert matrices fragment the heap: 3.5 GB of codes showed up as 9.5 GB of RSS and the kernel killed the
    # run on this shared 16 GB machine. A fixed 1 MB threshold gives every large block its own mmap, returned on free.
    os.environ["MALLOC_MMAP_THRESHOLD_"] = "1048576"
    os.environ["MALLOC_TRIM_THRESHOLD_"] = "1048576"
    os.execv(sys.executable, [sys.executable, os.path.abspath(__file__), *sys.argv[1:]])

import argparse
import contextlib
import hashlib
import json
import math
import os
import re
import resource
import struct
import threading
import time
import warnings
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import quant  # noqa: E402

MODEL_DIR = Path(os.environ.get("USVG_MODEL", "/home/user/models/usvg"))
IMAGE = ROOT / "test" / "fixtures" / "icon.png"
OUT = ROOT / "out" / "ref"
PROMPT = "<image> SVG:"
GRAY = (127, 127, 127)  # int(0.5 * 255), the model's pad colour
CASES = {
    "icon512-q4": dict(S=512, scheme="all=g32r7", max_new=256),
    "icon512": dict(S=512, scheme="bf16", max_new=256),
    "icon2048": dict(S=2048, scheme="bf16", max_new=16),
    # quality cases: the model card's native S=2048, full greedy generation, bf16 against the q4 pack's arithmetic
    "fix2048-bf16": dict(S=2048, scheme="bf16", max_new=2048),
    "fix2048-q4": dict(S=2048, scheme="all=g32r7", max_new=2048),
    "pin2048-bf16": dict(S=2048, scheme="bf16", max_new=2048, image="web/samples/icon.png"),
    "pin2048-q4": dict(S=2048, scheme="all=g32r7", max_new=2048, image="web/samples/icon.png"),
    "fix2048-int8": dict(S=2048, scheme="all=r127", max_new=2048),
    "pin2048-int8": dict(S=2048, scheme="all=r127", max_new=2048, image="web/samples/icon.png"),
    **{f"{n}2048-{k}": dict(S=2048, scheme=sch, max_new=4096, image=f"web/samples/{n}.png")
       for n in ("chart", "diagram", "drawing") for k, sch in (("bf16", "bf16"), ("q4", "all=g32r7"))},
    # int8 everywhere, and a mix: routed experts at the q4 pack's 4-bit, everything else at int8 per row
    **{f"{n}2048-{k}": dict(S=2048, scheme=sch, max_new=4096, image=f"web/samples/{n}.png")
       for n in ("chart", "diagram", "drawing") for k, sch in (("int8", "all=r127"), ("mix", "all=r127,exp=g32r7"))},
    # the page's smaller input sizes (S=512 is icon512 / icon512-q4 above)
    "fix1024-q4": dict(S=1024, scheme="all=g32r7", max_new=2048),
    "pin1024-q4": dict(S=1024, scheme="all=g32r7", max_new=2048, image="web/samples/icon.png"),
    "pin512-q4": dict(S=512, scheme="all=g32r7", max_new=2048, image="web/samples/icon.png"),
    # routed experts at 3-bit storage (codes -3..3, fp16 scale per 32), everything else as the q4 pack
    "fix2048-e3": dict(S=2048, scheme="all=g32r7,exp=g32r3", max_new=2048),
    "pin2048-e3": dict(S=2048, scheme="all=g32r7,exp=g32r3", max_new=2048, image="web/samples/icon.png"),
}
EXPERT_RE = re.compile(r"model\.layers\.(\d+)\.mlp\.experts\.(\d+)\.(gate|up|down)_proj\.weight")


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def rss_mb():
    d = {}
    with open("/proc/self/status") as f:
        for line in f:
            k, _, v = line.partition(":")
            if k in ("VmHWM", "VmRSS", "RssAnon", "RssFile", "RssShmem"):
                d[k] = int(v.split()[0]) // 1024
    return d


class Peak:
    """Samples /proc/self/status twice a second: the peak of anonymous RSS, file-backed RSS (mmap'd weights; clean page
    cache, reclaimable) and their sum. VmHWM alone cannot tell the two apart."""

    def __init__(self):
        self.reset()
        threading.Thread(target=self._run, daemon=True).start()

    def reset(self):
        self.anon = self.file = self.total = 0

    def _run(self):
        while True:
            d = rss_mb()
            self.anon, self.file = max(self.anon, d.get("RssAnon", 0)), max(self.file, d.get("RssFile", 0))
            self.total = max(self.total, d.get("VmRSS", 0))
            time.sleep(0.5)

    def snapshot(self):
        return dict(anon=self.anon, file=self.file, total=self.total)


PEAK = Peak()


def reset_hwm():
    with contextlib.suppress(OSError):
        with open("/proc/self/clear_refs", "w") as f:
            f.write("5")  # reset the peak-RSS watermark (VmHWM) to the current RSS


# ---------------------------------------------------------------------------------------------------------------------
# input: the README's preprocessing (flatten alpha, ImageOps.pad to SxS bicubic, gray 127), then infer's own steps
# ---------------------------------------------------------------------------------------------------------------------

def flatten_alpha(image):
    if image.mode not in ("RGBA", "LA", "PA") and "transparency" not in image.info:
        return image.convert("RGB")
    rgba = image.convert("RGBA")
    white = Image.new("RGB", rgba.size, (255, 255, 255))
    white.paste(rgba, mask=rgba.getchannel("A"))
    return white


def prepare_image(path, S):
    """README step: the long edge to S, centred on an S x S gray canvas (a PNG in the README; exact 8-bit values)."""
    with Image.open(path) as im:
        return ImageOps.pad(flatten_alpha(ImageOps.exif_transpose(im)), (S, S), method=Image.Resampling.BICUBIC, color=GRAY)


def build_inputs(tok, image, S):
    """What model.infer(crop_mode=False, base_size=image_size=S) builds, with fp32 pixels (infer casts them to bf16)."""
    from torchvision import transforms
    if S <= 640:
        image = image.resize((S, S))  # infer's "directly resize"; a no-op on an image already S x S
    view = ImageOps.pad(image, (S, S), color=GRAY)  # infer's own pad; idempotent here
    pixels = transforms.Compose([transforms.ToTensor(), transforms.Normalize((0.5,) * 3, (0.5,) * 3)])(view)
    q = math.ceil((S // 16) / 4)
    rows = q * (q + 1) + 1
    image_id = tok.convert_tokens_to_ids("<image>")
    pre, post = PROMPT.split("<image>")
    pre_ids = tok.encode(pre, add_special_tokens=False)
    post_ids = tok.encode(post, add_special_tokens=False)
    ids = [0] + pre_ids + [image_id] * rows + post_ids
    mask = [False] + [False] * len(pre_ids) + [True] * rows + [False] * len(post_ids)
    return dict(pixels=pixels, ids=ids, mask=mask, q=q, rows=rows, image_id=image_id, image_start=1 + len(pre_ids))


# ---------------------------------------------------------------------------------------------------------------------
# weights
# ---------------------------------------------------------------------------------------------------------------------
# This machine shares 16 GB between several agents, and all 3.3 B parameters in fp32 are 13.3 GB. So the weights stay in
# their compact form and are expanded one module at a time, during that module's forward:
#   bf16 scheme: the checkpoint's own bf16 values, memory-mapped from the safetensors file (clean page cache, not anon RAM);
#                bf16 -> fp32 is exact, so nothing is rounded.
#   quant scheme: int8 codes + fp16 scales from quant.codes, expanded with quant.dequant (what the engine computes).
# Norms, biases, the router, position tables and other small tensors are ordinary fp32 parameters.

_DT = {"BF16": torch.bfloat16, "F32": torch.float32, "F16": torch.float16}
_KEEP = []  # the mmaps must outlive the tensors viewing them


def open_checkpoint(model_dir):
    """name -> tensor viewing the safetensors file through mmap (read-only; pages come from the page cache)."""
    index = json.loads((model_dir / "model.safetensors.index.json").read_text())["weight_map"]
    out = {}
    for fname in sorted(set(index.values())):
        path = model_dir / fname
        with open(path, "rb") as fh:
            (n,) = struct.unpack("<Q", fh.read(8))
            header = json.loads(fh.read(n))
        header.pop("__metadata__", None)
        mm = np.memmap(path, dtype=np.uint8, mode="r")
        _KEEP.append(mm)
        for name, h in sorted(header.items(), key=lambda kv: kv[1]["data_offsets"][0]):
            a, b = h["data_offsets"]
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")  # "given NumPy array is not writable"; nothing here writes
                out[name] = torch.from_numpy(mm[8 + n + a:8 + n + b]).view(_DT[h["dtype"]]).reshape(h["shape"])
    return out


def expand(w):
    """float32 weight from a compact one: a bf16/f16 tensor, or (codes, fp16 scales, K, shape) from quant.codes."""
    if isinstance(w, tuple):
        c, s, K, shape = w
        return quant.dequant(c, s.to(torch.float32), K, shape)
    return w.to(torch.float32)


def compact(w, spec):
    if spec == "bf16":
        return w
    c, s, K, _ = quant.codes(w, spec)
    return (c, s.to(torch.float16), K, tuple(w.shape))  # fp16 scales are exact: quant.py rounds them through fp16


class LazyExpert(nn.Module):
    """One routed expert (SwiGLU, 896 wide), weights compact, upcast per call."""

    def __init__(self, gate, up, down):
        super().__init__()
        self.w = (gate, up, down)

    def forward(self, x):
        g, u, d = (expand(w) for w in self.w)
        return F.linear(F.silu(F.linear(x, g)) * F.linear(x, u), d)


def make_lazy(module, w):
    """Keep module.weight compact: expanded to fp32 for the duration of each forward call, then dropped."""
    del module.weight  # the meta Parameter; from here on `weight` is a plain attribute
    module.weight = None
    module._lazy_w = w

    def pre(m, a):
        m.weight = expand(w)

    def post(m, a, o):
        m.weight = None
    module.register_forward_pre_hook(pre)
    module.register_forward_hook(post)


def chunked_sam_attention(self, x, chunk=256):
    """deepencoder.Attention.forward with the same ops, but SDPA runs on `chunk` query rows at a time.

    The original builds attn_bias = rel_h + rel_w for all queries at once, [B, heads, H*W, H*W] float32 (12.9 GB at
    S = 2048). Here the bias is built per chunk of query rows from the same rel_h/rel_w."""
    import importlib
    enc = importlib.import_module(type(self).__module__)
    B, H, W, _ = x.shape
    qkv = self.qkv(x).reshape(B, H * W, 3, self.num_heads, -1).permute(2, 0, 3, 1, 4)
    q, k, v = qkv.reshape(3, B * self.num_heads, H * W, -1).unbind(0)
    rel_h, rel_w = enc.add_decomposed_rel_pos(q, self.rel_pos_h, self.rel_pos_w, (H, W), (H, W))
    q = q.view(B, self.num_heads, H * W, -1)
    k = k.view(B, self.num_heads, H * W, -1)
    v = v.view(B, self.num_heads, H * W, -1)
    rel_h = rel_h.view(B, self.num_heads, rel_h.size(1), rel_h.size(2), rel_h.size(3))
    rel_w = rel_w.view(B, self.num_heads, rel_w.size(1), rel_w.size(2), rel_w.size(3))
    nk = rel_h.size(3) * rel_w.size(4)
    outs = []
    for s in range(0, H * W, chunk):
        e = min(s + chunk, H * W)
        bias = (rel_h[:, :, s:e] + rel_w[:, :, s:e]).reshape(B, self.num_heads, e - s, nk)
        outs.append(F.scaled_dot_product_attention(q[:, :, s:e], k, v, attn_mask=bias))
    x = torch.cat(outs, dim=2)
    x = x.view(B, self.num_heads, H, W, -1).permute(0, 2, 3, 1, 4).reshape(B, H, W, -1)
    return self.proj(x)


def cpu_patches():
    """`.cuda()` is the identity, the 'cuda' autocast does nothing (this machine has no GPU)."""
    torch.Tensor.cuda = lambda self, *a, **k: self
    real_autocast = torch.autocast

    def autocast(device_type, *a, **k):
        return contextlib.nullcontext() if device_type == "cuda" else real_autocast(device_type, *a, **k)

    torch.autocast = autocast


def build_model(model_dir, scheme, mode):
    """mode 'lazy': the reference. Weights compact + expanded per module call, SAM attention chunked.
       mode 'mmap': nothing patched. Every parameter is a plain fp32 nn.Parameter viewing out/tmp/weights_fp32.bin
       (13.3 GB, written once from the checkpoint); only for verify-unpatched."""
    from accelerate import init_empty_weights
    from transformers import AutoConfig, AutoModel
    cfg = AutoConfig.from_pretrained(model_dir, trust_remote_code=True)
    with init_empty_weights():
        model = AutoModel.from_config(cfg, trust_remote_code=True, attn_implementation="eager", torch_dtype=torch.float32)
    model.eval()
    spec = quant.parse(scheme)
    ck = open_checkpoint(model_dir)
    items = list(ck.items())  # file order: sequential reads
    qstat, sd, lazy, experts = {}, {}, {}, {}
    t0 = time.time()
    if mode == "mmap":
        if scheme != "bf16":
            raise SystemExit("mmap mode is for the unpatched check; scheme must be bf16")
        tmp = ROOT / "out" / "tmp"
        tmp.mkdir(parents=True, exist_ok=True)
        path, idx = tmp / "weights_fp32.bin", tmp / "weights_fp32.json"
        if not (path.exists() and idx.exists()):
            off, index = 0, {}
            with open(path, "wb") as fout:
                for name, w in items:
                    flat = w.reshape(-1)
                    index[name] = [off, list(w.shape)]
                    for s in range(0, flat.numel(), 1 << 24):
                        fout.write(flat[s:s + (1 << 24)].to(torch.float32).numpy().tobytes())
                    off += flat.numel()
            idx.write_text(json.dumps(index))
            log(f"wrote {path} ({off * 4 / 1e9:.1f} GB) in {time.time() - t0:.0f}s")
        index = json.loads(idx.read_text())
        mm = np.memmap(path, dtype=np.float32, mode="r")
        _KEEP.append(mm)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            for name, (off, shape) in index.items():
                sd[name] = torch.from_numpy(mm[off:off + int(np.prod(shape))].reshape(shape))
    else:
        for name, w in items:
            part = quant.part_of(name)
            m = EXPERT_RE.fullmatch(name)
            if part:
                qstat.setdefault(part, {"tensors": 0, "params": 0})["tensors"] += 1
                qstat[part]["params"] += w.numel()
            if m:
                experts[(int(m[1]), int(m[2]), m[3])] = compact(w, spec["exp"])
            elif part:
                lazy[name] = compact(w, spec[part])
            else:
                sd[name] = w.to(torch.float32)  # norms, biases, router, position tables: exact in every pack
    log(f"checkpoint mapped and quantized in {time.time() - t0:.0f}s, rss {rss_mb()}")
    res = model.load_state_dict(sd, strict=False, assign=True)
    buffers = dict(model.named_buffers())  # e.g. CLIP's position_ids: built at init, not in the checkpoint
    bad = [k for k in res.missing_keys if not EXPERT_RE.fullmatch(k) and k not in lazy and k not in buffers]
    if bad or res.unexpected_keys:
        raise SystemExit(f"state dict mismatch: missing {bad[:10]} unexpected {res.unexpected_keys[:10]}")
    del sd
    if mode == "lazy":
        for L, layer in enumerate(model.model.layers):
            if hasattr(layer.mlp, "experts"):
                layer.mlp.experts = nn.ModuleList(
                    [LazyExpert(experts.pop((L, e, "gate")), experts.pop((L, e, "up")), experts.pop((L, e, "down"))) for e in range(cfg.n_routed_experts)])
        for name, w in lazy.items():
            make_lazy(model.get_submodule(name.rpartition(".")[0]), w)
        type(model.model.sam_model.blocks[0].attn).forward = chunked_sam_attention
    left = [n for n, p in model.named_parameters() if p.device.type == "meta"]
    left = [n for n in left if not (EXPERT_RE.fullmatch(n) and mode == "lazy") and n not in lazy]
    if left:
        raise SystemExit(f"parameters left on meta: {left[:10]}")
    for p in model.parameters():
        p.requires_grad_(False)
    return model, cfg, qstat


# ---------------------------------------------------------------------------------------------------------------------
# generation + dumps
# ---------------------------------------------------------------------------------------------------------------------

def generate(model, tok, inp, max_new, extra=None):
    """The model's own generate path with infer's arguments (greedy, no ngram/repetition penalties, as the README)."""
    from transformers import LogitsProcessor, LogitsProcessorList
    steps = []

    class Clock(LogitsProcessor):
        def __call__(self, input_ids, scores):
            steps.append(time.time())
            if extra is not None and len(steps) == 1:
                extra["prefill_done"] = True
            return scores

    ids = torch.LongTensor(inp["ids"]).unsqueeze(0)
    S = inp["pixels"].shape[-1]
    t0 = time.time()
    with torch.inference_mode():
        out = model.generate(
            ids, images=[(torch.zeros((1, 3, S, S)), inp["pixels"].unsqueeze(0))],
            images_seq_mask=torch.tensor(inp["mask"], dtype=torch.bool).unsqueeze(0),
            images_spatial_crop=torch.tensor([[1, 1]], dtype=torch.long),
            do_sample=False, temperature=None, top_p=None, top_k=None, num_beams=1, no_repeat_ngram_size=0, repetition_penalty=1.0,
            logits_processor=LogitsProcessorList([Clock()]),
            eos_token_id=tok.eos_token_id, pad_token_id=tok.eos_token_id, max_new_tokens=max_new, use_cache=True,
            output_scores=True, return_dict_in_generate=True)
    new = out.sequences[0, ids.shape[1]:].tolist()
    scores = torch.stack([s[0] for s in out.scores])  # [n, V] raw logits (no logits processors are active)
    timing = dict(total_s=time.time() - t0, prefill_s=steps[0] - t0,
                  decode_s=(steps[-1] - steps[0]) if len(steps) > 1 else 0.0, new_tokens=len(new),
                  ms_per_token=(steps[-1] - steps[0]) / (len(steps) - 1) * 1000 if len(steps) > 1 else None)
    return new, scores, timing


class Dumper:
    """Forward hooks on the model's own modules; each array is written as .npy the moment it exists."""

    def __init__(self, model, outdir):
        self.dir, self.arrays, self.state = outdir, {}, {"prefill_done": False}
        self.names = {id(m): n for n, m in model.named_modules()}
        self.hooks, self.cap, self.t = [], {}, {}
        self.patch_embed_calls = 0
        mm = model.model
        sam, clip, proj, layers = mm.sam_model, mm.vision_model, mm.projector, mm.layers
        on = lambda: not self.state["prefill_done"]  # noqa: E731

        # hooks must return None: a non-None return value would replace the module's input or output
        def pre(mod, name, fn):
            def hook(m, a):
                if on():
                    fn(m, a)
            self.hooks.append(mod.register_forward_pre_hook(hook))

        def post(mod, fn, kw=False):
            def hook(m, a, o):
                if on():
                    fn(m, a, o)

            def hook_kw(m, a, k, o):
                if on():
                    fn(m, a, k, o)
            self.hooks.append(mod.register_forward_hook(hook_kw, with_kwargs=True) if kw else mod.register_forward_hook(hook))

        pre(sam, "", lambda m, a: self.t.__setitem__("vision_start", time.time()))
        pre(sam.blocks[0], "sam_patch", lambda m, a: self.save("sam_patch", a[0][0], m, "input",
                                                                "x + get_abs_pos_sam(pos_embed), NHWC [H, W, 768], H = W = S/16"))
        for i in (1, 2, 11):
            post(sam.blocks[i], lambda m, a, o, i=i: self.save(f"sam_block{i}", o[0], m, "output",
                                                              f"blocks[{i}] 0-based, NHWC [H, W, 768]" + (", global attention" if i in (2, 5, 8, 11) else ", window 14")))
        post(sam.net_3, lambda m, a, o: self.save("sam_out", o[0], m, "output", "net_3 conv output, NCHW without batch [1024, q, q]"))
        post(clip, lambda m, a, o: self.save("clip_out", o[0], m, "output", "VitModel output (class token first, no final layernorm) [q*q+1, 1024]"))
        post(proj, lambda m, a, o: (self.save("proj_out", o[0], m, "output", "Linear(2048 -> 1280) on cat(clip[1:], sam tokens) [q*q, 1280]"),
                                    self.t.__setitem__("vision_end", time.time())))
        pre(layers[0], "prompt_embeds", lambda m, a: self.save("prompt_embeds", a[0][0], m, "input",
                                                               "hidden_states entering layer 0 = embed_tokens(ids) with the image rows scattered in [T, 1280]"))
        for i in (0, 1, 11):
            post(layers[i], lambda m, a, o, i=i: self.save(f"dec_h{i}", o[0][0], m, "output", f"output[0] of decoder layer {i} (0-based), prefill [T, 1280]"))
        post(mm.norm, lambda m, a, o: self.save("dec_final", o[0], m, "output", "after the final RMSNorm, prefill [T, 1280]"))
        gate = layers[1].mlp.gate

        def router(m, a, o):
            x = a[0].reshape(-1, a[0].shape[-1]).float()
            probs = F.linear(x, m.weight.float()).softmax(-1, dtype=torch.float32)
            self.save("router1", probs, m, "recomputed from input",
                      "softmax(F.linear(x.float(), gate.weight.float())) [T, 64]; the module's `scores` before top-k")
            self.save("router1_topk_idx", o[0], m, "output[0]", "topk_idx [T, 6] (torch.topk sorted=False order)", dtype=np.int32)
            self.save("router1_topk_w", o[1], m, "output[1]", "topk_weight [T, 6]: the probabilities themselves (norm_topk_prob False, factor 1.0)")
        post(gate, router)
        post(layers[0].self_attn, lambda m, a, k, o: self.cap.update(attn_in=k["hidden_states"][0].detach().clone(), attn_out=o[0][0].detach().clone()), kw=True)
        post(layers[1].mlp, lambda m, a, o: self.cap.update(moe_in=a[0][0].detach().clone(), moe_out=o[0].detach().clone()))
        self.hooks.append(clip.embeddings.patch_embedding.register_forward_hook(lambda m, a, o: setattr(self, "patch_embed_calls", self.patch_embed_calls + 1)))

    def save(self, name, t, mod, role, how, dtype=np.float32):
        x = t.detach().to(torch.float32 if dtype == np.float32 else torch.int64).cpu().numpy().astype(dtype, copy=False)
        np.save(self.dir / f"{name}.npy", x)
        self.arrays[name] = dict(file=f"{name}.npy", shape=list(x.shape), dtype=str(x.dtype), source=f"{self.names.get(id(mod), '?')} ({role})", how=how)

    def close(self):
        for h in self.hooks:
            h.remove()


def full_weight(m):
    """A Linear's float32 weight whether it is a Parameter or kept compact by make_lazy."""
    return m.weight if m.weight is not None else expand(m._lazy_w)


@torch.no_grad()
def check_decoder_facts(model, cap, T):
    """Recompute layer 0's attention and layer 1's MoE from the weights in float64 with plain tensor ops and compare."""
    layers = model.model.layers
    at = layers[0].self_attn
    x = cap["attn_in"].double()
    nh, hd = at.num_heads, at.head_dim
    q, k, v = ((x @ full_weight(p).double().T).view(T, nh, hd) for p in (at.q_proj, at.k_proj, at.v_proj))
    inv = 10000.0 ** (-torch.arange(0, hd, 2, dtype=torch.float64) / hd)
    ang = torch.arange(T, dtype=torch.float64)[:, None] * inv[None]
    cos, sin = ang.cos()[:, None, :], ang.sin()[:, None, :]
    h2 = hd // 2

    def half_split(t):
        a, b = t[..., :h2], t[..., h2:]
        return torch.cat([a * cos - b * sin, b * cos + a * sin], -1)

    def interleaved(t):
        a, b = t[..., 0::2], t[..., 1::2]
        o = torch.empty_like(t)
        o[..., 0::2], o[..., 1::2] = a * cos - b * sin, b * cos + a * sin
        return o

    ref = cap["attn_out"].double()
    scale = ref.abs().max().item()
    causal = torch.triu(torch.ones(T, T, dtype=torch.bool), 1)
    res = {}
    for name, rope in (("half_split", half_split), ("interleaved", interleaved)):
        sc = torch.einsum("qhd,khd->hqk", rope(q), rope(k)) / math.sqrt(hd)
        sc.masked_fill_(causal, float("-inf"))
        o = torch.einsum("hqk,khd->qhd", sc.softmax(-1), v).reshape(T, -1) @ full_weight(at.o_proj).double().T
        res[f"rope_{name}_max_err_over_max_abs"] = (o - ref).abs().max().item() / scale
    moe = layers[1].mlp
    rows = sorted(set(np.linspace(0, T - 1, 16).astype(int).tolist()))
    xin = cap["moe_in"]
    probs = (xin[rows].double() @ full_weight(moe.gate).double().T).softmax(-1)
    w, idx = probs.topk(moe.num_experts_per_tok, dim=-1)
    out_ref = cap["moe_out"][rows].double()
    outs = {"as_configured": [], "norm_topk_prob_true": []}
    for i, r in enumerate(rows):
        xi = xin[r:r + 1]
        ys = [moe.experts[int(e)](xi).double() for e in idx[i]]
        sh = moe.shared_experts(xi).double()
        outs["as_configured"].append(sum(w[i, j] * ys[j] for j in range(moe.num_experts_per_tok)) + sh)
        wn = w[i] / (w[i].sum() + 1e-20)
        outs["norm_topk_prob_true"].append(sum(wn[j] * ys[j] for j in range(moe.num_experts_per_tok)) + sh)
    sc2 = out_ref.abs().max().item()
    for k_, v_ in outs.items():
        res[f"moe_{k_}_max_err_over_max_abs"] = (torch.cat(v_) - out_ref).abs().max().item() / sc2
    res["moe_rows_checked"] = rows
    return res


def facts_from_modules(model, cfg):
    """Decoder facts read off the live modules, not the docstrings."""
    layers = model.model.layers
    at, moe = layers[0].self_attn, layers[1].mlp
    rope = at.rotary_emb
    return dict(
        attention_class=type(at).__module__ + "." + type(at).__name__, attn_implementation=cfg._attn_implementation, use_mla=cfg.use_mla,
        heads=at.num_heads, kv_heads=at.num_key_value_heads, head_dim=at.head_dim, attention_bias=cfg.attention_bias,
        softmax_scale="head_dim ** -0.5 = %.9g" % (at.head_dim ** -0.5), softmax_dtype="float32 then cast to the query dtype",
        rope_class=type(rope).__module__ + "." + type(rope).__name__, rope_theta=cfg.rope_theta, rope_scaling=cfg.rope_scaling,
        rope_type=getattr(rope, "rope_type", None), rope_attention_scaling=getattr(rope, "attention_scaling", None),
        rope_dim=int(rope.inv_freq.numel() * 2), rope_inv_freq_first3=[float(x) for x in rope.inv_freq[:3]],
        rope_pairing="half-split: rotate_half pairs dim i with i + 64 (transformers' Llama convention). NOT the interleaved "
                     "(2i, 2i+1) pairing of DeepSeek's apply_rotary_pos_emb, which only the unused MLA branch applies",
        rope_positions="0 .. T-1 over the whole sequence, image rows included (1-D; position_ids = cumsum(attention_mask) - 1)",
        max_position_embeddings=cfg.max_position_embeddings,
        rms_norm_eps=cfg.rms_norm_eps, rms_norm="x * rsqrt(mean(x^2) + eps) in float32, then weight * x",
        hidden_act=cfg.hidden_act, hidden_size=cfg.hidden_size, dense_intermediate=cfg.intermediate_size,
        moe_intermediate=cfg.moe_intermediate_size, first_k_dense_replace=cfg.first_k_dense_replace, moe_layer_freq=cfg.moe_layer_freq,
        n_routed_experts=moe.gate.n_routed_experts, num_experts_per_tok=moe.gate.top_k, n_shared_experts=cfg.n_shared_experts,
        scoring_func=moe.gate.scoring_func, topk_method=moe.gate.topk_method, norm_topk_prob=moe.gate.norm_topk_prob,
        routed_scaling_factor=moe.gate.routed_scaling_factor, n_group=moe.gate.n_group, topk_group=moe.gate.topk_group,
        router="float32 softmax over 64 logits of F.linear(x.float(), gate.weight.float()); top-6 by torch.topk(sorted=False); "
               "weights are the softmax probabilities as they are (not renormalized, not scaled); no bias",
        moe_layers=[i for i, l in enumerate(layers) if hasattr(l.mlp, "experts")],
        vocab_size=cfg.vocab_size, tie_word_embeddings=cfg.tie_word_embeddings, bos_token_id=cfg.bos_token_id, eos_token_id=cfg.eos_token_id,
        sam_layernorm_eps=model.model.sam_model.blocks[0].norm1.eps, clip_layernorm_eps=model.model.vision_model.pre_layrnorm.eps,
    )


def run_case(case, model, cfg, tok, qstat, load_s, load_rss, args):
    c = CASES[case]
    S, scheme = c["S"], c["scheme"]
    max_new = args.max_new or c["max_new"]
    outdir = OUT / case
    outdir.mkdir(parents=True, exist_ok=True)
    (outdir / "meta.json").unlink(missing_ok=True)  # the case is incomplete until meta.json is written again
    reset_hwm()
    PEAK.reset()
    log(f"== {case}: S={S} scheme={scheme} max_new={max_new}")
    img_path = ROOT / c["image"] if "image" in c else IMAGE
    image = prepare_image(img_path, S)
    inp = build_inputs(tok, image, S)
    q, rows, T = inp["q"], inp["rows"], len(inp["ids"])
    d = Dumper(model, outdir)
    d.save("pixels", inp["pixels"], model.model.sam_model, "input to model.model.sam_model",
           "PIL ImageOps.pad(flatten_alpha(img), (S, S), BICUBIC, gray 127) -> ToTensor -> Normalize(0.5, 0.5); float32 [3, S, S]. "
           "model.infer casts these to bf16; the reference does not")
    t0 = time.time()
    new, scores, timing = generate(model, tok, inp, max_new, extra=d.state)
    d.close()
    log(f"generated {len(new)} tokens in {timing['total_s']:.0f}s (prefill incl. vision {timing['prefill_s']:.0f}s, "
        f"{(timing['ms_per_token'] or 0):.0f} ms/token), rss {rss_mb()}")
    timing["vision_s"] = d.t["vision_end"] - d.t["vision_start"]
    # image rows: rebuilt from proj_out exactly as UnlimitedSVGModel.forward does, then checked against what was scattered in
    proj = torch.from_numpy(np.load(outdir / "proj_out.npy"))
    emb = torch.from_numpy(np.load(outdir / "prompt_embeds.npy"))
    g = torch.cat([proj.view(q, q, -1), model.model.image_newline.detach()[None, None, :].expand(q, 1, -1)], dim=1).view(-1, proj.shape[-1])
    img_rows = torch.cat([g, model.model.view_seperator.detach()[None, :]], dim=0)
    s0 = inp["image_start"]
    scatter_equal = bool(torch.equal(img_rows, emb[s0:s0 + rows]))
    assert img_rows.shape[0] == rows and scatter_equal, "image rows do not match the scattered embeddings"
    d.save("img_rows", img_rows, model.model, "composed from proj_out + image_newline + view_seperator",
           "q rows of [q proj tokens, image_newline], then view_seperator [q*(q+1)+1, 1280]; bitwise equal to prompt_embeds[image span]")
    d.save("logits_last", scores[0], model, "output (lm_head)", "prefill logits at the last prompt position [129280]; model.lm_head(h).float()")
    gi = np.array(new, dtype=np.int32)
    np.save(outdir / "greedy_ids.npy", gi)
    np.save(outdir / "greedy_logits.npy", scores.to(torch.float16).numpy())
    top2 = scores.topk(2, dim=-1).values
    np.save(outdir / "greedy_margin.npy", (top2[:, 0] - top2[:, 1]).numpy().astype(np.float32))
    assert (scores.argmax(-1).numpy() == gi).all(), "generate did not take the argmax of its own scores"
    for name, arr, how in (("greedy_ids", gi, "int32 [n]; plain greedy (do_sample False, no ngram or repetition penalty, as the README)"),
                           ("greedy_logits", None, "float16 [n, 129280]; raw logits that produced each id (step 0 = prefill last position)"),
                           ("greedy_margin", None, "float32 [n]; top-1 minus top-2 logit at each step (near-tie warning)")):
        a = np.load(outdir / f"{name}.npy", mmap_mode="r")
        d.arrays[name] = dict(file=f"{name}.npy", shape=list(a.shape), dtype=str(a.dtype), source="model.generate", how=how)
    text = tok.decode(new, skip_special_tokens=False)
    checks = check_decoder_facts(model, d.cap, T)
    log("independent decoder checks:", json.dumps({k: (round(v, 8) if isinstance(v, float) else v) for k, v in checks.items() if k != "moe_rows_checked"}))
    rss = rss_mb()
    missing = [n for n in ("pixels sam_patch sam_block1 sam_block2 sam_block11 sam_out clip_out proj_out img_rows prompt_embeds dec_h0 dec_h1 dec_h11 "
                           "router1 logits_last greedy_ids greedy_logits").split() if n not in d.arrays]
    assert not missing, missing
    meta = dict(
        case=case, S=S, q=q, scheme=scheme, weights="bf16 checkpoint upcast to fp32 (exact)" if scheme == "bf16" else
        f"quant.py scheme {scheme}: non-expert matrices are c*s in fp32 written into the weights, routed experts keep int8 codes + fp16 "
        f"scales and are dequantized per call with quant.dequant", quant_stats=qstat,
        image=str(img_path.relative_to(ROOT)), image_sha256=hashlib.sha256(img_path.read_bytes()).hexdigest(), image_size=list(Image.open(img_path).size),
        prompt=PROMPT, prompt_ids=inp["ids"], n_prompt=T, image_token_id=inp["image_id"], image_start=s0, image_len=rows,
        image_span=[s0, s0 + rows], image_rows_layout=f"{q} rows of ({q} tokens + image_newline), then view_seperator = {q}*({q}+1)+1 = {rows}",
        text_ids_after_image=inp["ids"][s0 + rows:], bos=0, eos=1,
        decoder_facts=facts_from_modules(model, cfg), decoder_checks=checks,
        clip_patch_embedding_calls=d.patch_embed_calls, img_rows_equal_scattered_embeds=scatter_equal,
        arrays=d.arrays, array_conventions=dict(
            dec_h="decoder layer outputs are before the final norm; indices are 0-based module indices (layers.0 dense, layers.1-11 MoE)",
            sam_block="0-based blocks[i]; windowed except 2, 5, 8, 11", router1="layer 1 = first MoE layer"),
        greedy=dict(n=len(new), ids=new, text=text, stopped="eos" if new and new[-1] == 1 else "max", max_new=max_new),
        timing=dict(load_s=round(load_s, 1), **{k: (round(v, 2) if isinstance(v, float) else v) for k, v in timing.items()},
                    case_wall_s=round(time.time() - t0, 1)),
        peak_rss_mb=rss, peak_rss_sampled_mb=PEAK.snapshot(), peak_rss_during_load_mb=load_rss, threads=torch.get_num_threads(),
        versions=dict(torch=torch.__version__, transformers=__import__("transformers").__version__, python=sys.version.split()[0]),
        patches=["Tensor.cuda = identity; cuda autocast no-op", "SAM Attention.forward chunked over 256 query rows",
                 "routed experts = LazyExpert (per-call upcast / dequant)"],
    )
    (outdir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    log(f"{case} done: peak rss {rss}, wall {time.time() - t0:.0f}s\n{text[:300]!r}")


def cmd_run(args):
    torch.set_num_threads(args.threads)
    cpu_patches()
    from transformers import AutoTokenizer
    tok = AutoTokenizer.from_pretrained(MODEL_DIR, trust_remote_code=True)
    by_scheme = {}
    for case in args.cases:
        by_scheme.setdefault(CASES[case]["scheme"], []).append(case)
    for scheme, cases in by_scheme.items():
        reset_hwm()
        PEAK.reset()
        t0 = time.time()
        model, cfg, qstat = build_model(MODEL_DIR, scheme, "lazy")
        load_s = time.time() - t0
        load_rss = dict(rss_mb(), sampled=PEAK.snapshot())
        log(f"model ready ({scheme}) in {load_s:.0f}s, rss {load_rss}")
        for case in cases:
            run_case(case, model, cfg, tok, qstat, load_s, load_rss, args)
        del model


def cmd_show(args):
    from transformers import AutoTokenizer
    tok = AutoTokenizer.from_pretrained(MODEL_DIR, trust_remote_code=True)
    root = Path(args.dir)
    for d in sorted(p for p in root.iterdir() if p.is_dir()):
        if not (d / "meta.json").exists():
            print(f"== {d.name}: INCOMPLETE (no meta.json)")
            continue
        meta = json.loads((d / "meta.json").read_text())
        print(f"== {d.name}: S={meta['S']} scheme={meta['scheme']} T={meta['n_prompt']} image rows={meta['image_len']} "
              f"peak rss {meta['peak_rss_mb'].get('VmHWM')} MB, wall {meta['timing']['case_wall_s']} s (+ load {meta['timing']['load_s']} s)")
        for f in sorted(d.glob("*.npy")):
            a = np.load(f, mmap_mode="r")
            print(f"   {f.stem:18s} {str(tuple(a.shape)):18s} {a.dtype}")
        ids = np.load(d / "greedy_ids.npy").tolist()
        print(f"   greedy ({len(ids)} ids): {tok.decode(ids, skip_special_tokens=False)[:400]!r}")


def cmd_verify_unpatched(args):
    """icon512: the model's own forward (nothing memory-patched) must give the same greedy ids as the reference dump."""
    torch.set_num_threads(args.threads)
    cpu_patches()
    from transformers import AutoTokenizer
    tok = AutoTokenizer.from_pretrained(MODEL_DIR, trust_remote_code=True)
    S, n = 512, args.max_new
    ref_dir = OUT / "icon512"
    ref_ids = np.load(ref_dir / "greedy_ids.npy")[:n].tolist()
    ref_logits = np.load(ref_dir / "greedy_logits.npy", mmap_mode="r")
    reset_hwm()
    t0 = time.time()
    model, cfg, _ = build_model(MODEL_DIR, "bf16", "mmap")
    attn_cls = type(model.model.sam_model.blocks[0].attn)
    assert attn_cls.forward is not chunked_sam_attention, "SAM attention is patched"
    assert not isinstance(model.model.layers[1].mlp.experts[0], LazyExpert)
    log(f"unpatched model ready in {time.time() - t0:.0f}s, rss {rss_mb()}")
    image = prepare_image(IMAGE, S)
    inp = build_inputs(tok, image, S)

    # 1. my inputs equal what model.infer itself builds (infer is run up to generate, which is stubbed)
    class Stop(Exception):
        pass
    got = {}

    def stub(*a, **k):
        got.update(ids=a[0], k=k)
        raise Stop
    real_gen = model.generate
    model.generate = stub
    tmpd = ROOT / "out" / "tmp"
    prepared = tmpd / "prepared512.png"
    image.save(prepared)
    try:
        model.infer(tok, prompt=PROMPT, image_file=str(prepared), output_path=str(tmpd / "infer"), base_size=S, image_size=S, crop_mode=False, eval_mode=True)
    except Stop:
        pass
    model.generate = real_gen
    infer_ids = got["ids"][0].tolist()
    infer_mask = got["k"]["images_seq_mask"][0].tolist()
    infer_pix = got["k"]["images"][0][1][0]
    prep = dict(input_ids_equal=infer_ids == inp["ids"], seq_mask_equal=infer_mask == inp["mask"],
                bf16_pixels_equal=bool(torch.equal(infer_pix, inp["pixels"].to(torch.bfloat16))),
                max_abs_pixel_diff_fp32_vs_infer_bf16=float((infer_pix.float() - inp["pixels"]).abs().max()))
    log("inputs vs model.infer:", prep)

    # 2. the model's own generate path, fp32, nothing memory-patched
    new, scores, timing = generate(model, tok, inp, n)
    equal = new == ref_ids[:len(new)] and len(new) == len(ref_ids)
    n_cmp = min(len(new), ref_logits.shape[0])
    dl = (scores[:n_cmp].numpy() - ref_logits[:n_cmp].astype(np.float32))
    res = dict(case="icon512", max_new=n, unpatched_ids=new, reference_ids=ref_ids, ids_equal=equal,
               max_abs_logit_diff_vs_reference_f16=float(np.abs(dl).max()), max_logit_abs=float(np.abs(scores.numpy()).max()),
               min_top1_top2_margin=float((scores.topk(2, -1).values[:, 0] - scores.topk(2, -1).values[:, 1]).min()),
               inputs_vs_infer=prep, timing={k: (round(v, 2) if isinstance(v, float) else v) for k, v in timing.items()},
               rss_mb=rss_mb(), text=tok.decode(new, skip_special_tokens=False))
    (ref_dir.parent / "verify-unpatched.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    print(json.dumps({k: v for k, v in res.items() if k not in ("unpatched_ids", "reference_ids")}, indent=1, ensure_ascii=False))
    print("IDS EQUAL" if equal else "IDS DIFFER")
    if not args.keep:
        for p in (tmpd / "weights_fp32.bin", tmpd / "weights_fp32.json", prepared):
            p.unlink(missing_ok=True)
    sys.exit(0 if equal else 1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("cases", nargs="+", choices=list(CASES))
    r.add_argument("--max-new", type=int, default=0, help="override the case's greedy token count")
    r.add_argument("--threads", type=int, default=4)
    s = sub.add_parser("show")
    s.add_argument("dir", nargs="?", default=str(OUT))
    v = sub.add_parser("verify-unpatched")
    v.add_argument("--max-new", type=int, default=32)
    v.add_argument("--threads", type=int, default=4)
    v.add_argument("--keep", action="store_true", help="keep the 13.3 GB fp32 weight file")
    a = ap.parse_args()
    {"run": cmd_run, "show": cmd_show, "verify-unpatched": cmd_verify_unpatched}[a.cmd](a)


if __name__ == "__main__":
    main()
