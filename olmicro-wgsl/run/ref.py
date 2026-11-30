"""Reference logits for the Olmicro WGSL engine: run/olmicro.py (plain torch, token-by-token recurrent
delta rule) against Hugging Face's own modeling code, on the same fp32 weights, then the fixture.

  python3 olmicro-wgsl/run/ref.py [STEPS]    -> test/fixture.json, test/logits.f32

HF runs its torch fallback (no flash-linear-attention installed): chunked gated delta rule (chunk 64)
for prefill, recurrent for decode steps, OlmicroShortConvolution, OlmicroRMSNormGated (eps 1e-5).
Exits 1 if any step's cosine is below 0.99999 or any greedy id differs.
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from olmicro import DL, Olmicro, config, load_weights  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
STEPS = int(sys.argv[1]) if len(sys.argv) > 1 else 8
COS_MIN = 0.99999

PROMPT = ("In the quiet hours before dawn, the old lighthouse keeper climbed the spiral stairs once more "
          "to trim the lamp, just as he had done every night for forty years, while the sea murmured below.")
# several 64-token chunks long, so HF's chunked prefill crosses chunk boundaries
LONG = ("The history of computing is usually told as a story of machines, but it is as much a story of "
        "notation. Early programmers wrote in the numbers a processor understood, and every mistake cost "
        "hours at a console. Assemblers gave the numbers names. Compilers gave whole ideas names, so that a "
        "loop or a function could be written once and translated forever after. Each layer hid the one "
        "beneath it, and each hidden layer became a place where nobody looked. When something finally "
        "broke, it was usually there. The lesson that engineers keep relearning is that abstraction does "
        "not remove complexity; it only decides who has to carry it, and when. A small team can ship a "
        "great deal by standing on tools they never read, right up to the afternoon the tools disagree "
        "with each other, and the only person who can say why is the one who read the manual in 1994.")
SANITY = "The capital of France is"


def cos(a, b):
    return float(torch.nn.functional.cosine_similarity(a.double(), b.double(), dim=-1).min())


def mx(a, b):
    return float((a - b).abs().max())


def main():
    torch.set_num_threads(4)
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(str(DL / "tokenizer.json"))
    cfg = config()

    # ---- HF model and weights ----
    from transformers import AutoModelForCausalLM, AutoTokenizer
    t0 = time.time()
    hf = AutoModelForCausalLM.from_pretrained(str(DL), trust_remote_code=True, dtype=torch.float32).eval()
    t_load = time.time() - t0
    W = load_weights()
    sd = hf.state_dict()
    bad = [k for k in W if k not in sd or not torch.equal(W[k], sd[k])]
    missing = [k for k in sd if k not in W]
    assert not bad and not missing, (bad[:3], missing[:3])
    assert not torch.equal(W["lm_head.weight"], W["model.embed_tokens.weight"]), "lm_head is untied"
    print(f"HF loaded in {t_load:.1f} s; {len(W)} tensors identical between HF state_dict and safetensors (bf16 -> fp32)")
    m = Olmicro(W, cfg)

    # ---- tokenization: bos_token is null and the post-processor adds nothing, so ids are the bare text ----
    hf_tok = AutoTokenizer.from_pretrained(str(DL), trust_remote_code=True)
    ids = tok.encode(PROMPT).ids
    assert ids == hf_tok(PROMPT).input_ids == tok.encode(PROMPT, add_special_tokens=False).ids
    print(f"prompt: {len(ids)} tokens, no BOS/EOS added (HF tokenizer agrees); first ids {ids[:6]}")

    # ---- prefill + STEPS greedy decode steps, both implementations stepping the same tokens ----
    def hf_run(seq, past=None, **kw):
        with torch.no_grad():
            return hf(input_ids=torch.tensor([seq]), past_key_values=past, use_cache=True, **kw)

    st = m.new_state()
    rows, hf_rows, greedy, times = [], [], [], []
    seq = list(ids)
    out = None
    print()
    print(f"{'step':>4} {'input':>8} {'cos':>12} {'1-cos':>9} {'max|diff|':>11} {'olmicro':>8} {'HF':>8} {'agree':>5} {'t olmicro':>10} {'t HF':>8}")
    for s in range(STEPS + 1):
        feed = seq if s == 0 else [greedy[-1]]
        t0 = time.time()
        lg = m.forward(feed, st)
        t_o = time.time() - t0
        t0 = time.time()
        out = hf_run(feed, out.past_key_values if out is not None else None)
        t_h = time.time() - t0
        hl = out.logits[0, -1]
        a, b = int(lg.argmax()), int(hl.argmax())
        greedy.append(a)
        rows.append(lg.numpy().astype(np.float32))
        hf_rows.append(hl)
        times.append((t_o, t_h))
        print(f"{s:>4} {('prefill' if s == 0 else greedy[-2]):>8} {cos(lg, hl):>12.9f} {1 - cos(lg, hl):>9.1e} {mx(lg, hl):>11.2e} {a:>8} {b:>8} {'yes' if a == b else 'NO':>5} {t_o:>9.2f}s {t_h:>7.2f}s")
    cosines = [cos(torch.from_numpy(r), h) for r, h in zip(rows, hf_rows)]
    hf_greedy = [int(h.argmax()) for h in hf_rows]
    n_agree = sum(a == b for a, b in zip(greedy, hf_greedy))
    print(f"greedy agreement {n_agree}/{len(greedy)}; min cosine {min(cosines):.9f}; "
          f"olmicro prefill {times[0][0]:.2f} s ({len(ids)} tokens), decode {np.mean([t[0] for t in times[1:]]) * 1e3:.0f} ms/token; "
          f"HF prefill {times[0][1]:.2f} s, decode {np.mean([t[1] for t in times[1:]]) * 1e3:.0f} ms/token")
    print("greedy continuation of the prompt:", repr(tok.decode(greedy)))

    # ---- state after prefill: the thing a GPU prefill must reproduce (HF cache vs olmicro State) ----
    st1 = m.new_state()
    tr = []
    m.forward(ids, st1, trace=tr)
    pre = hf_run(ids)
    c = pre.past_key_values
    print("\nstate after prefill, olmicro (recurrent) vs HF (chunked): max |diff| (scale = max |HF|)")
    print(f"{'layer':>5} {'kind':>6} {'S':>20} {'conv q':>10} {'conv k':>10} {'conv v':>10} {'K':>10} {'V':>10}")
    worst_state = 0.0
    for i, kind in enumerate(cfg["layer_types"]):
        L = st1.layers[i]
        if kind == "linear_attention":
            d = [mx(L["S"], c.recurrent_states[i][0])] + [mx(L[n], getattr(c, f"conv_states_{n[1]}")[i][0].T) for n in ("cq", "ck", "cv")]
            sc = float(c.recurrent_states[i].abs().max())
            worst_state = max(worst_state, d[0] / sc)
            print(f"{i:>5} {'delta':>6} {d[0]:>12.2e} ({sc:>5.1f}) {d[1]:>10.2e} {d[2]:>10.2e} {d[3]:>10.2e}")
        else:
            d = [mx(L["K"], c.key_cache[i][0]), mx(L["V"], c.value_cache[i][0])]
            print(f"{i:>5} {'attn':>6} {'':>20} {'':>10} {'':>10} {'':>10} {d[0]:>10.2e} {d[1]:>10.2e}")

    # ---- recurrent prefill vs HF chunked full-sequence logits, every position ----
    print("\nrecurrent prefill (olmicro) vs HF full-sequence chunked prefill, logits at every position:")
    long_ids = tok.encode(LONG).ids
    chunk_rows = []
    for name, seq_ids in (("prompt", ids), ("long", long_ids)):
        t0 = time.time()
        lo = m.forward(seq_ids, m.new_state(), all_logits=True)
        t_o = time.time() - t0
        t0 = time.time()
        with torch.no_grad():
            lh = hf(input_ids=torch.tensor([seq_ids]), use_cache=False).logits[0]
        t_h = time.time() - t0
        cs = torch.nn.functional.cosine_similarity(lo.double(), lh.double(), dim=-1)
        am = float((lo.argmax(-1) != lh.argmax(-1)).sum())
        chunk_rows.append((name, len(seq_ids), float(cs.min()), mx(lo, lh), int(am)))
        print(f"  {name:>6}: {len(seq_ids):>3} tokens ({-(-len(seq_ids) // 64)} chunk(s) of 64), min cosine over positions {float(cs.min()):.9f}, "
              f"max |diff| {mx(lo, lh):.2e}, argmax differs at {int(am)} positions; olmicro {t_o:.1f} s, HF {t_h:.1f} s")

    # ---- prefill == token-by-token feeding (the same state either way) ----
    sa, sb = m.new_state(), m.new_state()
    la = m.forward(ids, sa)
    for t in ids:
        lb = m.forward([t], sb)
    print(f"\nolmicro prefill vs the same {len(ids)} ids fed one at a time: cosine {cos(la, lb):.9f}, max |diff| {mx(la, lb):.2e}")
    sc = m.new_state()
    m.forward(ids[:20], sc)
    lc = m.forward(ids[20:], sc)
    print(f"olmicro prefill vs the same ids as a 20-token then a {len(ids) - 20}-token call: cosine {cos(la, lc):.9f}, max |diff| {mx(la, lc):.2e}")

    # ---- per-layer hidden states of the last prompt token vs HF ----
    # HF's hidden_states: the embed_norm output, each layer's output but the last, then the final-norm output
    with torch.no_grad():
        hs = hf(input_ids=torch.tensor([ids]), use_cache=False, output_hidden_states=True).hidden_states
    n = cfg["num_hidden_layers"]
    assert len(hs) == n + 1 and len(tr) == n + 2, (len(hs), len(tr))
    pairs = [(tr[j], hs[j][0, -1]) for j in range(n)] + [(tr[n + 1], hs[n][0, -1])]
    names = ["embed_norm"] + [f"layer{j}" for j in range(n - 1)] + ["final_norm"]
    print("per-layer hidden state of the last prompt token, max |diff| vs HF: "
          + " ".join(f"{nm} {mx(a, b):.1e}" for nm, (a, b) in zip(names, pairs)))
    assert all(mx(a, b) < 1e-4 for a, b in pairs)

    # ---- sanity read ----
    sids = tok.encode(SANITY).ids
    g, _ = m.greedy(sids, 29)
    print(f"\nsanity, olmicro greedy 30 tokens: {SANITY!r} + {tok.decode(g)!r}")
    hseq, hout, hg = list(sids), None, []
    for s in range(30):
        hout = hf_run(hseq if s == 0 else [hg[-1]], hout.past_key_values if hout is not None else None)
        hg.append(int(hout.logits[0, -1].argmax()))
    print(f"HF greedy 30 tokens identical: {hg == g}")

    # ---- fixture ----
    (ROOT / "test").mkdir(exist_ok=True)
    arr = np.stack(rows)
    arr.astype("<f4").tofile(ROOT / "test" / "logits.f32")
    keys = ["hidden_size", "intermediate_size", "num_hidden_layers", "layer_types", "vocab_size", "embed_scale",
            "rms_norm_eps", "embedding_norm_eps", "num_attention_heads", "num_key_value_heads", "head_dim",
            "linear_num_key_heads", "linear_num_value_heads", "linear_key_head_dim", "linear_value_head_dim",
            "linear_conv_kernel_dim", "linear_allow_neg_eigval", "eos_token_id"]
    fx_cfg = {k: cfg[k] for k in keys}
    fx_cfg.update(o_norm_eps=1e-5, l2norm_eps=1e-6, beta_scale=2.0, q_scale=cfg["linear_key_head_dim"] ** -0.5,
                  attn_scale=cfg["head_dim"] ** -0.5, rope=None, bos=None, tied_lm_head=False)
    top5 = [[[int(i), float(v)] for v, i in zip(*(x.tolist() for x in torch.topk(torch.from_numpy(r), 5)))] for r in rows]
    probe = [{"norm": float(h.norm()), "first8": [float(v) for v in h[:8]]} for h in tr]
    fx = {"prompt": PROMPT, "ids": ids, "greedy": greedy, "top5": top5, "config": fx_cfg,
          "logits": {"file": "logits.f32", "dtype": "float32 little endian", "shape": list(arr.shape),
                     "rows": "row 0 = last prefill position; row i = decode step i, which consumes greedy[i-1]"},
          "probe_after": ["embed_norm"] + [f"layer{i}" for i in range(cfg["num_hidden_layers"])] + ["final_norm"],
          "probe_last_prompt_token": probe}
    (ROOT / "test" / "fixture.json").write_text(json.dumps(fx))
    print(f"\nwrote test/fixture.json and test/logits.f32 {tuple(arr.shape)} ({arr.nbytes} bytes)")

    ok = min(cosines) >= COS_MIN and n_agree == len(greedy)
    print("PASS" if ok else f"FAIL: min cosine {min(cosines)} (need >= {COS_MIN}), greedy {n_agree}/{len(greedy)}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
