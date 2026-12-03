"""Pack PaddlePaddle/PaddleOCR-VL-1.8 into manifest.json + weights.bin + vocab.json for the WebGPU engine.

    python3 run/pack.py --scheme bf16 --out out/packs/full            # IBM-style exact weights (bf16)
    python3 run/pack.py --scheme "all=r127" --out out/packs/int8
    python3 run/pack.py --scheme "all=r127,dec=g32r7,head=g32r7,tab=g32r7" --out out/packs/NAME

Matrices are stored in the engine's fused layout: vision q|k|v as one [3456, 1152] matrix, decoder q|k|v as
[2560, 1024] and gate|up as [6144, 1024]; per-row (or per-group) scales make the fusion exact. The vision MLP is
padded from 4,304 to 4,352 hidden units (zero rows in fc1, zero columns in fc2) so every matrix is a whole number of
64-row tiles, and the patch embedding from K = 588 to 592. The unused vision head and packing position table are
left out.

Records (offsets absolute, 4-byte aligned, all in weights.bin):
  matrix  {"fmt": "i8", "N", "K", "w": int8 [N, K], "s": float32 [N] (fp16 values), "b": float32 [N]?}
          {"fmt": "q4", "N", "K", "G", "w": uint8 [N, K/2] (low nibble = even column, code = value + 8),
           "s": float16 [N, K/G], "b"?}
          {"fmt": "bf16", "N", "K", "w": bf16 [N, K] (as uint16), "b"?}
  table   {"fmt": "t4", "V", "H", "codes": uint8 [V, H/2], "scales": float16 [V, H/32]} | {"fmt": "i8"|"bf16", ...matrix}
  vector  {"offset", "length", "dtype": "float32", "dims"}
"""
import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np
import torch
from safetensors import safe_open

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import quant

HF = HERE.parent / "out" / "hf" / "vl18"


class Packer:
    def __init__(self):
        self.parts, self.off = [], 0

    def add(self, arr: np.ndarray):
        a = np.ascontiguousarray(arr)
        pad = (-self.off) % 4
        if pad:
            self.parts.append(b"\0" * pad)
            self.off += pad
        dt = {np.dtype(np.uint16): "bfloat16"}.get(a.dtype, str(a.dtype))
        rec = {"offset": self.off, "length": a.nbytes, "dims": list(a.shape), "dtype": dt}
        self.parts.append(a.tobytes())
        self.off += a.nbytes
        return rec

    def write(self, path):
        with open(path, "wb") as f:
            f.writelines(self.parts)


def bf16_bits(t: torch.Tensor) -> np.ndarray:
    return t.to(torch.bfloat16).contiguous().view(torch.int16).numpy().view(np.uint16)


