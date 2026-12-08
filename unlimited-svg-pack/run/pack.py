"""Pack baidu/Unlimited-SVG into manifest.json + weights.bin for the WebGPU engine.

    /home/user/venvs/usvg/bin/python run/pack.py --scheme all=g32r7 --out out/packs/q4      # parity + default
    /home/user/venvs/usvg/bin/python run/pack.py --scheme all=r127  --out out/packs/int8    # fallback
    /home/user/venvs/usvg/bin/python run/shard.py out/packs/q4                              # then cut gzip shards
    /home/user/venvs/usvg/bin/python run/pack.py --set-prompt prompt.json --out out/packs/q4   # merge manifest.prompt

Reads the checkpoint one tensor at a time (safe_open), quantizes only through run/quant.py's codes() (in row chunks,
which is exact because every scale covers a group inside one row), and streams the arrays into weights.bin, so peak
RAM stays near 1-4 GB (the biggest single tensors are the 129,280 x 1,280 token table and head).

Record formats (paddleocr-vl-pack's; every array is 4-byte aligned in weights.bin; descriptors are
{"offset", "length", "dims", "dtype"}):
  matrix  {"fmt": "i8",   "part", "N", "K", "w": int8 [N, K], "s": float32 [N] (fp16 values), "b"?: float32 [N]}
          {"fmt": "q4",   "part", "N", "K", "G", "w": uint8 [N, K/2] (low nibble = even column, code + 8),
                          "s": float16 [N, K/G], "b"?: float32 [N]}
          {"fmt": "bf16", "part", "N", "K", "w": bf16 bits as uint16 [N, K], "b"?}
  vector  a bare descriptor, float32 holding the checkpoint's bf16 values (norms, router, positions, rel_pos, ...)
Dequantized weight = code * scale in float32 (quant.dequant); the engine computes exactly that.

manifest.json: {"format": "unlimited-svg-pack/1", "scheme", "config", "prompt", "bos", "eos", "bytes", "parts",
"tensors": {name: record}, "shards"?: added by run/shard.py}. "prompt" is null until `--set-prompt FILE` merges the
prompt ids for "<image> SVG:" (infer() with crop_mode=False: bos, then q*(q+1)+1 image positions, then " SVG:"), meant as
{"text", "bos", "image_token_id", "sizes": {"2048": {"q": 32, "ids": [...], "image_start": 1, "image_len": 1057},
"512": {"q": 8, ..., "image_len": 73}}}. `tensors` is in file order. A pack.js "leaf" is a vector
or one array of a matrix record, addressed as "<record>.w" / ".s" / ".b".

Record names (checkpoint names; a matrix record drops ".weight" and carries its bias as "b"; a conv [Cout, Cin, kh, kw]
is the matrix [Cout, Cin*kh*kw] in PyTorch's flatten order):
  SAM     model.sam_model.patch_embed.proj (conv 16x16 s16, bias), .pos_embed [1,64,64,768] (vector),
          .blocks.N.{norm1,norm2}.{weight,bias} (vectors), .blocks.N.attn.{qkv,proj} / .mlp.{lin1,lin2} (matrices with
          bias), .blocks.N.attn.rel_pos_{h,w} (vectors), .neck.{0,2} / .net_2 / .net_3 (convs, no bias),
          .neck.{1,3}.{weight,bias} (LayerNorm2d vectors)
  CLIP    model.vision_model.embeddings.{class_embedding, position_embedding.weight}, .pre_layrnorm.{weight,bias},
          .transformer.layers.N.{layer_norm1,layer_norm2}.{weight,bias} (vectors),
          .transformer.layers.N.self_attn.{qkv_proj,out_proj} / .mlp.{fc1,fc2} (matrices with bias).
          embeddings.patch_embedding.weight is left out: the model always passes SAM's features in its place.
  proj    model.projector.layers (matrix [1280, 2048] with bias); model.image_newline, model.view_seperator (vectors)
  decoder model.embed_tokens (matrix [129280, 1280], part tab), lm_head (matrix, part head), model.norm.weight,
          model.layers.N.{input_layernorm,post_attention_layernorm}.weight,
          model.layers.N.self_attn.qkv_proj  (q|k|v fused, [3840, 1280]), .o_proj,
          model.layers.0.mlp.gate_up_proj ([13696, 1280]: gate rows then up rows), .down_proj,
          model.layers.N.mlp.gate.weight (router [64, 1280], vector, N = 1..11),
          model.layers.N.mlp.shared_experts.gate_up_proj ([3584, 1280]), .down_proj,
          model.layers.N.mlp.experts.gate_up_proj (ONE record, N = 64*1792 rows: expert e owns rows e*1792 ..
          e*1792+1791, its gate rows (896) then its up rows (896)), .experts.down_proj (ONE record, N = 64*1280, K = 896;
          expert e owns rows e*1280 ..)
"""
import argparse
import json
import os
import re
import sys
from pathlib import Path

