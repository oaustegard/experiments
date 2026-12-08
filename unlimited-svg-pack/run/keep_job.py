"""Expert-usage measurement for Unlimited-SVG (KEEP-style decode masking and static pruning). Kaggle/Colab GPU job.

Orchestrator (no args): installs deps, downloads the model and the 48 images, runs phase 1 (unmasked greedy runs that record
routing), fits the three selectors on the train split, runs phase 2 (masked runs on the test split), writes
/kaggle/working/keep/ (or $KEEP_OUT). One worker process per GPU; every unit of work is checkpointed to a file and skipped
when present, so a rerun resumes.

Masking semantics: during decode (sequence length 1) the router's softmax scores of experts outside a layer's kept set are set
to -1 before the top-6 selection, so the six chosen experts all come from the kept set and keep their own softmax weights (the
router still applies the model's own normalisation). Prefill is never masked. Layer 0 is dense and has no router.

The pure functions (fit_selectors, decode_stats) import only numpy so keep_analyze.py can reuse them.
"""
import json
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

import numpy as np

CFG = dict(n_mmsvg=40, n_photo=8, max_new=2048, ks=(16, 32), seed=0, hf_model="baidu/Unlimited-SVG")
if os.environ.get("KEEP_PILOT") == "1" or "--pilot" in sys.argv:   # smoke test: 4 images, 96 new tokens
    CFG.update(n_mmsvg=2, n_photo=2, max_new=96)
if os.environ.get("KEEP_REDUCED") == "1" or "--reduced" in sys.argv:   # fits ~2.5 h of one T4: 24 images, 1024 new tokens
    CFG.update(n_mmsvg=20, n_photo=4, max_new=1024)
OUT = Path(os.environ.get("KEEP_OUT", "/content/job/out/keep" if os.path.isdir("/content/job") else "/kaggle/working/keep"))
TMP = Path("/tmp/keep_work")
NL, NE, TOPK = 11, 64, 6          # routed layers (1..11), experts, experts per token
SELECTORS = ("keep", "prefill", "static")
T0 = time.time()
TIME_BUDGET_S = (2.6 if ("--reduced" in sys.argv or os.environ.get("KEEP_REDUCED") == "1") else 10.5) * 3600


def log(*a):
    print(f"[{time.time() - T0:7.0f}s]", *a, flush=True)


# ---------------------------------------------------------------- pure numpy parts

def decode_stats(pre_idx, pre_w, dec_idx, dec_w):
    """Per-image summary: prefill expert frequency and decode routing counts and mass, each [NL, NE].
    *_idx are [T, NL, 6] expert ids, *_w the matching weights."""
    def count(idx, w):
        c = np.zeros((NL, NE)); m = np.zeros((NL, NE))
        for l in range(NL):
            ii = idx[:, l, :].reshape(-1).astype(np.int64)
            c[l] = np.bincount(ii, minlength=NE)
            m[l] = np.bincount(ii, weights=w[:, l, :].reshape(-1).astype(np.float64), minlength=NE)
        return c, m
    pc, pm = count(pre_idx, pre_w)
    dc, dm = count(dec_idx, dec_w) if len(dec_idx) else (np.zeros((NL, NE)), np.zeros((NL, NE)))
    return dict(pre_count=pc, pre_mass=pm, dec_count=dc, dec_mass=dm, n_pre=int(len(pre_idx)), n_dec=int(len(dec_idx)))


def _norm(a):
    return a / np.maximum(a.sum(axis=-1, keepdims=True), 1e-12)


def ridge_loo(X, Y, grid=tuple(10.0 ** np.arange(-4, 2.01, 0.5))):
    """Ridge with intercept, X [n, p] -> Y [n, q]; lambda = c * mean eigenvalue-scale, c picked by closed-form leave-one-out SSE.
    Returns (W, b, c, loo_sse_per_c)."""
    n = len(X)
    xm, ym = X.mean(0), Y.mean(0)
    Xc, Yc = X - xm, Y - ym
    G = Xc.T @ Xc
    scale = np.trace(G) / G.shape[0] + 1e-18
    best, sses = None, []
    for c in grid:
        A = np.linalg.inv(G + c * scale * np.eye(G.shape[0]))
        W = A @ Xc.T @ Yc
        H = Xc @ A @ Xc.T + 1.0 / n
        res = (Yc - Xc @ W) / (1 - np.diag(H))[:, None]
        sse = float((res ** 2).sum())
        sses.append(sse)
        if best is None or sse < best[0]:
            best = (sse, c, W)
    _, c, W = best
    return W, ym - xm @ W, c, sses


