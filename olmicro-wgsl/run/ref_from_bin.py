"""Reference logits for web/olmicro.js on exactly the weights the exported file holds: decode the .bin named in
web/manifest.json back to a release-keyed fp32 state dict, run run/olmicro.py on the fixture prompt (prefill +
8 greedy decode steps), and write the engine's parity fixture. The release-weight fixture (test/fixture.json,
test/logits.f32, from run/ref.py) is left alone; this one is how far the packed weights move from it.

  python3 olmicro-wgsl/run/ref_from_bin.py [STEPS]   -> test/fixture_bin.json, test/logits_bin.f32

Other packs: --manifest web/manifest-sft.json --chat "What is the capital of France?" (ChatML generation prompt via
run/chatml.py, tokenizer from $OLMICRO_DIR) --out-fixture fixture_sft.json --out-logits logits_sft.f32
[--ref-weights <fp32 safetensors>: also print the prefill cosine against those weights]. Defaults are unchanged.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from olmicro import Olmicro, config  # noqa: E402
from export import OUT, rotation  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def load(man_path=ROOT / "web" / "manifest.json", bin_path=None):
    man = json.loads(Path(man_path).read_text())
    raw = np.memmap(bin_path or OUT / man["file"], dtype=np.uint8, mode="r")
    assert raw.size == man["file_bytes"], (raw.size, man["file_bytes"])
    buf = {b["name"]: np.array(raw[b["offset"]:b["offset"] + b["size"]]) for b in man["buffers"]}
    lv = torch.tensor(man["levels"], dtype=torch.float64)

    def sec(spec, key, nbytes):
        b = buf[spec["buf"]]
        return b[spec[key] * 4: spec[key] * 4 + nbytes]

    def nibbles(b, N, K):
        c = torch.from_numpy(b.copy()).reshape(N, K // 2)
        return torch.stack([c & 15, c >> 4], -1).reshape(N, K).long()

    def gq(spec):
        N, K, R = spec["N"], spec["K"], spec["block"]
        codes = nibbles(sec(spec, "codes", N * K // 2), N, K)
        s = torch.from_numpy(sec(spec, "scales", N * K // 16).view(np.float16).astype(np.float64)).reshape(N, K // 32)
        Rm = rotation(R)   # H diag(signs) / sqrt(R); the manifest's signs must be the same rng(0) vector
        assert torch.allclose(torch.tensor(man["signs"][str(R)], dtype=torch.float64), Rm[0] * R ** 0.5)
        Wr = (lv[codes].reshape(N, K // 32, 32) * s[..., None]).reshape(N, K // R, R)
        return (Wr @ Rm).reshape(N, K).float()

    def table(spec):
        N, K, f = spec["N"], spec["K"], spec["fmt"]
        if f == "gq4":
            return gq(spec)
        if f == "rtn4g32":
            q = nibbles(sec(spec, "codes", N * K // 2), N, K).float()
            s = torch.from_numpy(sec(spec, "scales", N * K // 16).view(np.float16).astype(np.float32)).reshape(N, K // 32)
            zr = -(-K // 64)
            z = nibbles(sec(spec, "zeros", N * zr), N, 2 * zr)[:, :K // 32].float()
            return ((q.reshape(N, K // 32, 32) - z[..., None]) * s[..., None]).reshape(N, K)
        if f == "int8row":
            q = torch.from_numpy(sec(spec, "codes", N * K).view(np.int8).astype(np.float32)).reshape(N, K)
            s = torch.from_numpy(sec(spec, "scales", N * 2).view(np.float16).astype(np.float32))
            return q * s[:, None]
        raise ValueError(f)

    f32 = lambda name: torch.from_numpy(buf[name].view("<f4").copy())  # noqa: E731
    D = man["hidden"]
    W = {"model.embed_tokens.weight": table(man["embed"]), "lm_head.weight": table(man["head"])}
    fin = f32("final")
    W["model.norm.weight"], W["model.embed_norm.weight"] = fin[:D], fin[D:2 * D]
    for i, L in enumerate(man["layers"]):
        p = f"model.layers.{i}."
        sm = f32(L["small"]["buf"])
        so = L["small"]
        for j, nm in enumerate(("input_layernorm", "post_attention_layernorm", "ffn_layernorm", "post_feedforward_layernorm")):
            W[p + nm + ".weight"] = sm[j * D:(j + 1) * D]
        qkvg = gq(L["qkvg"])
        gu = gq(L["gu"])
        W[p + "mlp.gate_proj.weight"], W[p + "mlp.up_proj.weight"] = gu[:man["ffn"]], gu[man["ffn"]:]
        W[p + "mlp.down_proj.weight"] = gq(L["down"])
        if L["kind"] == "delta":
            a = p + "linear_attn."
            conv = sm[so["conv"]:so["A_log"]].reshape(-1, 1, 4)
            W[a + "q_conv1d.weight"], W[a + "k_conv1d.weight"], W[a + "v_conv1d.weight"] = conv[:1024], conv[1024:2048], conv[2048:]
            W[a + "A_log"], W[a + "dt_bias"] = sm[so["A_log"]:so["A_log"] + 8], sm[so["dt_bias"]:so["dt_bias"] + 8]
            W[a + "o_norm.weight"] = sm[so["o_norm"]:so["o_norm"] + 256]
            ab = sm[so["ab"]:so["ab"] + 16 * D].reshape(16, D)
            W[a + "a_proj.weight"], W[a + "b_proj.weight"] = ab[:8], ab[8:]
            W[a + "q_proj.weight"], W[a + "k_proj.weight"] = qkvg[:1024], qkvg[1024:2048]
            W[a + "v_proj.weight"], W[a + "g_proj.weight"] = qkvg[2048:4096], qkvg[4096:]
            W[a + "o_proj.weight"] = gq(L["out"])
        else:
            a = p + "self_attn."
            W[a + "q_norm.weight"], W[a + "k_norm.weight"] = sm[so["q_norm"]:so["q_norm"] + 128], sm[so["k_norm"]:so["k_norm"] + 128]
            W[a + "q_proj.weight"], W[a + "k_proj.weight"] = qkvg[:1024], qkvg[1024:2048]
            W[a + "v_proj.weight"], W[a + "attn_gate.weight"] = qkvg[2048:3072], qkvg[3072:]
            W[a + "o_proj.weight"] = gq(L["out"])
    return W, man


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("steps", nargs="?", type=int, default=8)
    ap.add_argument("--manifest", default=str(ROOT / "web" / "manifest.json"))
    ap.add_argument("--bin", help="the .bin (default out/<manifest file>)")
    ap.add_argument("--chat", help="user message: the prompt is its ChatML generation prompt instead of the release fixture's")
    ap.add_argument("--out-fixture", default="fixture_bin.json", help="name under test/")
    ap.add_argument("--out-logits", default="logits_bin.f32", help="name under test/")
    ap.add_argument("--ref-weights", help="fp32 safetensors to compare the prefill logits with (default: the release fixture)")
    a = ap.parse_args()
    STEPS = a.steps
    torch.set_num_threads(4)
    W, man = load(a.manifest, a.bin)
    from olmicro import load_weights
    rel = load_weights()
    assert set(W) == set(rel), (set(rel) - set(W), set(W) - set(rel))
    for k in W:
        assert W[k].shape == rel[k].shape, k
    fx = json.loads((ROOT / "test" / "fixture.json").read_text())
    ids = fx["ids"]
    if a.chat is not None:
        from chatml import prompt_ids
        from tokenizers import Tokenizer
        from olmicro import DL
        ids = prompt_ids(Tokenizer.from_file(str(DL / "tokenizer.json")), [{"role": "user", "content": a.chat}])
        fx = {"prompt": a.chat, "greedy": None}
    m = Olmicro(W, config())
    greedy, rows = m.greedy(ids, STEPS)
    arr = np.stack([r.numpy().astype(np.float32) for r in rows])
    arr.astype("<f4").tofile(ROOT / "test" / a.out_logits)
    out = {"prompt": fx["prompt"], "ids": ids, "greedy": greedy, "variant": man["variant"], "file": man["file"],
           "logits": {"file": a.out_logits, "shape": list(arr.shape),
                      "rows": "row 0 = last prefill position; row i = decode step i, which consumes greedy[i-1]"}}
    (ROOT / "test" / a.out_fixture).write_text(json.dumps(out))
    # how far the packed weights move the model from the release (information, not a gate). Only the prefill row
    # compares like with like: each decode step feeds this file's own greedy token, not the release's.
    if a.ref_weights:
        mr = Olmicro(load_weights(a.ref_weights), config())
        r0 = mr.forward(ids, mr.new_state()).numpy().astype(np.float64)
        rg, _ = mr.greedy(ids, STEPS)
        what = f"{a.ref_weights} fp32 (greedy {rg})"
    else:
        ref = np.fromfile(ROOT / "test" / "logits.f32", dtype="<f4").reshape(-1, arr.shape[1])
        r0 = ref[0].astype(np.float64)
        what = f"release fp32 (greedy {fx['greedy']})"
    a0 = arr[0].astype(np.float64)
    c0 = float(a0 @ r0 / np.linalg.norm(a0) / np.linalg.norm(r0))
    print(f"{man['file']} ({man['variant']}): greedy {greedy} vs {what}")
    print(f"prefill logits vs that reference: cosine {c0:.5f}, max |diff| {np.abs(a0 - r0).max():.3f}")
    print(f"wrote test/{a.out_fixture}, test/{a.out_logits} {arr.shape}")


if __name__ == "__main__":
    main()
