"""Pack Cohere Transcribe 2 Nano into weights.bin + manifest.json (+ the two tokenizers) for the browser engine.

    python3 run/pack.py --scheme all=r63 --out packs/nano-r63

Scheme grammar and arithmetic are quant.py's (parts tab, sub, enc.attn, enc.ff, enc.conv, proj, dec.self,
dec.cross, dec.ff, ctc; specs r<L>, g<G>r<L>, optional m, f16, f32). The WGSL engine reads r<L> parts (int8
codes, one fp16 scale per output row, any L up to 127) and g<G>r<L> parts with L <= 7 and G a multiple of 32
that divides K (4-bit codes, one fp16 scale per group); the other specs pack for ref.py.

manifest.json: {"format": "cohere-transcribe-pack/1", "scheme", "specs", "dims", "generation", "features",
"ctc", "weights"}. `weights` mirrors ref.tree_from_state_dict; every leaf is a record
{"offset", "length", "dims", "dtype"} into weights.bin (4-byte aligned) or a matrix:
  "fmt": "i8"     {"q": int8 [rows, K] (one row per output), "s": float16 [rows] (or [rows, ceil(K / G)] with
            "group": G), "K", "N", "rows", "b": float16 [rows] or absent}; rows = N padded to a multiple of 32
            with zero rows (only the CTC head needs it), so a tiled kernel can write whole tiles. Packs written
            before "fmt" existed are all i8.
  "fmt": "nib4"   g<G>r<L> with L <= 7: {"q": uint8 [rows, K8 / 2], "s": float16 [rows, ceil(K / G)], "group": G,
            ...}. Two codes per byte, each a 4-bit two's complement nibble (code & 15, so -7..7), the code of
            the even input index in the low nibble: code[k] = sext4((q[k >> 1] >> (4 * (k & 1))) & 15). A row
            is K8 = K rounded up to a multiple of 8 codes (zero codes after K), so it fills whole little-endian
            32-bit words, 8 codes each from the low bits up. Weight [n, k] = code * s[n, k // G]; when G does
            not divide K the last scale covers the K % G tail. The manifest repeats this under "formats".
  f16|f32  {"f16" | "f32": [N, K], "K", "N", "b"}
Everything else is fp16 (norm weights, biases, the subsampler's convolutions as [out, k...]), except each
conv module's depthwise convolution: its BatchNorm (running statistics, eps 1e-5) is folded into the weight
and bias, computed in float64 from the fp16 values and stored as float32 ("w32", "b32"), so the pack decodes
to what quant.apply_scheme leaves in the transformers model. Rotary tables are not stored.
"""
from __future__ import annotations

import argparse
import gzip
import json
import shutil
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import quant  # noqa: E402
import ref  # noqa: E402

MODEL = "CohereLabs/cohere-transcribe-2.0-nano"
TILE = 32


class Packer:
    def __init__(self, path):
        self.f, self.off = open(path, "wb"), 0

    def add(self, arr, dtype):
        a = np.ascontiguousarray(np.asarray(arr).astype(dtype))
        pad = (-self.off) % 4
        if pad:
            self.f.write(b"\0" * pad)
            self.off += pad
        rec = {"offset": self.off, "length": a.nbytes, "dims": list(a.shape), "dtype": str(a.dtype)}
        self.f.write(a.tobytes())
        self.off += a.nbytes
        return rec

    def close(self):
        self.f.close()
        return self.off


FORMATS = {
    "i8": "q: int8 [rows, K], one code per byte; weight[n, k] = q[n, k] * s[n] (or s[n, k // group])",
    "nib4": "q: uint8 [rows, K8 / 2], K8 = K rounded up to a multiple of 8; two 4-bit two's complement codes per "
            "byte, even k in the low nibble: code = sext4((q[n, k >> 1] >> (4 * (k & 1))) & 15); "
            "weight[n, k] = code * s[n, k // group]",
}