import numpy as np
import torch
from safetensors import safe_open

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import quant  # noqa: E402

SRC = Path(os.environ.get("USVG_MODEL") or HERE.parents[2] / "models" / "usvg")
CKPT = "model-00001-of-000001.safetensors"
FORMAT = "unlimited-svg-pack/1"
CHUNK = 16 * 1024 * 1024        # weights per quantization call
OMITTED = {"model.vision_model.embeddings.patch_embedding.weight":
           "unused: modeling_unlimitedsvg always passes SAM's features as CLIP's patch_embeds"}
ITEM = {"int8": 1, "uint8": 1, "float16": 2, "bfloat16": 2, "float32": 4}


class Packer:
    """Streams arrays into weights.bin, each starting on a 4-byte boundary."""

    def __init__(self, path):
        self.f = open(path, "wb")
        self.off = 0
        self._open = None

    def begin(self, dtype, dims):
        pad = (-self.off) % 4
        if pad:
            self.f.write(b"\0" * pad)
            self.off += pad
        n = ITEM[dtype] * int(np.prod(dims))
        self._open = ({"offset": self.off, "length": n, "dims": [int(d) for d in dims], "dtype": dtype}, n)
        return self._open[0]

    def write(self, arr):
        a = np.ascontiguousarray(arr).reshape(-1).view(np.uint8)
        self.f.write(a)
        self.off += a.nbytes

    def end(self):
        rec, n = self._open
        if self.off != rec["offset"] + n:
            raise RuntimeError(f"array wrote {self.off - rec['offset']} bytes, expected {n}")
        self._open = None
        return rec

    def add(self, arr, dtype=None):
        a = np.ascontiguousarray(arr)
        self.begin(dtype or str(a.dtype), a.shape)
        self.write(a)
        return self.end()

    def close(self):
        self.f.close()


def bf16_bits(t: torch.Tensor) -> np.ndarray:
    return t.to(torch.bfloat16).contiguous().view(torch.int16).numpy().view(np.uint16)