def fit_selectors(train, test_stats, ks):
    """train / test_stats: lists of decode_stats dicts. Returns masks[selector][k] -> [n_test, NL, NE] bool and fit info.
    keep: per layer ridge from the image's prefill frequency vector to its decode saliency (routing-mass share);
    prefill: top-k by the image's own prefill frequency; static: top-k by the train images' mean decode mass share."""
    def topk_mask(score, k):
        m = np.zeros(score.shape, bool)
        idx = np.argsort(-score, axis=-1, kind="stable")[..., :k]
        np.put_along_axis(m, idx, True, axis=-1)
        return m
    Xtr = np.stack([_norm(s["pre_count"]) for s in train])      # [n, NL, NE]
    Ytr = np.stack([_norm(s["dec_mass"]) for s in train])
    Xte = np.stack([_norm(s["pre_count"]) for s in test_stats])
    pred = np.zeros_like(Xte)
    info = dict(lambda_c=[], loo_r2=[])
    for l in range(NL):
        W, b, c, sses = ridge_loo(Xtr[:, l], Ytr[:, l])
        pred[:, l] = Xte[:, l] @ W + b
        info["lambda_c"].append(float(c))
        info["loo_r2"].append(1 - min(sses) / float(((Ytr[:, l] - Ytr[:, l].mean(0)) ** 2).sum() + 1e-18))
    static = Ytr.mean(0)                                         # [NL, NE]
    masks = {s: {} for s in SELECTORS}
    for k in ks:
        masks["keep"][k] = topk_mask(pred, k)
        masks["prefill"][k] = topk_mask(Xte, k)
        masks["static"][k] = topk_mask(np.broadcast_to(static, Xte.shape), k)
    return masks, info


# ---------------------------------------------------------------- images

