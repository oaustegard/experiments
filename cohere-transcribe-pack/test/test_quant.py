"""Checks for run/quant.py: contract of quantize/parse_scheme/part_of, agreement with
whisper-pack's torch quantizer, and apply_scheme on the real model (skipped if not cached).

    python3 test/test_quant.py        (from cohere-transcribe-pack/)
"""
import glob
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "run"))
import quant  # noqa: E402


def check_quantize():
    rng = np.random.RandomState(1)
    w = (rng.randn(64, 256) * 0.05).astype(np.float32)
    w[3] = 0.0  # all-zero row: scale must stay nonzero, codes zero
    w[5, 7] = 3.0  # outlier
    for spec, L, shape in [("r63", 63, (64,)), ("r127", 127, (64,)), ("r7", 7, (64,)),
                           ("g32r7", 7, (64, 8)), ("g64r15", 15, (64, 4)), ("g32r15m", 15, (64, 8)), ("r31m", 31, (64,))]:
        c, s = quant.quantize(w, spec)
        assert c.dtype == np.int8 and c.shape == w.shape, spec
        assert s.dtype == np.float16 and s.shape == shape, (spec, s.shape)
        assert np.abs(c).max() <= L, spec
        assert (s > 0).all(), spec
        g = int(spec.split("r")[0][1:]) if spec.startswith("g") else None
        deq = quant.dequantize(c, s, g)
        assert deq.shape == w.shape and np.all(deq[3] == 0)
        if not spec.endswith("m"):  # max-abs scale: the extreme element lands on +-L (fp16 scale rounding may shave one)
            ref_scale = (np.abs(w).max(1) / L).astype(np.float16) if g is None else None
            if ref_scale is not None:
                assert np.array_equal(s[np.arange(64) != 3], ref_scale[np.arange(64) != 3]), "scale != fp16(max|row|/L)"
            assert np.abs(c[5, 7]) >= L - 1
    # clip search never loses to max-abs on squared error, per row
    for base in ("r15", "g32r7"):
        g = 32 if base.startswith("g") else None
        c0, s0 = quant.quantize(w, base)
        c1, s1 = quant.quantize(w, base + "m")
        e0 = ((quant.dequantize(c0, s0, g) - w) ** 2).sum(1)
        e1 = ((quant.dequantize(c1, s1, g) - w) ** 2).sum(1)
        assert (e1 <= e0 + 1e-9).all(), base
    # in not a multiple of G: partial last group still gets a scale
    w2 = rng.randn(4, 100).astype(np.float32)
    c, s = quant.quantize(w2, "g32r7")
    assert c.shape == w2.shape and s.shape == (4, 4)
    assert np.abs(quant.dequantize(c, s, 32) - w2).max() < np.abs(w2).max() / 7
    for bad in ("f32", "f16", "r0", "r128", "g0r7", "x5", ""):
        try:
            quant.quantize(w, bad)
        except ValueError:
            continue
        raise AssertionError(f"quantize accepted {bad!r}")


def check_parse():
    p = quant.parse_scheme("all=r63,tab=g32r7")
    assert set(p) == set(quant.PARTS) and p["tab"] == "g32r7" and p["dec.cross"] == "r63"
    p = quant.parse_scheme("enc=r31,enc.attn=r63,ctc=f16")
    assert p["enc.attn"] == "r63" and p["enc.ff"] == "r31" and p["enc.conv"] == "r31"
    assert p["ctc"] == "f16" and p["tab"] == "f32" and p["sub"] == "f32"
    assert quant.parse_scheme("dec=r15")["dec.ff"] == "r15"
    assert all(v == "f32" for v in quant.parse_scheme("f32").values())
    assert all(v == "f16" for v in quant.parse_scheme("f16").values())
    for bad in ("all", "all=", "foo=r63", "all=r200", "all=q4", "tab=g32"):
        try:
            quant.parse_scheme(bad)
        except ValueError:
            continue
        raise AssertionError(f"parse_scheme accepted {bad!r}")