def rechunk(blocks, K):
    """Re-cut an iterator of float32 [n_i, K] row blocks into chunks of about CHUNK weights."""
    rows = max(1, CHUNK // K)
    pend, n = [], 0
    for b in blocks:
        i = 0
        while i < b.shape[0]:
            take = min(rows - n, b.shape[0] - i)
            pend.append(b[i:i + take])
            n += take
            i += take
            if n >= rows:
                yield torch.cat(pend) if len(pend) > 1 else pend[0]
                pend, n = [], 0
    if pend:
        yield torch.cat(pend) if len(pend) > 1 else pend[0]


class Builder:
    def __init__(self, f, P, scheme, only):
        self.f, self.P = f, P
        self.spec = quant.parse(scheme)
        self.only = re.compile(only) if only else None
        self.tensors, self.parts, self.used = {}, {}, set()

    def want(self, name):
        return self.only is None or bool(self.only.search(name))

    def shape(self, key):
        return self.f.get_slice(key).get_shape()

    def acct(self, part, params, nbytes):
        d = self.parts.setdefault(part, {"params": 0, "bytes": 0, "records": 0})
        d["params"] += params
        d["bytes"] += nbytes
        d["records"] += 1

    def vec(self, key):
        self.used.add(key)
        if not self.want(key):
            return
        t = self.f.get_tensor(key)
        rec = self.P.add(t.float().numpy())
        self.tensors[key] = rec
        self.acct("exact", t.numel(), rec["length"])

    def matrix(self, name, keys, part=None, bias=None, extra=None):
        """One record from the row-wise concatenation of checkpoint tensors `keys` (each flattened to [rows, -1])."""
        self.used.update(keys)
        if bias:
            self.used.add(bias)
        if not self.want(name):
            return
        shapes = [self.shape(k) for k in keys]
        N, K = sum(s[0] for s in shapes), int(np.prod(shapes[0][1:]))
        assert all(int(np.prod(s[1:])) == K for s in shapes), (name, shapes)
        part = part or quant.part_of(keys[0])
        blocks = (self.f.get_tensor(k).reshape(s[0], -1).float() for k, s in zip(keys, shapes))
        self.emit(name, blocks, N, K, part, bias, extra)

    def experts(self, L, E, kind):
        """The stacked routed experts of layer L: kind 'gate_up' (gate rows then up rows per expert) or 'down'."""
        base = f"model.layers.{L}.mlp.experts."
        projs = ("gate", "up") if kind == "gate_up" else ("down",)
        keys = [f"{base}{e}.{p}_proj.weight" for e in range(E) for p in projs]
        name = f"{base}{kind}_proj"
        self.used.update(keys)
        if not self.want(name):
            return
        rows = sum(self.shape(f"{base}0.{p}_proj.weight")[0] for p in projs)
        K = self.shape(f"{base}0.{projs[0]}_proj.weight")[1]
        blocks = (torch.cat([self.f.get_tensor(f"{base}{e}.{p}_proj.weight") for p in projs]).float() for e in range(E))
        extra = {"experts": E, "rows_per_expert": rows}
        if kind == "gate_up":
            extra["inter"] = rows // 2
        self.emit(name, blocks, E * rows, K, "exp", None, extra)

    def emit(self, name, blocks, N, K, part, bias, extra):
        P, spec = self.P, self.spec[part]
        rec = {"fmt": None, "part": part, "N": N, "K": K}
        nbytes = 0
        if spec == "bf16":
            rec["fmt"] = "bf16"
            rec["w"] = P.begin("bfloat16", [N, K])
            for blk in rechunk(blocks, K):
                P.write(bf16_bits(blk))
            P.end()
        elif (m := re.fullmatch(r"r(\d+)", spec)):
            if not 1 <= int(m[1]) <= 127:
                raise ValueError(f"int8 codes need r1..r127, got {spec}")
            rec["fmt"] = "i8"
            rec["w"] = P.begin("int8", [N, K])
            scales = []
            for blk in rechunk(blocks, K):
                c, s, Kc, _ = quant.codes(blk, spec)
                assert Kc == K and tuple(c.shape) == (blk.shape[0], K), (name, c.shape, Kc, K)
                P.write(c.numpy())
                scales.append(s.reshape(-1).numpy().astype(np.float32))
            P.end()
            rec["s"] = P.add(np.concatenate(scales))
        elif (m := re.fullmatch(r"g(\d+)r7", spec)):
            G = int(m[1])
            if K % G or K % 2:
                raise ValueError(f"{name}: K={K} must be a multiple of G={G} and even (q4 groups never straddle rows)")
            rec["fmt"], rec["G"] = "q4", G
            rec["w"] = P.begin("uint8", [N, K // 2])
            scales = []
            for blk in rechunk(blocks, K):
                c, s, Kc, _ = quant.codes(blk, spec)
                assert Kc == K and tuple(c.shape) == (blk.shape[0], K) and tuple(s.shape) == (blk.shape[0], K // G)
                u = (c.to(torch.int16) + 8).to(torch.uint8).numpy()
                assert u.min() >= 1 and u.max() <= 15
                P.write((u[:, 0::2] | (u[:, 1::2] << 4)).astype(np.uint8))
                scales.append(s.numpy().astype(np.float16))
            P.end()
            rec["s"] = P.add(np.concatenate(scales))
        else:
            raise ValueError(f"{name}: matrix spec must be bf16, r<L> or g<G>r7, got {spec!r}")
        if bias:
            rec["b"] = P.add(self.f.get_tensor(bias).float().numpy())
        if extra:
            rec.update(extra)
        for k in ("w", "s", "b"):
            if k in rec:
                nbytes += rec[k]["length"]
        self.tensors[name] = rec
        self.acct(part, N * K, nbytes)


def model_config(hf):
    lc, vc = hf["language_config"], hf["vision_config"]["width"]
    sam, clip = vc["sam_vit_b"], vc["clip-l-14-224"]
    return {
        "vocab": hf["language_config"]["vocab_size"], "bos": hf["bos_token_id"], "eos": hf["eos_token_id"],
        "image_token_id": 128815,   # infer(): image_token_id
        "sam": {"img_size": hf["vision_config"]["image_size"], "patch": 16, "width": sam["width"], "layers": sam["layers"],
                "heads": sam["heads"], "mlp": 4 * sam["width"], "window": 14, "global_attn": sam["global_attn_indexes"],
                "rel_pos": True, "ln_eps": 1e-6, "act": "gelu", "pos_grid": 64, "neck": 256,
                "down": sam["downsample_channels"], "out": sam["downsample_channels"][-1]},
        "clip": {"layers": clip["layers"], "width": clip["width"], "heads": clip["heads"], "mlp": 4096,
                 "patch": clip["patch_size"], "image_size": clip["image_size"], "pos_tokens": 257,
                 "ln_eps": 1e-5, "pre_ln_eps": 1e-5, "act": "quick_gelu"},
        "projector": {"in": hf["projector_config"]["input_dim"], "out": hf["projector_config"]["n_embed"],
                      "input": "concat(clip tokens without class, sam tokens) on the channel axis"},
        "decoder": {"layers": lc["num_hidden_layers"], "hidden": lc["hidden_size"], "heads": lc["num_attention_heads"],
                    "head_dim": lc["hidden_size"] // lc["num_attention_heads"], "dense_layers": lc["first_k_dense_replace"],
                    "dense_ffn": lc["intermediate_size"], "experts": lc["n_routed_experts"], "top_k": lc["num_experts_per_tok"],
                    "expert_ffn": lc["moe_intermediate_size"], "shared": lc["n_shared_experts"],
                    "shared_ffn": lc["n_shared_experts"] * lc["moe_intermediate_size"], "max_pos": lc["max_position_embeddings"],
                    # not in config.json: DeepseekV2Config's defaults, which the model uses
                    "rms_eps": 1e-6, "rope_theta": 10000.0, "rope_scaling": None, "scoring": "softmax",
                    "norm_topk_prob": False, "routed_scaling": 1.0, "act": "silu"},
    }


def build(a):
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    hf = json.loads((SRC / "config.json").read_text())
    cfg = model_config(hf)
    f = safe_open(SRC / CKPT, "pt")
    P = Packer(out / "weights.bin")
    B = Builder(f, P, a.scheme, a.only)
    sam, clip, dec = cfg["sam"], cfg["clip"], cfg["decoder"]
    S = "model.sam_model."
    B.matrix(S + "patch_embed.proj", [S + "patch_embed.proj.weight"], bias=S + "patch_embed.proj.bias",
             extra={"shape": [sam["width"], 3, 16, 16]})
    B.vec(S + "pos_embed")
    for i in range(sam["layers"]):
        L = S + f"blocks.{i}."
        B.vec(L + "norm1.weight"); B.vec(L + "norm1.bias")
        B.matrix(L + "attn.qkv", [L + "attn.qkv.weight"], bias=L + "attn.qkv.bias")
        B.vec(L + "attn.rel_pos_h"); B.vec(L + "attn.rel_pos_w")
        B.matrix(L + "attn.proj", [L + "attn.proj.weight"], bias=L + "attn.proj.bias")
        B.vec(L + "norm2.weight"); B.vec(L + "norm2.bias")
        B.matrix(L + "mlp.lin1", [L + "mlp.lin1.weight"], bias=L + "mlp.lin1.bias")
        B.matrix(L + "mlp.lin2", [L + "mlp.lin2.weight"], bias=L + "mlp.lin2.bias")
    for conv in ("neck.0", "neck.2", "net_2", "net_3"):
        w = S + conv + ".weight"
        B.matrix(S + conv, [w], extra={"shape": list(f.get_slice(w).get_shape())})
        if conv == "neck.0":
            B.vec(S + "neck.1.weight"); B.vec(S + "neck.1.bias")
        if conv == "neck.2":
            B.vec(S + "neck.3.weight"); B.vec(S + "neck.3.bias")
    V = "model.vision_model."
    B.vec(V + "embeddings.class_embedding"); B.vec(V + "embeddings.position_embedding.weight")
    B.vec(V + "pre_layrnorm.weight"); B.vec(V + "pre_layrnorm.bias")
    for i in range(clip["layers"]):
        L = V + f"transformer.layers.{i}."
        B.vec(L + "layer_norm1.weight"); B.vec(L + "layer_norm1.bias")
        B.matrix(L + "self_attn.qkv_proj", [L + "self_attn.qkv_proj.weight"], bias=L + "self_attn.qkv_proj.bias")
        B.matrix(L + "self_attn.out_proj", [L + "self_attn.out_proj.weight"], bias=L + "self_attn.out_proj.bias")
        B.vec(L + "layer_norm2.weight"); B.vec(L + "layer_norm2.bias")
        B.matrix(L + "mlp.fc1", [L + "mlp.fc1.weight"], bias=L + "mlp.fc1.bias")
        B.matrix(L + "mlp.fc2", [L + "mlp.fc2.weight"], bias=L + "mlp.fc2.bias")
    B.used.add(V + "embeddings.patch_embedding.weight")
    B.matrix("model.projector.layers", ["model.projector.layers.weight"], bias="model.projector.layers.bias")
    B.vec("model.image_newline"); B.vec("model.view_seperator")
    B.matrix("model.embed_tokens", ["model.embed_tokens.weight"])
    D = "model."
    for i in range(dec["layers"]):
        L = D + f"layers.{i}."
        B.vec(L + "input_layernorm.weight")
        B.matrix(L + "self_attn.qkv_proj", [L + f"self_attn.{x}_proj.weight" for x in "qkv"], part="attn",
                 extra={"fused": ["q_proj", "k_proj", "v_proj"]})
        B.matrix(L + "self_attn.o_proj", [L + "self_attn.o_proj.weight"])
        B.vec(L + "post_attention_layernorm.weight")
        if i < dec["dense_layers"]:
            B.matrix(L + "mlp.gate_up_proj", [L + "mlp.gate_proj.weight", L + "mlp.up_proj.weight"], part="dense",
                     extra={"fused": ["gate_proj", "up_proj"]})
            B.matrix(L + "mlp.down_proj", [L + "mlp.down_proj.weight"])
            continue
        B.vec(L + "mlp.gate.weight")
        B.matrix(L + "mlp.shared_experts.gate_up_proj",
                 [L + "mlp.shared_experts.gate_proj.weight", L + "mlp.shared_experts.up_proj.weight"], part="shared",
                 extra={"fused": ["gate_proj", "up_proj"]})
        B.matrix(L + "mlp.shared_experts.down_proj", [L + "mlp.shared_experts.down_proj.weight"])
        B.experts(i, dec["experts"], "gate_up")
        B.experts(i, dec["experts"], "down")
        print(f"layer {i}: {P.off / 1e6:.0f} MB", flush=True)
    B.vec("model.norm.weight")
    B.matrix("lm_head", ["lm_head.weight"])
    P.close()
    allkeys = set(f.keys())
    if a.only is None:
        missing, extra = allkeys - B.used - set(OMITTED), B.used - allkeys
        if missing or extra:
            sys.exit(f"checkpoint coverage: unpacked {sorted(missing)[:5]} ({len(missing)}), unknown {sorted(extra)[:5]}")
    man = {"format": FORMAT, "model": "baidu/Unlimited-SVG", "scheme": a.scheme, "name": out.name, "config": cfg,
           "hf_config": hf, "prompt": None, "bos": cfg["bos"], "eos": cfg["eos"], "bytes": P.off,
           "omitted": OMITTED, "parts": B.parts, "tensors": B.tensors}
    if a.only:
        man["partial"] = a.only
    (out / "manifest.json").write_text(json.dumps(man, separators=(",", ":")))
    print(f"{out}: weights.bin {P.off / 1e6:.1f} MB, {len(B.tensors)} records")
    for p, d in sorted(B.parts.items(), key=lambda kv: -kv[1]["bytes"]):
        print(f"  {p:7s} {d['bytes'] / 1e6:9.1f} MB  {d['params'] / 1e6:8.1f} M params  {d['records']} records")


def set_prompt(a):
    path = Path(a.out) / "manifest.json"
    man = json.loads(path.read_text())
    man["prompt"] = json.loads(Path(a.set_prompt).read_text())
    path.write_text(json.dumps(man, separators=(",", ":")))
    print(f"{path}: prompt set")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scheme", help="quant.py scheme, e.g. all=g32r7 (q4) or all=r127 (int8)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--only", help="regex on record names: build a partial pack (debugging; manifest gets 'partial')")
    ap.add_argument("--set-prompt", help="JSON file to store as manifest.prompt in an existing pack (no weights touched)")
    a = ap.parse_args()
    if a.set_prompt:
        return set_prompt(a)
    if not a.scheme:
        ap.error("--scheme is required")
    build(a)


if __name__ == "__main__":
    main()
