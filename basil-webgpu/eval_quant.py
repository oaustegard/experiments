"""Single-pass parity of a quantized graph against fp32 on real decode states.

    python3 eval_quant.py --make-probes          # once, with the fp32 graph
    python3 eval_quant.py --model X.onnx [...]

Probes: one question, prompt cached with fp32, then the first answer block is
denoised stepwise with fp32; the feeds of 6 of its 32 passes are replayed
through the model under test (same past KV, latent, noise).
"""
import argparse
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prompt import PromptBuilder  # noqa: E402
from stepwise import BLOCK, DIM, KV_OUT, Stepper, generate_stepwise  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--make-probes", action="store_true")
ap.add_argument("--fp32", default="/home/user/basil-artifacts/basil1b_step_fp32.onnx")
ap.add_argument("--probes", default="/home/user/basil-artifacts/probes.npz")
ap.add_argument("--ckpt", default="/home/user/basil-artifacts/hf")
ap.add_argument("--model", nargs="*", default=[])
a = ap.parse_args()
STEPS = (0, 6, 12, 18, 24, 31)

if a.make_probes:
    pb = PromptBuilder(Path(a.ckpt) / "tokenizer" / "tokenizer.json")
    prompt = pb.build("A shop sells pencils at 3 dollars each. Mia buys 7 pencils and a 4 dollar eraser. How much does she pay?", think=False)
    st = Stepper(a.fp32)
    rec = {}
    orig = st.denoise

    def spy(xt, sigma, latent, noise):
        out = orig(xt, sigma, latent, noise)
        i = spy.n
        if i in STEPS:
            rec.update({f"xt{i}": xt.copy(), f"sigma{i}": sigma, f"latent{i}": latent, f"noise{i}": noise,
                        f"token{i}": out[0], f"prob{i}": out[1], f"ent{i}": out[2], f"lat_out{i}": out[3]})
        spy.n += 1
        return out
    spy.n = 0
    st.denoise = spy
    toks = generate_stepwise(st, prompt, BLOCK, pb.ids["im_end"], pb.ids["pad"], np.random.default_rng(7))
    print("fp32 first block:", repr(pb.decode(toks)))
    rec.update({f"kv{j}": k for j, k in enumerate(st.kv)})
    # one extend pass, for KV parity
    ids = np.array(toks + [pb.ids["pad"]] * (BLOCK - len(toks)))
    nz = np.random.default_rng(8).standard_normal((1, BLOCK, DIM), dtype=np.float32)
    st.extend(ids, nz)
    rec.update(ext_ids=ids, ext_noise=nz, lo=st.cache_len - BLOCK)
    rec.update({f"ext_kv{j}": k[:, :, -BLOCK:] for j, k in enumerate(st.kv)})
    np.savez(a.probes, **rec)

P = np.load(a.probes)
for path in a.model:
    st = Stepper(path)
    st.kv = [P[f"kv{j}"] for j in range(58)]
    st.cache_len = int(P["lo"])
    tok_ok, pick_ok, dp, de, dl, conf_ok, mdp = [], [], [], [], [], [], []
    for i in STEPS:
        token, prob, ent, lat = st.denoise(P[f"xt{i}"], float(P[f"sigma{i}"]), P[f"latent{i}"], P[f"noise{i}"])
        tok_ok.append((token == P[f"token{i}"]).mean())
        # the stepwise decision: best-probability position (ignoring which are frozen) and its token
        j0, j1 = int(P[f"prob{i}"][0].argmax()), int(prob[0].argmax())
        pick_ok.append(j0 == j1 and token[0, j1] == P[f"token{i}"][0, j0])
        conf = P[f"prob{i}"] >= 0.5  # positions fp32 is confident about
        conf_ok.append((token == P[f"token{i}"])[conf])
        mdp.append(np.abs(prob - P[f"prob{i}"]).mean())
        dp.append(np.abs(prob - P[f"prob{i}"]).max())
        de.append(np.abs(ent - P[f"ent{i}"]).mean())
        dl.append(np.linalg.norm(lat - P[f"lat_out{i}"]) / np.linalg.norm(P[f"lat_out{i}"]))
    sec = np.mean(st.pass_seconds)
    kv = st.sess.run(KV_OUT, st._feeds(P["ext_ids"], st.cache_len, 0.0, np.zeros((1, BLOCK, DIM), np.float32), P["ext_noise"]))
    dk = np.mean([np.linalg.norm(k[:, :, -BLOCK:] - P[f"ext_kv{j}"]) / np.linalg.norm(P[f"ext_kv{j}"]) for j, k in enumerate(kv)])
    print(f"{Path(path).name:40s} top1 agree {np.mean(tok_ok):.3f} (p>=.5: {np.concatenate(conf_ok).mean():.3f} of {np.concatenate(conf_ok).size})  pick agree {np.mean(pick_ok):.2f}  max|dprob| {np.max(dp):.3f} mean {np.mean(mdp):.4f} "
          f"mean|dH| {np.mean(de):.3f}  latent rel err {np.mean(dl):.3f}  KV rel err {dk:.3f}  {sec:.2f} s/pass", flush=True)