def check_part_of():
    po = quant.part_of
    assert po("model.decoder.embed_tokens.weight") == "tab" and po("proj_out.weight") == "tied"
    assert po("model.encoder.subsampler.linear.weight") == "sub"
    assert po("model.encoder.subsampler.layers.0.weight") is None
    assert po("model.encoder.layers.7.self_attn.o_proj.weight") == "enc.attn"
    assert po("model.encoder.layers.7.self_attn.q_norm.weight") is None
    assert po("model.encoder.layers.7.feed_forward2.down_proj.weight") == "enc.ff"
    assert po("model.encoder.layers.7.conv.pointwise_conv1.weight") == "enc.conv"
    assert po("model.encoder.layers.7.conv.depthwise_conv.weight") is None
    assert po("model.encoder.layers.7.conv.norm.weight") is None
    assert po("model.multi_modal_projector.linear.weight") == "proj"
    assert po("model.decoder.layers.3.self_attn.k_proj.weight") == "dec.self"
    assert po("model.decoder.layers.3.encoder_attn.v_proj.weight") == "dec.cross"
    assert po("model.decoder.layers.3.mlp.up_proj.weight") == "dec.ff"
    assert po("alignment_head.word_timestamp_head.8.weight") == "ctc"
    assert po("alignment_head.word_timestamp_head.8.bias") is None
    assert po("alignment_head.word_boundary_head.blocks.0.conv.weight") is None
    assert po("alignment_head.projector.encoder_projection.weight") is None
    # the checkpoint file's own names
    assert po("transf_decoder._decoder.embedding.token_embedding.weight") == "tab"
    assert po("encoder.layers.3.self_attn.linear_out.weight") == "enc.attn"
    assert po("encoder.layers.3.self_attn.linear_out.bias") is None
    assert po("encoder.layers.3.feed_forward1.up_proj.weight") == "enc.ff"
    assert po("transf_decoder._decoder.layers.1.cross_attention.q_proj.weight") == "dec.cross"
    assert po("transf_decoder._decoder.layers.1.ffn.down_proj.weight") == "dec.ff"
    assert po("aux_ctc.heads.8.net.1.weight") == "ctc" and po("aux_ctc.heads.8.net.1.bias") is None


def check_part_of_checkpoint_names():
    """Every weight in the checkpoint file and in the loaded model maps to a part, the same parts."""
    import glob
    snaps = glob.glob("/root/.cache/huggingface/hub/models--CohereLabs--cohere-transcribe-2.0-nano/snapshots/*/model.safetensors")
    if not snaps:
        print("  (model not cached, skipping)")
        return
    from safetensors import safe_open
    import math
    po = quant.part_of
    counts = {}
    with safe_open(snaps[0], "pt") as sf:
        for k in sf.keys():
            p = po(k)
            n = math.prod(sf.get_slice(k).get_shape())
            counts.setdefault(p, [0, 0])
            counts[p][0] += 1
            counts[p][1] += n
    expect = {"tab": (1, 16384 * 1024), "sub": (1, 768 * 4096), "proj": (1, 1024 * 768), "ctc": (1, 14965 * 768),
              "enc.attn": (96, 24 * 4 * 768 * 768), "enc.ff": (144, 24 * 6 * 768 * 2304),
              "enc.conv": (48, 24 * 3 * 768 * 768), "dec.self": (16, 4 * (2 * 1024 * 1024 + 2 * 512 * 1024)),
              "dec.cross": (16, 4 * 4 * 1024 * 1024), "dec.ff": (12, 4 * 3 * 3072 * 1024)}
    for part, (c, n) in expect.items():
        assert counts.get(part) == [c, n], (part, counts.get(part), (c, n))
    # no big 2-D matrix is left as None (norms, the filterbank and the 256-wide boundary head stay fp16)
    with safe_open(snaps[0], "pt") as sf:
        big_none = [k for k in sf.keys() if po(k) is None and len(sf.get_slice(k).get_shape()) == 2
                    and "norm" not in k and "preprocessor" not in k and "boundary_head" not in k]
    assert big_none == [], big_none
    print(f"  checkpoint names map to {len(expect)} parts, counts and params as expected")


