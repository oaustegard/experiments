"""Host-side decoding loop over the ONNX step graph: a port of the reference
`generate_stepwise` (samplers.py) + `extend_cache` / `forward_block`
(fast_engine.py). This file is the executable form of CONTRACT.md.
"""
import time

import numpy as np
import onnxruntime as ort

N_STEPS, BLOCK, DIM, HEADS, HEAD_DIM, VOCAB = 29, 32, 2048, 32, 64, 65536
NOISE_EPS = 1e-3
KV_IN = [f"past_key_values.{i}.{k}" for i in range(N_STEPS) for k in ("key", "value")]
KV_OUT = [f"present.{i}.{k}" for i in range(N_STEPS) for k in ("key", "value")]
HEAD_OUT = ["token", "prob", "entropy", "latent_out"]


def alphas():
    """alpha_t on the 33-point grid t = linspace(1, 0, 33); pass `step` uses alphas()[step]."""
    t = np.linspace(1.0, 0.0, BLOCK + 1, dtype=np.float32)
    return (NOISE_EPS + (1.0 - NOISE_EPS) * (1.0 - t)).astype(np.float32)


class Stepper:
    def __init__(self, model_path, threads=4):
        so = ort.SessionOptions()
        so.intra_op_num_threads = threads
        self.sess = ort.InferenceSession(model_path, so, providers=["CPUExecutionProvider"])
        # KV slots follow the graph: 2 + 5S + 7 executed steps for S loops (29 at S=4)
        self.kv_in = [i.name for i in self.sess.get_inputs() if i.name.startswith("past_key_values.")]
        self.kv_out = [n.replace("past_key_values.", "present.") for n in self.kv_in]
        self.reset()
        self.pass_seconds = []

    def reset(self):
        self.kv = [np.zeros((1, HEADS, 0, HEAD_DIM), np.float32) for _ in self.kv_in]
        self.cache_len = 0

    def _feeds(self, ids, lo, sigma, latent, noise):
        f = {"input_ids": np.asarray(ids, np.int64).reshape(1, BLOCK),
             "positions": np.arange(lo, lo + BLOCK, dtype=np.int64)[None],
             "sigma": np.array([sigma], np.float32), "latent": latent, "loop_noise": noise}
        f.update(zip(self.kv_in, self.kv))
        return f

    def extend(self, ids, noise):
        """Clean pass over one committed block at positions cache_len..cache_len+31:
        sigma 0, zero latent; keep only the KV."""
        t = time.time()
        z = np.zeros((1, BLOCK, DIM), np.float32)
        self.kv = self.sess.run(self.kv_out, self._feeds(ids, self.cache_len, 0.0, z, noise))
        self.cache_len += BLOCK
        self.pass_seconds.append(time.time() - t)

    def denoise(self, xt, sigma, latent, noise):
        """Noisy pass over the block at positions cache_len..cache_len+31; the cache is not touched."""
        t = time.time()
        out = self.sess.run(HEAD_OUT, self._feeds(xt, self.cache_len, sigma, latent, noise))
        self.pass_seconds.append(time.time() - t)
        return out


def generate_stepwise(stepper, prompt, max_new_tokens, stop_id, pad_id, rng, on_pass=None):
    """One token committed per pass. `prompt` must be block-aligned (len % 32 == 0)."""
    p_len = len(prompt)
    assert p_len % BLOCK == 0
    end_pos = p_len + max_new_tokens
    x0 = np.full(end_pos + BLOCK, pad_id, np.int64)
    x0[:p_len] = prompt
    al = alphas()
    stepper.reset()
    gauss = lambda: rng.standard_normal((1, BLOCK, DIM), dtype=np.float32)  # noqa: E731
    generated = []
    for b in range(p_len // BLOCK, (end_pos - 1) // BLOCK + 1):
        lo, hi = b * BLOCK, (b + 1) * BLOCK
        while stepper.cache_len < lo:
            c = stepper.cache_len
            stepper.extend(x0[c:c + BLOCK], gauss())
        cols = np.arange(lo, hi)
        valid = (cols >= p_len) & (cols < end_pos)
        n_valid = int(valid.sum())
        xt = np.where(valid, rng.integers(0, VOCAB, BLOCK), x0[lo:hi])
        frozen = np.zeros(BLOCK, bool)
        latent = np.zeros((1, BLOCK, DIM), np.float32)  # first pass of a block: no latent
        for step in range(n_valid):
            sigma = -np.log(max(al[step], 1e-12))
            token, prob, _, latent = stepper.denoise(xt, sigma, latent, gauss())
            score = np.where(valid & ~frozen, prob[0], -np.inf)
            pick = int(score.argmax())
            xt[pick] = token[0, pick]
            frozen[pick] = True
            if on_pass:
                on_pass(b, step, xt)
        x0[lo:hi] = np.where(valid, xt, x0[lo:hi])
        toks = x0[max(p_len, lo):min(end_pos, hi)].tolist()
        if stop_id in toks:
            generated.extend(toks[:toks.index(stop_id)])
            break
        generated.extend(toks)
    return generated