def vocab_json():
    tok = json.loads((HF / "tokenizer.json").read_text())
    pieces = {v: k for k, v in tok["model"]["vocab"].items()}
    for t in tok["added_tokens"]:
        pieces[t["id"]] = t["content"]
    special = sorted(t["id"] for t in tok["added_tokens"] if t.get("special"))
    n = max(pieces) + 1
    return {"pieces": [pieces.get(i, "") for i in range(n)], "special": special}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scheme", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    spec = quant.parse(a.scheme)
    f = safe_open(HF / "model.safetensors", "pt")
    T = lambda k: f.get_tensor(k)
    P = Packer()
    vec = lambda t: P.add((T(t) if isinstance(t, str) else t).float().numpy())

    def matrix(keys, part, bias_keys=None, pad_n=0, pad_k=0, force=None):
        w = torch.cat([T(k) if isinstance(k, str) else k for k in keys], 0).float()
        w = w.reshape(w.shape[0], -1)
        b = torch.cat([T(k).float() for k in bias_keys]) if bias_keys else None
        if pad_n or pad_k:
            w = torch.nn.functional.pad(w, (0, pad_k, 0, pad_n))
            if b is not None:
                b = torch.nn.functional.pad(b, (0, pad_n))
        rec = {"N": int(w.shape[0]), "K": int(w.shape[1])}
        s = force or spec[part]
        if s in ("bf16", "f16"):
            rec["fmt"] = "bf16"
            rec["w"] = P.add(bf16_bits(w))
        elif re.fullmatch(r"r(\d+)", s):
            _, _info, codes, scales = quant.quantize(w, s)
            rec["fmt"] = "i8"
            rec["w"] = P.add(codes.to(torch.int8).numpy())
            rec["s"] = P.add(scales.reshape(-1).numpy().astype(np.float32))
        elif (m := re.fullmatch(r"g(\d+)r7", s)):
            G = int(m[1])
            if w.shape[1] % G:
                raise ValueError(f"K={w.shape[1]} is not a multiple of G={G}")
            _, _info, codes, scales = quant.quantize(w, s)
            c = (codes.to(torch.int16) + 8).to(torch.uint8).numpy()
            rec["fmt"] = "q4"
            rec["G"] = G
            rec["w"] = P.add((c[:, 0::2] | (c[:, 1::2] << 4)).astype(np.uint8))
            rec["s"] = P.add(scales.numpy().astype(np.float16))
        else:
            raise ValueError(f"matrix spec must be bf16, r<L> or g<G>r7, got {s}")
        if b is not None:
            rec["b"] = P.add(b.numpy().astype(np.float32))
        return rec

    def ln(prefix, bias=True):
        r = {"w": vec(prefix + ".weight")}
        if bias:
            r["b"] = vec(prefix + ".bias")
        return r

    cfg = json.loads((HF / "config.json").read_text())
    vc, tc = cfg["vision_config"], cfg
    I = vc["intermediate_size"]
    Ip = -(-I // 64) * 64
    man = {"format": "paddleocr-vl-pack/1", "model": "PaddlePaddle/PaddleOCR-VL-1.8", "scheme": a.scheme, "config": cfg,
           "preprocessor": json.loads((HF / "preprocessor_config.json").read_text()), "vision_mlp": Ip}
    V = "visual.vision_model."
    patch = T(V + "embeddings.patch_embedding.weight").reshape(vc["hidden_size"], -1)
    Kp = -(-patch.shape[1] // 16) * 16
    vis = {"patch": matrix([patch], "vis", [V + "embeddings.patch_embedding.bias"], pad_k=Kp - patch.shape[1], force="bf16"),
           "pos": vec(V + "embeddings.position_embedding.weight"), "layers": [], "post": ln(V + "post_layernorm")}
    for i in range(vc["num_hidden_layers"]):
        L = V + f"encoder.layers.{i}."
        vis["layers"].append({
            "ln1": ln(L + "layer_norm1"), "ln2": ln(L + "layer_norm2"),
            "qkv": matrix([L + f"self_attn.{x}_proj.weight" for x in "qkv"], "vis", [L + f"self_attn.{x}_proj.bias" for x in "qkv"]),
            "o": matrix([L + "self_attn.out_proj.weight"], "vis", [L + "self_attn.out_proj.bias"]),
            "fc1": matrix([L + "mlp.fc1.weight"], "vis", [L + "mlp.fc1.bias"], pad_n=Ip - I),
            "fc2": matrix([L + "mlp.fc2.weight"], "vis", [L + "mlp.fc2.bias"], pad_k=Ip - I),
        })
    man["vision"] = vis
    R = "mlp_AR."
    man["projector"] = {"ln": ln(R + "pre_norm"), "l1": matrix([R + "linear_1.weight"], "prj", [R + "linear_1.bias"]),
                        "l2": matrix([R + "linear_2.weight"], "prj", [R + "linear_2.bias"])}
    D = "model."
    dec = {"layers": [], "norm": vec(D + "norm.weight")}
    for i in range(tc["num_hidden_layers"]):
        L = D + f"layers.{i}."
        dec["layers"].append({
            "ln1": vec(L + "input_layernorm.weight"), "ln2": vec(L + "post_attention_layernorm.weight"),
            "qkv": matrix([L + f"self_attn.{x}_proj.weight" for x in "qkv"], "dec"),
            "o": matrix([L + "self_attn.o_proj.weight"], "dec"),
            "gu": matrix([L + "mlp.gate_proj.weight", L + "mlp.up_proj.weight"], "dec"),
            "down": matrix([L + "mlp.down_proj.weight"], "dec"),
        })
    tab = T(D + "embed_tokens.weight")
    ts = spec["tab"]
    if ts == "bf16":
        dec["table"] = {"fmt": "bf16", "V": tab.shape[0], "H": tab.shape[1], "w": P.add(bf16_bits(tab))}
    elif ts == "g32r7":
        _, _info, codes, scales = quant.quantize(tab.float(), "g32r7")
        c = (codes.to(torch.int16) + 8).to(torch.uint8).numpy()
        dec["table"] = {"fmt": "t4", "V": tab.shape[0], "H": tab.shape[1], "codes": P.add((c[:, 0::2] | (c[:, 1::2] << 4)).astype(np.uint8)),
                        "scales": P.add(scales.numpy().astype(np.float16))}
    elif re.fullmatch(r"r\d+", ts):
        _, _info, codes, scales = quant.quantize(tab.float(), ts)
        dec["table"] = {"fmt": "i8", "V": tab.shape[0], "H": tab.shape[1],
                        "w": P.add(codes.to(torch.int8).numpy()), "s": P.add(scales.reshape(-1).numpy().astype(np.float32))}
    else:
        raise ValueError(f"table spec {ts}")
    dec["head"] = matrix(["lm_head.weight"], "head")
    man["decoder"] = dec
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    P.write(out / "weights.bin")
    man["bytes"] = P.off
    (out / "manifest.json").write_text(json.dumps(man))
    (out / "vocab.json").write_text(json.dumps(vocab_json(), ensure_ascii=False))
    print(f"{out}: weights.bin {P.off / 1e6:.1f} MB")


main()