def nibbles(codes: np.ndarray) -> np.ndarray:
    """int8 codes [rows, K] in -8..7 -> uint8 [rows, K8 / 2]: two's complement nibbles, even k low."""
    rows, K = codes.shape
    assert codes.min() >= -8 and codes.max() <= 7
    c = np.zeros((rows, -(-K // 8) * 8), np.uint8)
    c[:, :K] = codes.astype(np.uint8) & 15
    return np.ascontiguousarray(c[:, 0::2] | (c[:, 1::2] << 4))


def build(scheme: str, out, snapshot: str = ref.SNAPSHOT) -> dict:
    import torch
    from transformers import CohereAsrV2ForConditionalGeneration

    specs = quant.parse_scheme(scheme)
    model = CohereAsrV2ForConditionalGeneration.from_pretrained(snapshot, dtype=torch.float32).eval()
    sd = {k: v.detach().float().numpy() for k, v in model.state_dict().items()}
    assert np.array_equal(sd["proj_out.weight"], sd["model.decoder.embed_tokens.weight"]), "output projection not tied"
    del model
    cfg = json.loads((Path(snapshot) / "config.json").read_text())
    tree = ref.tree_from_state_dict(sd, cfg, round16=True)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    P = Packer(out / "weights.bin")
    parts = {}

    def matrix(leaf):
        w, b, part = leaf["w"], leaf["b"], quant.part_of(leaf["name"])
        if part is None:
            raise ValueError(f"{leaf['name']}: no part")
        spec = specs[part]
        N, K = w.shape
        rows = -(-N // TILE) * TILE
        r = {"K": K, "N": N, "part": part}
        if spec in ("f16", "f32"):
            r[spec] = P.add(w, np.float16 if spec == "f16" else np.float32)
        else:
            codes, scales = quant.quantize(w, spec)
            g = quant.SPEC_RE.fullmatch(spec)
            group = int(g[1]) if g[1] else None
            assert np.array_equal(quant.dequantize(codes, scales, group), quant._tensor_info(w, spec)[0]), leaf["name"]
            if rows != N:
                codes = np.concatenate([codes, np.zeros((rows - N, K), np.int8)])
                scales = np.concatenate([scales, np.zeros((rows - N, *scales.shape[1:]), np.float16)])
            if group and int(g[2]) <= 7:
                r.update(fmt="nib4", q=P.add(nibbles(codes), np.uint8))
                assert np.array_equal(ref.unnibble(np.frombuffer(nibbles(codes), np.uint8).reshape(rows, -1), K), codes)
            else:
                r.update(fmt="i8", q=P.add(codes, np.int8))
            r.update(s=P.add(scales, np.float16), rows=rows, L=int(g[2]))
            if group:
                r["group"] = group
        if b is not None:
            bb = b if rows == N or "q" not in r else np.concatenate([b, np.zeros(rows - N, np.float32)])
            r["b"] = P.add(bb, np.float16)
        d = parts.setdefault(part, {"params": 0, "bytes": 0})
        d["params"] += w.size
        d["bytes"] += sum(v["length"] for v in r.values() if isinstance(v, dict))
        return r

    def walk_tree(x, key=None):
        if isinstance(x, list):
            return [walk_tree(v) for v in x]
        if isinstance(x, dict):
            if "name" in x:
                return matrix(x)
            return {k: walk_tree(v, k) for k, v in x.items()}
        return P.add(x, np.float32 if key in ("w32", "b32") else np.float16)

    weights = walk_tree(tree)
    size = P.close()
    atok = json.loads((Path(snapshot) / "alignment_tokenizer" / "tokenizer.json").read_text())
    m = {"format": "cohere-transcribe-pack/1", "model": MODEL, "scheme": scheme, "specs": specs, "formats": FORMATS,
         "dims": ref.dims_of(cfg), "generation": ref.generation_of(snapshot),
         "features": {"sampling_rate": ref.SR, "n_fft": ref.N_FFT, "win_length": ref.WIN, "hop_length": ref.HOP,
                      "preemphasis": ref.PREEMPH, "max_audio_clip_s": ref.MAX_CLIP_S,
                      "overlap_chunk_second": ref.OVERLAP_S, "min_energy_window_samples": ref.ENERGY_WINDOW},
         "ctc": {"blank": atok["model"]["vocab"]["▁"], "subsampling": 8},
         "tokenizer": "tokenizer.json", "alignment_tokenizer": "alignment_tokenizer.json",
         "weights_bytes": size, "weights": weights}
    mj = json.dumps(m, indent=1, ensure_ascii=False).encode()
    (out / "manifest.json").write_bytes(mj)
    shutil.copyfile(Path(snapshot) / "tokenizer.json", out / "tokenizer.json")
    shutil.copyfile(Path(snapshot) / "alignment_tokenizer" / "tokenizer.json", out / "alignment_tokenizer.json")
    shutil.copyfile(Path(snapshot) / "generation_config.json", out / "generation_config.json")
    return {"weights_bytes": size, "parts": parts, "manifest_bytes": len(mj)}


def gzip_size(path, level=6, chunk=1 << 24) -> int:
    """Bytes of the file gzipped in `chunk`-sized pieces (as shard.py writes it, to within the shard headers)."""
    n = 0
    with open(path, "rb") as f:
        while b := f.read(chunk):
            n += len(gzip.compress(b, level))
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scheme", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--snapshot", default=ref.SNAPSHOT)
    ap.add_argument("--no-gzip", action="store_true", help="skip measuring the gzip size")
    a = ap.parse_args()
    try:
        r = build(a.scheme, a.out, a.snapshot)
    except ValueError as e:
        raise SystemExit(f"error: {e}")
    out = Path(a.out)
    small = sum((out / f).stat().st_size for f in ("manifest.json", "tokenizer.json", "alignment_tokenizer.json"))
    line = f"{a.out}: weights.bin {r['weights_bytes']} bytes"
    if not a.no_gzip:
        gz = gzip_size(out / "weights.bin")
        gs = sum(len(gzip.compress((out / f).read_bytes(), 6)) for f in ("manifest.json", "tokenizer.json", "alignment_tokenizer.json"))
        line += f", gzip-6 {gz} bytes; whole pack {r['weights_bytes'] + small} / gzip-6 {gz + gs}"
        (out / "sizes.json").write_text(json.dumps({"scheme": a.scheme, "weights_bytes": r["weights_bytes"], "weights_gzip": gz,
                                                    "pack_bytes": r["weights_bytes"] + small, "pack_gzip": gz + gs,
                                                    "parts": r["parts"]}, indent=1))
    print(line)
    for k, d in r["parts"].items():
        print(f"   {k:10s} {d['params'] / 1e6:8.2f}M params  {d['bytes'] / 1e6:8.2f} MB")


if __name__ == "__main__":
    main()
