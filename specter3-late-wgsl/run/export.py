"""Export the SPECTER3-late query encoder as one streamable file plus web/manifest.json for web/late.js, and check
the file by decoding it back.

  python3 run/export.py gq4                  # run/quant.py variant -> out/late-gq4.bin, web/manifest.json
  python3 run/export.py gq4 --rtn            # gq4 by round-to-nearest (no GPTQ files needed; engine tests)
  python3 run/export.py gq4 --embed rtn4g32  # token table format when the variant leaves it at bf16 (default int8row)
  python3 run/export.py --check [manifest]   # decode the .bin with numpy alone, compare every tensor with the
                                             # quantizer's dequantized weights, encode test/fixture.json's queries
                                             # with run/late.py on the decoded weights -> test/vectors-bin.f32

The file is the engine's GPU buffers back to back, each 256-byte aligned, so a page streams it and writes each
chunk straight into the buffer that owns those bytes (manifest `buffers`: name, file offset, size).

Formats (the byte layouts of olmicro-wgsl/run/export.py):
  gq4      codes uint8 [N, K/2] (code k in byte k/2, low nibble = even k), then fp16 scales [N, K/32]. Weight in
           the rotated basis W'[n, k] = LEVELS[code] * scale, acting on activations rotated per R-wide block of K:
           x' = FWHT(signs_R * x) / sqrt(R) (Sylvester order, signs_R = np.random.default_rng(0).choice([-1, 1], R)).
  int8row  int8 codes [N, K], fp16 scales [N]; w = code * scale.
  rtn4g32  (token table only) codes as gq4 but plain 0..15, fp16 scales [N, K/32], zero points uint8
           [N, ceil(K/64)] (two per byte, low nibble first); w = (code - zero) * scale.
Every section starts on a 4-byte boundary; section offsets in the manifest are u32 words from the buffer start.

Buffers:
  embed0, embed1, ..  the token table in row ranges (manifest embed.parts: buf, row0, rows, codes, scales, zeros),
                      each under WebGPU's default 128 MiB storage binding
  L{i}.small  f32: input_layernorm (1 + w) [1024], post_attention_layernorm (1 + w) [1024], then
              DeltaNet: conv taps [6144 x 4] (c * 4 + j, j = 3 the current token), A_log [16], dt_bias [16],
                        norm.weight [128] (plain w), in_proj_a [16 x 1024] | in_proj_b [16 x 1024]
              attention: q_norm (1 + w) [256], k_norm (1 + w) [256]
  L{i}.mix    DeltaNet in_proj_qkv | in_proj_z (8192 rows); attention q_proj | k_proj | v_proj (4096 + 512 + 512)
  L{i}.out    out_proj / o_proj
  L{i}.gu     mlp gate | up (7168 rows)
  L{i}.down   mlp down
  final       f32: norm (1 + w) [1024], then the Dense head [128 x 1024]
The Qwen3.5 norms' (1 + w) is added at export (in f32, as the reference computes it), so one RMS kernel serves.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "out"
sys.path.insert(0, str(ROOT / "run"))
import late  # noqa: E402
import quant  # noqa: E402
oq = quant.oq

ALIGN = 256
BIND_MAX = 128 * 2 ** 20 - 4096          # WebGPU default maxStorageBufferBindingSize, less section padding


def pack_nibbles(c):
    c = c.to(torch.uint8)
    return (c[:, 0::2] | (c[:, 1::2] << 4)).contiguous()


def nb(t):
    return t.contiguous().numpy().tobytes()


def pad4(b):
    return b + b"\0" * ((-len(b)) % 4)


def f32(t):
    return t.float().contiguous().numpy().astype("<f4").tobytes()


def rtn_gq4(w, R=128):
    """Round-to-nearest onto the Lloyd-Max levels in the rotated basis, scale max |w'| / max |level| per 32."""
    lv = oq.lloyd_max(4)
    N, K = w.shape
    Wr = oq.rot_w(w.double(), R).reshape(N, K // 32, 32)
    s = (Wr.abs().amax(-1) / lv.abs().max()).half()
    s = torch.where(s == 0, torch.ones_like(s), s)
    codes = oq.nearest(Wr / s.double()[..., None], lv).reshape(N, K).to(torch.uint8)
    return {"codes": codes, "scales": s, "bits": 4, "block": R}, oq.deq_gq(codes, s, 4, R)


def packed(v, W, rtn, embed_default):
    """{name: (fmt, comp, dequantized fp32)} for every quantized tensor of variant v."""
    lay, emb, which = quant.VARIANTS[v]
    out = {}
    for n in quant.layer_matrices(W):
        kind = lay if (which == "all" or ".mlp." in n) else "rtn8"
        if kind == "gq4" and rtn:
            comp, deq = rtn_gq4(W[n])
        elif kind in ("gq4", "rtn8"):
            comp, deq = quant.quantize(kind, n, W[n])
        else:
            raise SystemExit(f"{v}: layer format {kind} has no WGSL kernel (gq4 and rtn8 do)")
        out[n] = ("gq4" if kind == "gq4" else "int8row", comp, deq)
    e = "language_model.embed_tokens.weight"
    ek = {"ref": embed_default, "int8": "int8row", "rtn4": "rtn4g32"}[emb]
    comp, deq = quant.quantize("int8" if ek == "int8row" else "rtn4", "embed", W[e])
    out[e] = (ek, comp, deq)
    return out


def export(args):
    cfg = late.config()
    W = late.load_weights()
    D, F, V = cfg["hidden_size"], cfg["intermediate_size"], cfg["vocab_size"]
    assert (cfg["linear_num_key_heads"], cfg["linear_num_value_heads"], cfg["linear_key_head_dim"], cfg["linear_value_head_dim"]) == (16, 16, 128, 128)
    assert (cfg["num_attention_heads"], cfg["num_key_value_heads"], cfg["head_dim"], cfg["linear_conv_kernel_dim"]) == (8, 2, 256, 4)
    assert D == 1024 and F == 3584
    P = packed(args.variant, W, args.rtn, args.embed)
    blobs, man, off, blocks = [], {"buffers": [], "layers": []}, 0, set()

    def add(name, data):
        nonlocal off
        pad = (-len(data)) % ALIGN
        blobs.append(data + b"\0" * pad)
        man["buffers"].append({"name": name, "offset": off, "size": len(data)})
        off += len(data) + pad

    def sections(name, parts):
        offs, data = [], b""
        for p in parts:
            offs.append(len(data) // 4)
            data += pad4(p)
        add(name, data)
        return offs

    def mat(bufname, names):
        fm = {P[n][0] for n in names}
        assert len(fm) == 1, f"{bufname}: fused matrices in different formats {fm}"
        fm = fm.pop()
        comps = [P[n][1] for n in names]
        if fm == "gq4":
            R = {c["block"] for c in comps}
            assert len(R) == 1
            R = R.pop(); blocks.add(R)
            codes = torch.cat([c["codes"] for c in comps]); scales = torch.cat([c["scales"] for c in comps])
            N, K = codes.shape
            assert N % 32 == 0 and K % R == 0
            o = sections(bufname, [nb(pack_nibbles(codes)), nb(scales.half())])
            return {"buf": bufname, "fmt": fm, "N": N, "K": K, "block": R, "codes": o[0], "scales": o[1]}
        codes = torch.cat([c["codes"] for c in comps]); scales = torch.cat([c["scales"] for c in comps])
        N, K = codes.shape
        assert N % 32 == 0 and K % 32 == 0
        o = sections(bufname, [nb(codes.view(torch.uint8)), nb(scales.half())])
        return {"buf": bufname, "fmt": fm, "N": N, "K": K, "codes": o[0], "scales": o[1]}

    # token table, split by rows under the binding limit
    efmt, ecomp, _ = P["language_model.embed_tokens.weight"]
    rowbytes = D + 2 if efmt == "int8row" else D // 2 + 2 * (D // 32) + (D // 32 + 1) // 2
    nparts = -(-V * rowbytes // BIND_MAX)
    per = -(-V // nparts)
    parts = []
    for j in range(nparts):
        r0, r1 = j * per, min(V, (j + 1) * per)
        if efmt == "int8row":
            o = sections(f"embed{j}", [nb(ecomp["codes"][r0:r1].view(torch.uint8)), nb(ecomp["scales"][r0:r1].half())])
            parts.append({"buf": f"embed{j}", "row0": r0, "rows": r1 - r0, "codes": o[0], "scales": o[1], "zeros": 0})
        else:
            z = ecomp["zeros"][r0:r1]
            if z.shape[1] % 2:
                z = torch.cat([z, torch.zeros(z.shape[0], 1, dtype=torch.uint8)], 1)
            o = sections(f"embed{j}", [nb(pack_nibbles(ecomp["codes"][r0:r1])), nb(ecomp["scales"][r0:r1].half()), nb(pack_nibbles(z))])
            parts.append({"buf": f"embed{j}", "row0": r0, "rows": r1 - r0, "codes": o[0], "scales": o[1], "zeros": o[2]})
    man["embed"] = {"fmt": efmt, "N": V, "K": D, "parts": parts}

    for i, kind in enumerate(cfg["layer_types"]):
        p = f"language_model.layers.{i}."
        one = lambda n: 1.0 + W[p + n + ".weight"]  # noqa: E731
        smalls = [("in_norm", one("input_layernorm")), ("post_norm", one("post_attention_layernorm"))]
        L = {"kind": "delta" if kind == "linear_attention" else "attn"}
        if kind == "linear_attention":
            a = p + "linear_attn."
            smalls += [("conv", W[a + "conv1d.weight"].reshape(-1, 4)), ("A_log", W[a + "A_log"]), ("dt_bias", W[a + "dt_bias"]),
                       ("o_norm", W[a + "norm.weight"]),
                       ("ab", torch.cat([W[a + "in_proj_a.weight"], W[a + "in_proj_b.weight"]]))]
            mixn = [a + "in_proj_qkv.weight", a + "in_proj_z.weight"]
            outn = a + "out_proj.weight"
        else:
            a = p + "self_attn."
            smalls += [("q_norm", 1.0 + W[a + "q_norm.weight"]), ("k_norm", 1.0 + W[a + "k_norm.weight"])]
            mixn = [a + "q_proj.weight", a + "k_proj.weight", a + "v_proj.weight"]
            outn = a + "o_proj.weight"
        so, w, data = {}, 0, b""
        for nm, t in smalls:
            so[nm] = w; w += t.numel(); data += f32(t)
        add(f"L{i}.small", data)
        L["small"] = {"buf": f"L{i}.small", **so}
        L["mix"] = mat(f"L{i}.mix", mixn)
        L["out"] = mat(f"L{i}.out", [outn])
        L["gu"] = mat(f"L{i}.gu", [p + "mlp.gate_proj.weight", p + "mlp.up_proj.weight"])
        L["down"] = mat(f"L{i}.down", [p + "mlp.down_proj.weight"])
        man["layers"].append(L)
    add("final", f32(1.0 + W["language_model.norm.weight"]) + f32(W["dense.weight"]))

    tag = args.variant.replace("+", "-") + ("-rtn" if args.rtn else "")
    if quant.VARIANTS[args.variant][1] == "ref":
        tag += "-" + args.embed
    name = OUT / f"late-{tag}.bin"
    rp = cfg["rope_parameters"]
    man.update({
        "source": f"allenai/specter3-late query encoder, run/quant.py variant {args.variant}" + (" (gq4 by round-to-nearest)" if args.rtn else "")
                  + f", token table {efmt}",
        "variant": tag, "quant_variant": args.variant, "rtn": args.rtn, "file": name.name, "file_bytes": off,
        "hidden": D, "ffn": F, "vocab": V, "out_dim": W["dense.weight"].shape[0],
        "heads": 8, "kv_heads": 2, "head_dim": 256, "rot_dim": int(256 * rp["partial_rotary_factor"]), "rope_theta": rp["rope_theta"],
        "lin_heads": 16, "lin_dk": 128, "lin_dv": 128, "conv_channels": 6144,
        "eps": cfg["rms_norm_eps"], "l2_eps": 1e-6,
        "q_token": late.Q_TOKEN, "instr_start": late.INSTR_START, "instr_end": late.INSTR_END, "instr_max": 128,
        "levels": oq.lloyd_max(4).float().tolist(),
        "signs": {str(R): oq.signs(R).float().tolist() for R in sorted(blocks)},
    })
    OUT.mkdir(exist_ok=True)
    with open(name, "wb") as fh:
        for b in blobs:
            fh.write(b)
    mp = Path(args.manifest)
    mp.write_text(json.dumps(man, separators=(",", ":")))
    big = max(man["buffers"], key=lambda b: b["size"])
    print(f"wrote {name}: {off / 1e6:.1f} MB, {len(man['buffers'])} buffers, largest {big['name']} {big['size'] / 2 ** 20:.1f} MiB; "
          f"token table {efmt} in {nparts} parts; {mp}")


# ---- check: decode the file with numpy alone -------------------------------------------------------------------
def hadamard(n):
    H = np.ones((1, 1))
    while H.shape[0] < n:
        H = np.block([[H, H], [H, -H]])
    return H


def decode(man, raw):
    """Weights dict keyed like run/late.py's, from the .bin and manifest."""
    bufs = {b["name"]: raw[b["offset"]:b["offset"] + b["size"]] for b in man["buffers"]}
    lv = np.array(man["levels"], dtype=np.float64)

    def words(buf, off, n, dt):
        return np.frombuffer(bufs[buf], dtype=dt, count=n, offset=off * 4)

    def nib(buf, off, N, K):
        b = words(buf, off, N * K // 2, np.uint8).reshape(N, K // 2)
        c = np.empty((N, K), np.uint8); c[:, 0::2] = b & 15; c[:, 1::2] = b >> 4
        return c

    def matrix(s):
        N, K = s["N"], s["K"]
        if s["fmt"] == "int8row":
            q = words(s["buf"], s["codes"], N * K, np.int8).reshape(N, K).astype(np.float64)
            return q * words(s["buf"], s["scales"], N, np.float16).astype(np.float64)[:, None]
        R = s["block"]
        sc = words(s["buf"], s["scales"], N * K // 32, np.float16).astype(np.float64).reshape(N, K // 32, 1)
        Wr = (lv[nib(s["buf"], s["codes"], N, K)].reshape(N, K // 32, 32) * sc).reshape(N, K // R, R)
        rot = hadamard(R) * np.array(man["signs"][str(R)]) / np.sqrt(R)
        return (Wr @ rot).reshape(N, K)

    D, out = man["hidden"], {}
    e = man["embed"]
    rows = []
    for pt in e["parts"]:
        n = pt["rows"]
        if e["fmt"] == "int8row":
            q = words(pt["buf"], pt["codes"], n * D, np.int8).reshape(n, D).astype(np.float64)
            rows.append(q * words(pt["buf"], pt["scales"], n, np.float16).astype(np.float64)[:, None])
        else:
            q = nib(pt["buf"], pt["codes"], n, D).astype(np.float64)
            sc = words(pt["buf"], pt["scales"], n * D // 32, np.float16).astype(np.float64).reshape(n, D // 32)
            zw = (D // 32 + 1) // 2 * 2
            z = nib(pt["buf"], pt["zeros"], n, zw)[:, :D // 32].astype(np.float64)
            rows.append(((q.reshape(n, D // 32, 32) - z[..., None]) * sc[..., None]).reshape(n, D))
    out["language_model.embed_tokens.weight"] = np.concatenate(rows)

    def f(buf, off, n):
        return words(buf, off, n, "<f4").astype(np.float64)

    for i, L in enumerate(man["layers"]):
        p, s = f"language_model.layers.{i}.", L["small"]
        out[p + "input_layernorm.weight"] = f(s["buf"], s["in_norm"], D) - 1
        out[p + "post_attention_layernorm.weight"] = f(s["buf"], s["post_norm"], D) - 1
        mix, o = matrix(L["mix"]), matrix(L["out"])
        if L["kind"] == "delta":
            a = p + "linear_attn."
            out[a + "conv1d.weight"] = f(s["buf"], s["conv"], 6144 * 4).reshape(6144, 1, 4)
            out[a + "A_log"] = f(s["buf"], s["A_log"], 16)
            out[a + "dt_bias"] = f(s["buf"], s["dt_bias"], 16)
            out[a + "norm.weight"] = f(s["buf"], s["o_norm"], 128)
            ab = f(s["buf"], s["ab"], 32 * D).reshape(32, D)
            out[a + "in_proj_a.weight"], out[a + "in_proj_b.weight"] = ab[:16], ab[16:]
            out[a + "in_proj_qkv.weight"], out[a + "in_proj_z.weight"] = mix[:6144], mix[6144:]
            out[a + "out_proj.weight"] = o
        else:
            a = p + "self_attn."
            out[a + "q_norm.weight"] = f(s["buf"], s["q_norm"], 256) - 1
            out[a + "k_norm.weight"] = f(s["buf"], s["k_norm"], 256) - 1
            out[a + "q_proj.weight"], out[a + "k_proj.weight"], out[a + "v_proj.weight"] = mix[:4096], mix[4096:4608], mix[4608:]
            out[a + "o_proj.weight"] = o
        gu = matrix(L["gu"])
        out[p + "mlp.gate_proj.weight"], out[p + "mlp.up_proj.weight"] = gu[:man["ffn"]], gu[man["ffn"]:]
        out[p + "mlp.down_proj.weight"] = matrix(L["down"])
    fb = np.frombuffer(bufs["final"], "<f4").astype(np.float64)
    out["language_model.norm.weight"] = fb[:D] - 1
    out["dense.weight"] = fb[D:].reshape(man["out_dim"], D)
    return out


def check(args):
    man = json.loads(Path(args.manifest).read_text())
    raw = (OUT / man["file"]).read_bytes()
    assert len(raw) == man["file_bytes"], (len(raw), man["file_bytes"])
    Wd = {k: torch.from_numpy(v).float() for k, v in decode(man, raw).items()}
    W = late.load_weights()
    variant = man["variant"]
    P = packed(man["quant_variant"], W, man["rtn"], man["embed"]["fmt"])
    assert set(Wd) == set(W), set(Wd) ^ set(W)
    worst = 0.0
    for k in W:
        ref = P[k][2] if k in P else W[k]
        d = float((Wd[k] - ref.float()).abs().max())
        tol = 2e-6 * max(1.0, float(ref.abs().max()))
        assert d <= tol, f"{k}: decoded differs from the quantizer's by {d}"
        worst = max(worst, d)
    print(f"decoded {len(Wd)} tensors from {man['file']}: max |decoded - quantizer| {worst:.2e}")
    m = late.Late(Wd)
    fx = json.loads((ROOT / "test" / "fixture.json").read_text())["queries"]
    ref = np.fromfile(ROOT / "test" / "vectors.f32", "<f4").reshape(-1, 128)
    vecs = [m.encode_ids(q["ids"]).numpy() for q in fx]
    v = np.concatenate(vecs)
    assert len(v) == len(ref)
    cos = (v * ref).sum(1)
    print(f"{len(fx)} fixture queries, {len(v)} token vectors: cosine to the fp32 model mean {cos.mean():.5f}, min {cos.min():.5f}")
    v.astype("<f4").tofile(ROOT / "test" / f"vectors-{variant}.f32")
    print("wrote", ROOT / "test" / f"vectors-{variant}.f32")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("variant", nargs="?", help="run/quant.py variant")
    ap.add_argument("--rtn", action="store_true", help="gq4 by round-to-nearest instead of the GPTQ files")
    ap.add_argument("--embed", default="int8row", choices=["int8row", "rtn4g32"], help="token table when the variant keeps it bf16")
    ap.add_argument("--manifest", default=str(ROOT / "web" / "manifest.json"))
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    check(a) if a.check else export(a)