def check_vs_whisper_pack():
    wp = HERE.parent.parent / "whisper-pack" / "run"
    if not (wp / "quant.py").exists():
        print("  (whisper-pack not checked out, skipping cross-check)")
        return
    import importlib.util

    import torch
    sp = importlib.util.spec_from_file_location("wp_quant", wp / "quant.py")
    wq = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(wq)
    rng = np.random.RandomState(2)
    w = (rng.randn(96, 192) * 0.03).astype(np.float32)
    for spec in ("r63", "r15", "g32r7", "g64r15m", "r31m"):
        c, s = quant.quantize(w, spec)
        g = int(spec.split("r")[0][1:]) if spec.startswith("g") else None
        mine = quant.dequantize(c, s, g)
        ref, _ = wq.quantize(torch.from_numpy(w), spec)
        assert np.array_equal(mine, ref.numpy()), f"differs from whisper-pack quantize for {spec}"


def check_model():
    import torch
    import transformers
    transformers.logging.set_verbosity_error()
    snaps = glob.glob("/root/.cache/huggingface/hub/models--CohereLabs--cohere-transcribe-2.0-nano/snapshots/*")
    if not snaps:
        print("  (model not cached, skipping)")
        return
    from transformers import AutoModelForSpeechSeq2Seq
    m = AutoModelForSpeechSeq2Seq.from_pretrained(snaps[0], dtype=torch.float32)
    total = sum(p.numel() for p in m.parameters())
    tab0 = m.model.decoder.embed_tokens.weight.detach().clone()
    r = quant.apply_scheme(m, "all=r63,tab=g32r7")
    bn = 2 * 24 * 768  # BatchNorm running_mean/var are buffers, counted with "other"
    assert sum(d["params"] for d in r["parts"].values()) == total + bn
    assert set(r["parts"]) == set(quant.PARTS) | {"other"}, set(r["parts"])
    assert r["raw"] == sum(d["raw"] for d in r["parts"].values()) and r["entropy"] <= r["raw"]
    # tied output projection follows the table
    assert torch.equal(m.proj_out.weight, m.model.decoder.embed_tokens.weight)
    assert not torch.equal(tab0, m.model.decoder.embed_tokens.weight)
    # codes * scale really is what the model now holds
    c, s = quant.quantize(tab0.numpy(), "g32r7")
    assert np.array_equal(m.model.decoder.embed_tokens.weight.detach().numpy(), quant.dequantize(c, s, 32))
    w = m.model.encoder.layers[5].self_attn.q_proj.weight.detach().numpy()
    assert np.abs(w).max() > 0 and len(np.unique(w[0])) <= 127
    # pointwise conv (out, in, 1) and ctc head (14965, 768, 1) keep their shapes
    assert m.model.encoder.layers[0].conv.pointwise_conv1.weight.shape == (1536, 768, 1)
    assert m.alignment_head.word_timestamp_head["8"].weight.shape == (14965, 768, 1)
    f = quant.apply_scheme(AutoModelForSpeechSeq2Seq.from_pretrained(snaps[0], dtype=torch.float32), "f32")
    assert f["raw"] == 4 * (total + bn), (f["raw"], total)
    print(f"  all=r63,tab=g32r7: raw {r['raw'] / 1e6:.1f} MB entropy {r['entropy'] / 1e6:.1f} MB; f32 {f['raw'] / 1e6:.1f} MB; params {total}")


if __name__ == "__main__":
    for fn in (check_quantize, check_parse, check_part_of, check_part_of_checkpoint_names, check_vs_whisper_pack, check_model):
        print(fn.__name__, flush=True)
        fn()
    print("ok")
