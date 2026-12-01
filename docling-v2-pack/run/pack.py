"""Pack ibm-granite/granite-docling-v2-500m into manifest.json + weights.bin + vocab.json for the WebGPU engine.

    python3 run/pack.py --scheme "all=r63,tab=g32r7" --out out/packs/NAME
    python3 run/pack.py --scheme bf16 --out out/packs/full        # the exact bf16 weights

Matrices are stored in the engine's fused layout: vision q|k|v as one [2304, 768] matrix, decoder q|k|v as
[1536, 1024] and gate|up as [4096, 1024]; per-row quantization makes the fusion exact. The MTP heads are left out.

Records (offsets absolute, 4-byte aligned, all in weights.bin):
  matrix  {"fmt": "i8", "N", "K", "w": int8 [N, K], "s": float32 [N] (fp16 values), "b": float32 [N]?}
          {"fmt": "bf16", "N", "K", "w": bf16 [N, K] (as uint16), "b"?}
  table   {"fmt": "t4", "V", "H", "codes": uint8 [V, H/2] (low nibble = even column, code = value + 8),
           "scales": float16 [V, H/32]}   |  {"fmt": "i8", ...matrix}  |  {"fmt": "bf16", ...matrix}
  vector  {"offset", "length", "dtype": "float32" | "bfloat16", "dims"}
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

HF = Path("/home/user/hf")


class Packer:
    def __init__(self):
        self.parts, self.off = [], 0

    def add(self, arr: np.ndarray):
        a = np.ascontiguousarray(arr)
        pad = (-self.off) % 4
        if pad:
            self.parts.append(b"\0" * pad)
            self.off += pad
        rec = {"offset": self.off, "length": a.nbytes, "dims": list(a.shape), "dtype": str(a.dtype) if a.dtype != np.uint16 else "bfloat16"}
        self.parts.append(a.tobytes())
        self.off += a.nbytes
        return rec

    def write(self, path):
        with open(path, "wb") as f:
            f.writelines(self.parts)


def bf16_bits(t: torch.Tensor) -> np.ndarray:
    assert t.dtype == torch.bfloat16
    return t.contiguous().view(torch.int16).numpy().view(np.uint16)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scheme", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    spec = quant.parse(a.scheme)
    f = safe_open(HF / "model.safetensors", "pt")
    T = lambda k: f.get_tensor(k)
    P = Packer()
    vec = lambda k: P.add(T(k).float().numpy())

    def matrix(keys, part, bias_keys=None):
        w = torch.cat([T(k) for k in keys], 0)
        w = w.reshape(w.shape[0], -1)
        rec = {"N": int(w.shape[0]), "K": int(w.shape[1])}
        s = spec[part]
        if s == "bf16":
            rec["fmt"] = "bf16"
            rec["w"] = P.add(bf16_bits(w))
        else:
            m = re.fullmatch(r"r(\d+)", s)
            if not m:
                raise ValueError(f"matrix spec must be bf16 or r<L>, got {s}")
            _, _info, codes, scales = quant.quantize(w.float(), s)
            rec["fmt"] = "i8"
            rec["w"] = P.add(codes.to(torch.int8).numpy())
            rec["s"] = P.add(scales.reshape(-1).numpy().astype(np.float32))
        if bias_keys:
            rec["b"] = P.add(torch.cat([T(k) for k in bias_keys]).float().numpy())
        return rec

    def ln(prefix, bias=True):
        r = {"w": vec(prefix + ".weight")}
        if bias:
            r["b"] = vec(prefix + ".bias")
        return r

    cfg = json.loads((HF / "config.json").read_text())
    man = {"format": "docling-v2-pack/1", "model": "ibm-granite/granite-docling-v2-500m", "scheme": a.scheme,
           "config": cfg, "processor": json.loads((HF / "processor_config.json").read_text())}
    V = "model.vision_model."
    vis = {"patch": matrix([V + "embeddings.patch_embedding.weight"], "vis", [V + "embeddings.patch_embedding.bias"]),
           "pos": vec(V + "embeddings.position_embedding.weight"),
           "layers": [], "post": ln(V + "post_layernorm")}
    for i in range(cfg["vision_config"]["num_hidden_layers"]):
        L = V + f"encoder.layers.{i}."
        vis["layers"].append({
            "ln1": ln(L + "layer_norm1"), "ln2": ln(L + "layer_norm2"),
            "qkv": matrix([L + f"self_attn.{x}_proj.weight" for x in "qkv"], "vis", [L + f"self_attn.{x}_proj.bias" for x in "qkv"]),
            "o": matrix([L + "self_attn.out_proj.weight"], "vis", [L + "self_attn.out_proj.bias"]),
            "fc1": matrix([L + "mlp.fc1.weight"], "vis", [L + "mlp.fc1.bias"]),
            "fc2": matrix([L + "mlp.fc2.weight"], "vis", [L + "mlp.fc2.bias"]),
        })
    man["vision"] = vis
    C = V + "connector."
    con = {"ln_in": ln(C + "ln_in"), "ln_mid": ln(C + "ln_mid"), "ln_out": ln(C + "ln_out"),
           "fc2": matrix([C + "mlp_fc2.weight"], "con")}
    for path in ("coarse", "fine"):
        p = C + path + "."
        con[path] = {"proj": matrix([p + "projection.weight"], "con"), "mergers": [
            {"ln": ln(p + f"deepstack_mergers.{j}.layer_norm"),
             "l1": matrix([p + f"deepstack_mergers.{j}.linear_1.weight"], "con", [p + f"deepstack_mergers.{j}.linear_1.bias"]),
             "l2": matrix([p + f"deepstack_mergers.{j}.linear_2.weight"], "con", [p + f"deepstack_mergers.{j}.linear_2.bias"])}
            for j in range(3)]}
    man["connector"] = con
    R = "model.density_router."
    man["router"] = {k: vec(R + k) for k in ("att.weight", "att.bias", "norm.weight", "norm.bias",
                                              "fc1.weight", "fc1.bias", "fc2.weight", "fc2.bias")}
    D = "model.text_model."
    dec = {"layers": [], "norm": vec(D + "norm.weight")}
    for i in range(cfg["text_config"]["num_hidden_layers"]):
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
        c = (codes.to(torch.int16) + 8).to(torch.uint8).numpy().reshape(tab.shape[0], -1)
        nib = (c[:, 0::2] | (c[:, 1::2] << 4)).astype(np.uint8)
        dec["table"] = {"fmt": "t4", "V": tab.shape[0], "H": tab.shape[1], "codes": P.add(nib),
                        "scales": P.add(scales.reshape(tab.shape[0], -1).numpy().astype(np.float16))}
    elif re.fullmatch(r"r\d+", ts):
        _, _info, codes, scales = quant.quantize(tab.float(), ts)
        dec["table"] = {"fmt": "i8", "V": tab.shape[0], "H": tab.shape[1], "N": tab.shape[0], "K": tab.shape[1],
                        "w": P.add(codes.to(torch.int8).numpy()), "s": P.add(scales.reshape(-1).numpy().astype(np.float32))}
    else:
        raise ValueError(f"table spec {ts}")
    man["decoder"] = dec
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    P.write(out / "weights.bin")
    man["bytes"] = P.off
    (out / "manifest.json").write_text(json.dumps(man))
    print(f"{out}: weights.bin {P.off / 1e6:.1f} MB")


main()