def build_images():
    """48 inputs: n_mmsvg MMSVG-Bench image2svg (half icon, half illustration) + n_photo photos. Returns [(name, group, path)]."""
    from PIL import Image
    d = TMP / "imgs"; d.mkdir(parents=True, exist_ok=True)
    rng = np.random.RandomState(CFG["seed"])
    items = []
    import pyarrow.parquet as pq
    from huggingface_hub import hf_hub_download
    p = hf_hub_download("OmniSVG/MMSVGBench", "data/image2svg-00000-of-00001.parquet", repo_type="dataset")
    rows = pq.read_table(p).to_pylist()
    for typ, n in (("icon", CFG["n_mmsvg"] // 2), ("illustration", CFG["n_mmsvg"] - CFG["n_mmsvg"] // 2)):
        pool = [r for r in rows if r["type"] == typ]
        for j in sorted(rng.choice(len(pool), n, replace=False)):
            r = pool[j]
            import io
            name = f"mmsvg-{typ}-{r['id'][:8]}"
            Image.open(io.BytesIO(r["image"]["bytes"])).save(d / f"{name}.png")
            items.append((name, typ, str(d / f"{name}.png")))
    import skimage.data as sd
    photos = ["astronaut", "chelsea", "coffee", "rocket", "retina", "immunohistochemistry", "camera", "moon"][: CFG["n_photo"]]
    for n in photos:
        a = getattr(sd, n)()
        im = Image.fromarray(a).convert("RGB")
        im.save(d / f"photo-{n}.png")
        items.append((f"photo-{n}", "photo", str(d / f"photo-{n}.png")))
    return items


def split(items):
    """Fixed-seed split: test is a third of the inputs, photos proportionally. Returns (train_names, test_names)."""
    rng = np.random.RandomState(CFG["seed"] + 1)
    n_test = len(items) // 3
    ph = [i[0] for i in items if i[1] == "photo"]
    other = [i[0] for i in items if i[1] != "photo"]
    n_ph = int(round(len(ph) / 3))
    test = list(rng.permutation(ph)[:n_ph]) + list(rng.permutation(other)[: n_test - n_ph])
    train = [i[0] for i in items if i[0] not in test]
    return sorted(train), sorted(test)


# ---------------------------------------------------------------- worker (GPU)

def _chunked_sam_forward(self, x, chunk=1024):
    """Same maths as the SAM Attention.forward in deepencoder.py, but the rel-pos bias is built per block of queries.
    The original materialises a [heads, N, N] bias (12 GB at S=2048), which does not fit a 15-23 GB GPU next to the weights."""
    import torch
    B, H, W, _ = x.shape
    qkv = self.qkv(x).reshape(B, H * W, 3, self.num_heads, -1).permute(2, 0, 3, 1, 4)
    q, k, v = qkv.reshape(3, B * self.num_heads, H * W, -1).unbind(0)
    rel_h, rel_w = None, None
    if self.use_rel_pos:
        rel_h, rel_w = _add_rel(q, self.rel_pos_h, self.rel_pos_w, (H, W), (H, W))
    q = q.view(B, self.num_heads, H * W, -1); k = k.view(B, self.num_heads, H * W, -1); v = v.view(B, self.num_heads, H * W, -1)
    if self.use_rel_pos:
        rel_h = rel_h.view(B, self.num_heads, rel_h.size(1), rel_h.size(2), rel_h.size(3))
        rel_w = rel_w.view(B, self.num_heads, rel_w.size(1), rel_w.size(2), rel_w.size(3))
        outs = []
        for a in range(0, H * W, chunk):
            b = a + chunk
            bias = (rel_h[:, :, a:b] + rel_w[:, :, a:b]).view(B, self.num_heads, min(b, H * W) - a, -1)
            outs.append(torch.nn.functional.scaled_dot_product_attention(q[:, :, a:b], k, v, attn_mask=bias))
        x = torch.cat(outs, 2)
    else:
        x = torch.nn.functional.scaled_dot_product_attention(q, k, v)
    x = x.view(B, self.num_heads, H, W, -1).permute(0, 2, 3, 1, 4).reshape(B, H, W, -1)
    return self.proj(x)


class Runner:
    def _chunk_sam_attention(self):
        import sys, types
        mod = next(m for n, m in sys.modules.items() if n.endswith(".deepencoder") and hasattr(m, "add_decomposed_rel_pos"))
        global _add_rel
        _add_rel = mod.add_decomposed_rel_pos
        mod.Attention.forward = _chunked_sam_forward

    def __init__(self):
        import torch
        self.torch = torch
        from huggingface_hub import snapshot_download
        from safetensors import safe_open
        from safetensors.torch import load_file
        from transformers import AutoModel, AutoTokenizer
        path = snapshot_download(CFG["hf_model"])
        self.tok = AutoTokenizer.from_pretrained(path, trust_remote_code=True)
        options = {"low_cpu_mem_usage": True}
        weights = list(Path(path).glob("model*.safetensors"))
        if len(weights) == 1:
            with safe_open(weights[0], framework="pt", device="cpu") as shard:
                meta = shard.metadata()
            if meta is None:   # no "format" metadata: transformers refuses it; add it by rewriting the header only (streaming, low RAM)
                import struct, shutil
                src = Path(os.path.realpath(weights[0]))
                with open(src, "rb") as fi:
                    n = struct.unpack("<Q", fi.read(8))[0]
                    hdr = json.loads(fi.read(n))
                    hdr["__metadata__"] = {"format": "pt"}
                    hb = json.dumps(hdr).encode(); hb += b" " * (-len(hb) % 8)
                    tmp = src.with_name(src.name + ".fixed")
                    with open(tmp, "wb") as fo:
                        fo.write(struct.pack("<Q", len(hb))); fo.write(hb); shutil.copyfileobj(fi, fo, 1 << 24)
                if weights[0].is_symlink():
                    weights[0].unlink()
                os.replace(tmp, weights[0] if not weights[0].exists() else src)
        self.model = AutoModel.from_pretrained(
            path, trust_remote_code=True, use_safetensors=True, torch_dtype=torch.bfloat16,
            attn_implementation="eager", **options).eval().cuda()
        options.clear(); torch.cuda.empty_cache()
        self._chunk_sam_attention()
        self.state = dict(mask=None, rec=None)
        self._patch_gates()
        orig = self.model.generate
        self.last_ids = None

        def generate(*args, **kwargs):
            kwargs.pop("temperature", None)
            kwargs.update(max_new_tokens=CFG["max_new"], no_repeat_ngram_size=0, do_sample=False, repetition_penalty=1)
            out = orig(*args, **kwargs)
            self.last_ids = out[0].detach().cpu()
            return out
        self.model.generate = generate
        self.path = path
        self.checked = False

    def _patch_gates(self):
        import types
        import torch
        import torch.nn.functional as F
        gates = [(n, m) for n, m in self.model.named_modules() if type(m).__name__ == "MoEGate"]
        assert len(gates) == NL, f"expected {NL} routers, found {len(gates)}"
        st = self.state
        for n, g in gates:
            layer = int(re.search(r"layers\.(\d+)\.", n).group(1))
            assert 1 <= layer <= NL
            assert g.topk_method == "greedy" and g.scoring_func == "softmax", (g.topk_method, g.scoring_func)
            g.weight.data = g.weight.data.float()          # router in fp32 (baidu issue 21)
            g._orig_forward = g.forward

            def fwd(self_g, hidden_states, _layer=layer - 1, _orig=g.forward):
                b, s, h = hidden_states.shape
                x = hidden_states.view(-1, h)
                logits = F.linear(x.float(), self_g.weight.float(), None)
                scores = logits.softmax(dim=-1, dtype=torch.float32)
                decode = (s == 1)
                m = st["mask"]
                if decode and m is not None:
                    scores = scores.masked_fill(~m[_layer], -1.0)
                w, idx = torch.topk(scores, k=self_g.top_k, dim=-1, sorted=False)
                if self_g.top_k > 1 and self_g.norm_topk_prob:
                    w = w / (w.sum(-1, keepdim=True) + 1e-20) * self_g.routed_scaling_factor
                else:
                    w = w * self_g.routed_scaling_factor
                rec = st["rec"]
                if rec is not None:
                    rec["dec" if decode else "pre"][_layer].append((idx.detach(), w.detach()))
                return idx, w, None
            g.forward = types.MethodType(fwd, g)

    def _gate_sanity(self):
        """The patched router, unmasked, must agree with the model's own on a random input."""
        import torch
        gates = [m for n, m in self.model.named_modules() if type(m).__name__ == "MoEGate"]
        g = gates[0]
        x = torch.randn(1, 64, g.weight.shape[1], device="cuda", dtype=torch.bfloat16)
        i1, w1, _ = g.forward(x)
        i2, w2, _ = g._orig_forward(x)
        assert torch.equal(i1.sort(-1).values, i2.sort(-1).values) and torch.allclose(w1.sort(-1).values, w2.sort(-1).values)
        log("router patch agrees with reference top-k on random input")

    def generate(self, image_path, mask=None, record=False):
        """One greedy run. mask: bool [NL, NE] array or None. Returns dict(new_ids, n_pre, rec?)."""
        torch = self.torch
        from PIL import Image, ImageOps
        if not self.checked:
            self._gate_sanity(); self.checked = True
        with Image.open(image_path) as image:
            image = ImageOps.exif_transpose(image)
            if image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info:
                rgba = image.convert("RGBA")
                white = Image.new("RGB", rgba.size, (255, 255, 255)); white.paste(rgba, mask=rgba.getchannel("A")); image = white
            else:
                image = image.convert("RGB")
            prepared = TMP / "prepared.png"
            ImageOps.pad(image, (2048, 2048), method=Image.Resampling.BICUBIC, color=(127, 127, 127)).save(prepared)
        self.state["mask"] = None if mask is None else torch.tensor(mask, dtype=torch.bool, device="cuda")
        self.state["rec"] = dict(pre=[[] for _ in range(NL)], dec=[[] for _ in range(NL)]) if record else None
        t = time.time()
        with torch.inference_mode():
            self.model.infer(self.tok, prompt="<image> SVG:", image_file=str(prepared), output_path=str(TMP / "infer"),
                             base_size=2048, image_size=2048, crop_mode=False, eval_mode=True)
        dt = time.time() - t
        ids = self.last_ids
        rec = self.state["rec"]
        out = dict(secs=dt)
        if rec is not None:
            def cat(kind):
                if not rec[kind][0]:
                    return np.zeros((0, NL, TOPK), np.int8), np.zeros((0, NL, TOPK), np.float16)
                I = torch.stack([torch.cat([a for a, _ in rec[kind][l]], 0) for l in range(NL)], 1)
                W = torch.stack([torch.cat([b for _, b in rec[kind][l]], 0) for l in range(NL)], 1)
                return I.cpu().numpy().astype(np.int8), W.float().cpu().numpy().astype(np.float16)
            out["pre_idx"], out["pre_w"] = cat("pre")
            out["dec_idx"], out["dec_w"] = cat("dec")
            out["n_pre"] = int(out["pre_idx"].shape[0])
        self.state["rec"] = None
        out["full_len"] = int(ids.shape[0])
        out["ids_all"] = ids.numpy()
        return out


def worker(wid, nw, phase):
    TMP.mkdir(parents=True, exist_ok=True)
    meta = json.loads((OUT / "meta.json").read_text())
    paths = {n: p for n, _, p in map(tuple, meta["items"])}
    (OUT / "gens").mkdir(exist_ok=True); (OUT / "raw").mkdir(exist_ok=True)
    r = Runner()
    tok = r.tok
    if phase == 1:
        todo = [n for i, n in enumerate(meta["all"]) if i % nw == wid]
        for n in todo:
            f = OUT / "raw" / f"{n}.npz"
            if f.exists():
                continue
            if time.time() - T0 > TIME_BUDGET_S:
                log(f"w{wid} time budget out, stopping"); break
            try:
                o = r.generate(paths[n], mask=None, record=True)
                n_pre = o["n_pre"]
                ids = o["ids_all"][n_pre:].tolist()   # generate() returns prompt + new ids
                np.savez_compressed(f, pre_idx=o["pre_idx"], pre_w=o["pre_w"], dec_idx=o["dec_idx"], dec_w=o["dec_w"],
                                    ids=np.array(ids, np.int32), n_pre=n_pre)
                text = tok.decode(ids, skip_special_tokens=False)
                (OUT / "gens" / f"base-{n}.json").write_text(json.dumps(dict(
                    name=n, ids=ids, text=text, n_pre=n_pre, secs=o["secs"], n_dec_routed=int(o["dec_idx"].shape[0]),
                    hit_cap=bool(len(ids) >= CFG["max_new"] and ids[-1] != 1))))
                log(f"w{wid} base {n}: {len(ids)} new tokens, prefill {n_pre}, {o['secs']:.0f}s")
            except Exception as e:
                import traceback; traceback.print_exc()
                (OUT / "raw" / f"{n}.FAILED").write_text(repr(e))
    else:
        jobs = json.loads((OUT / "masks_index.json").read_text())["jobs"]     # list of dict(name, selector, k, mask_file)
        MK = np.load(OUT / "masks.npz")
        todo = [j for i, j in enumerate(jobs) if i % nw == wid]
        for j in todo:
            tag = f"{j['selector']}-k{j['k']}-{j['name']}"
            f = OUT / "gens" / f"mask-{tag}.json"
            if f.exists():
                continue
            if time.time() - T0 > TIME_BUDGET_S:
                log(f"w{wid} time budget out, stopping"); break
            try:
                o = r.generate(paths[j["name"]], mask=MK[j["key"]], record=False)
                base = json.loads((OUT / "gens" / f"base-{j['name']}.json").read_text())
                n_pre = base["n_pre"]
                ids = o["ids_all"][n_pre:].tolist()
                text = tok.decode(ids, skip_special_tokens=False)
                f.write_text(json.dumps(dict(name=j["name"], selector=j["selector"], k=j["k"], ids=ids, text=text, secs=o["secs"],
                                             hit_cap=bool(len(ids) >= CFG["max_new"] and ids[-1] != 1))))
                log(f"w{wid} {tag}: {len(ids)} new tokens, {o['secs']:.0f}s")
            except Exception as e:
                import traceback; traceback.print_exc()
                (OUT / "gens" / f"mask-{tag}.FAILED").write_text(repr(e))


# ---------------------------------------------------------------- orchestrator

def sh(cmd):
    log("$", cmd)
    subprocess.run(cmd, shell=True, check=True)


def run_workers(phase, ngpu):
    procs = []
    for w in range(ngpu):
        env = dict(os.environ, KEEP_PILOT=os.environ.get("KEEP_PILOT") or ("1" if "--pilot" in sys.argv else "0"), KEEP_REDUCED="1" if "--reduced" in sys.argv else os.environ.get("KEEP_REDUCED", "0"), CUDA_VISIBLE_DEVICES=str(w), KEEP_OUT=str(OUT), PYTHONUNBUFFERED="1")
        p = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--worker", str(w), str(ngpu), str(phase)], env=env,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

        def pump(p=p, w=w):
            for line in p.stdout:
                print(f"[gpu{w}] {line.rstrip()}", flush=True)
        t = threading.Thread(target=pump, daemon=True); t.start()
        procs.append((p, t))
    for p, t in procs:
        p.wait(); t.join()
        log("worker exit", p.returncode)


def load_base(names):
    out = []
    for n in names:
        f = OUT / "raw" / f"{n}.npz"
        if not f.exists():
            continue
        z = np.load(f)
        out.append((n, decode_stats(z["pre_idx"], z["pre_w"], z["dec_idx"], z["dec_w"])))
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True); TMP.mkdir(parents=True, exist_ok=True)
    import torch
    ngpu = torch.cuda.device_count()
    log("gpus:", ngpu, [torch.cuda.get_device_name(i) for i in range(ngpu)])
    if ngpu == 0:
        raise SystemExit("no GPU visible (Kaggle accounts need phone verification before a GPU is granted)")
    sh(f"{sys.executable} -m pip install -q 'transformers==4.46.3' 'tokenizers==0.20.3' einops addict easydict "
       "'huggingface_hub>=0.30' pyarrow 2>&1 | tail -3")
    items = build_images()
    train, test = split(items)
    meta = dict(items=items, train=train, test=test, all=[i[0] for i in items], cfg=CFG, ngpu=ngpu)
    (OUT / "meta.json").write_text(json.dumps(meta))
    # 512 px thumbnails of the padded inputs, for rendered-image similarity
    from PIL import Image, ImageOps
    (OUT / "inputs").mkdir(exist_ok=True)
    for n, g, p in items:
        im = Image.open(p)
        if im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info:
            rgba = im.convert("RGBA"); w = Image.new("RGB", rgba.size, (255, 255, 255)); w.paste(rgba, mask=rgba.getchannel("A")); im = w
        ImageOps.pad(im.convert("RGB"), (512, 512), method=Image.Resampling.BICUBIC, color=(127, 127, 127)).save(OUT / "inputs" / f"{n}.png")
    log(f"{len(items)} images, {len(train)} train, {len(test)} test")
    run_workers(1, ngpu)
    ok = [n for n in meta["all"] if (OUT / "raw" / f"{n}.npz").exists()]
    log(f"phase 1 done: {len(ok)}/{len(items)} images completed")
    tr = [n for n in train if n in ok]; te = [n for n in test if n in ok]
    stats = dict(load_base(tr + te))
    masks, info = fit_selectors([stats[n] for n in tr], [stats[n] for n in te], CFG["ks"])
    arrs, jobs = {}, []
    for i, n in enumerate(te):
        for k in CFG["ks"]:
            for s in SELECTORS:
                key = f"{s}_k{k}_{n}"
                arrs[key] = masks[s][k][i]
                jobs.append(dict(name=n, selector=s, k=k, key=key))
    np.savez_compressed(OUT / "masks.npz", **arrs)
    (OUT / "masks_index.json").write_text(json.dumps(dict(jobs=jobs, train=tr, test=te, fit=info)))
    log(f"fit done: lambda_c per layer {info['lambda_c']}; LOO R2 {[round(x, 3) for x in info['loo_r2']]}")
    run_workers(2, ngpu)
    done = len(list((OUT / "gens").glob("mask-*.json"))); fail = len(list((OUT / "gens").glob("mask-*.FAILED")))
    meta["gpu_seconds_wall"] = time.time() - T0
    (OUT / "meta.json").write_text(json.dumps(meta))
    log(f"phase 2 done: {done} masked generations, {fail} failed; wall {time.time() - T0:.0f}s on {ngpu} GPU(s)")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--worker":
        worker(int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]))
    else:
        main()
