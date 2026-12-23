"""Round 7: EmbeddingGemma 2 vectors and UCE Gemma concept scores for the pinned memories.

Uses only the weights and tokenizer of klpeng/uce-gemma @ 250b1e7e (none of its code);
`parity` compares this implementation with the package's example_outputs.json.

  python3 uce_encode.py PKG parity
  python3 uce_encode.py PKG encode {full|512}   -> data/eg2_{view}.npy, data/uce_{view}.npz (top-128 sigmoid)
"""
import json, sys, time
from pathlib import Path
import numpy as np
import scipy.sparse as sp
import torch
from safetensors.torch import load_file
from common import DATA

PROMPT, TOPK, CUT, LIMIT = "title: none | text: ", 128, 0.92278, 8192
PLACEHOLDERS = (258880, 258884, 258881)


def load(pkg):
    from transformers import AutoTokenizer, EmbeddingGemma2TextModel
    d = Path(pkg) / "gemma_embedder"
    tok = AutoTokenizer.from_pretrained(d, local_files_only=True)
    return tok, EmbeddingGemma2TextModel.from_pretrained(d, dtype=torch.bfloat16, local_files_only=True).eval()


@torch.inference_mode()
def embed(tok, model, texts, limit):
    b = tok([PROMPT + t for t in texts], padding=True, truncation=True, max_length=limit, return_tensors="pt")
    ids, mask = b["input_ids"], b["attention_mask"]
    for p in PLACEHOLDERS:
        ids = ids.masked_fill(ids == p, tok.pad_token_id)
    h = model(input_ids=ids, attention_mask=mask).last_hidden_state
    m = mask.unsqueeze(-1).to(h.dtype)
    v = (h * m).sum(1) / m.sum(1)
    for _ in range(2):
        v = torch.nn.functional.normalize(v, dim=1)
    v = v.float().numpy()
    return v / np.linalg.norm(v, axis=1, keepdims=True)


@torch.inference_mode()
def concepts(pkg, V):
    w = load_file(str(Path(pkg) / "encoder.safetensors"))
    vals, idx = (torch.from_numpy(V) @ w["weight"].T + w["bias"]).topk(TOPK, dim=1)
    return sp.csr_matrix((torch.sigmoid(vals).numpy().ravel(), idx.numpy().ravel(),
                          np.arange(0, vals.numel() + 1, TOPK)), shape=(len(V), w["weight"].shape[0]))


def parity(pkg):
    tok, model = load(pkg)
    out = []
    for e in json.loads((Path(pkg) / "example_outputs.json").read_text())["examples"]:
        row = concepts(pkg, embed(tok, model, [e["text"]], LIMIT))
        mine = set(row.indices[row.data > CUT].tolist()); ref = set(e["active_concept_ids"])
        got = dict(zip(row.indices.tolist(), row.data.tolist()))
        err = max(abs(got.get(c["concept_id"], 0) - c["activation"]) for c in e["continuous_top10"])
        out.append({"ref": len(ref), "mine": len(mine), "shared": len(ref & mine), "max_abs_err_top10": err})
        print(out[-1])
    (DATA.parent / "results" / "uce_parity.json").write_text(json.dumps(out, indent=1))


def encode(pkg, view):
    tok, model = load(pkg)
    limit = LIMIT if view == "full" else int(view)
    texts = json.loads((DATA / "texts.json").read_text())["texts"]
    n = np.array([len(x) for x in tok([PROMPT + t for t in texts])["input_ids"]])
    order = np.argsort(np.minimum(n, limit), kind="stable")
    parts = DATA / f"eg2_{view}_parts"; parts.mkdir(exist_ok=True)
    batches, cur = [], []
    for i in order:                      # length-sorted, at most 8k padded tokens a batch
        if cur and (len(cur) + 1) * min(n[i], limit) > 8192:
            batches.append(cur); cur = []
        cur.append(int(i))
    batches.append(cur)
    V, t0 = np.zeros((len(texts), 768), np.float32), time.time()
    for b, ix in enumerate(batches):
        p = parts / f"{b:05d}.npy"
        if not p.exists():
            np.save(p, embed(tok, model, [texts[i] for i in ix], limit))
        V[ix] = np.load(p)
        if b % 20 == 0:
            print(f"{view} batch {b}/{len(batches)} {time.time() - t0:.0f}s", flush=True)
    assert np.allclose(np.linalg.norm(V, axis=1), 1, atol=1e-4)
    np.save(DATA / f"eg2_{view}.npy", V)
    U = concepts(pkg, V); sp.save_npz(DATA / f"uce_{view}.npz", U)
    act = np.asarray((U > CUT).sum(1)).ravel()
    meta = {"view": view, "n": len(texts), "n_truncated": int((n > limit).sum()), "seconds": round(time.time() - t0),
            "active_per_memory_mean": float(act.mean()), "active_per_memory_median": float(np.median(act)),
            "distinct_active_concepts": int(len(np.unique(U.indices[U.data > CUT])))}
    (DATA.parent / "results" / f"uce_encode_{view}.json").write_text(json.dumps(meta, indent=1)); print(meta)


if __name__ == "__main__":
    torch.set_num_threads(4)
    parity(sys.argv[1]) if sys.argv[2] == "parity" else encode(sys.argv[1], sys.argv[3])
