"""Single-token distill: run each of Shimmer's 30,000 WordPiece tokens through EmbeddingGemma-2 (ONNX, CPU).

Saves, per token, the model's pooled sentence embedding and the mean last hidden state over the word's own Gemma
tokens. Continuation pieces (##x) are embedded as the bare string x. Checkpoints every chunk to cache/.
    python3 -I distill_vocab.py --model /home/user/models/eg2 --prompt "title: none | text: "
"""
import argparse, json, sys
from pathlib import Path
import numpy as np, onnxruntime as ort
from tokenizers import Tokenizer
from huggingface_hub import hf_hub_download

ap = argparse.ArgumentParser(); ap.add_argument("--model", required=True); ap.add_argument("--prompt", default="title: none | text: ")
ap.add_argument("--tag", default="doc"); ap.add_argument("--chunk", type=int, default=500); a = ap.parse_args()
OUT = Path(__file__).resolve().parent / "cache" / f"eg2_{a.tag}"; OUT.mkdir(parents=True, exist_ok=True)
vocab = json.load(open(hf_hub_download("minishlab/shimmer", "tokenizer.json")))["model"]["vocab"]
words = [None] * len(vocab)
for w, i in vocab.items(): words[i] = w
words = [w[2:] if w.startswith("##") else w for w in words]
tok = Tokenizer.from_file(a.model + "/tokenizer.json")
so = ort.SessionOptions(); so.intra_op_num_threads = 4
sess = ort.InferenceSession(a.model + "/onnx/model.onnx", so, providers=["CPUExecutionProvider"])
Z = np.zeros((0, 512), np.float32)
npre = len(tok.encode(a.prompt.rstrip()).ids) - 1  # prompt ids incl <bos>, excl <eos> (trailing space joins the word)
for c in range(0, len(words), a.chunk):
    f = OUT / f"{c:06d}.npz"
    if f.exists(): continue
    batch = words[c:c + a.chunk]; es = tok.encode_batch([a.prompt + w for w in batch])
    L = max(len(e.ids) for e in es); ids = np.zeros((len(es), L), np.int64); am = np.zeros_like(ids)
    for i, e in enumerate(es): ids[i, :len(e.ids)] = e.ids; am[i, :len(e.ids)] = 1
    pooled, wordmean, nt = [], [], []
    for b in range(0, len(es), 125):
        h, se = sess.run(None, {"input_ids": ids[b:b+125], "attention_mask": am[b:b+125], "image_features": Z, "video_features": Z, "audio_features": Z})
        pooled.append(se)
        for j in range(h.shape[0]):
            n = int(am[b + j].sum()); seg = h[j, npre:n - 1]  # word tokens only (exclude prompt and <eos>)
            if len(seg) == 0: seg = h[j, :n]
            wordmean.append(seg.mean(0)); nt.append(n - 1 - npre)
    np.savez(f, pooled=np.concatenate(pooled).astype(np.float32), wordmean=np.stack(wordmean).astype(np.float32), ntok=np.array(nt))
    print(c, flush=True)
print("done", flush=True)
