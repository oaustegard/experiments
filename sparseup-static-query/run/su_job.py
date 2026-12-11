"""SparseUp v2 encodes for the static-query experiment: a library, and a Kaggle GPU job when run as a script.

Library: `SU` loads `Linkup-Platform/linkup-sparseup-embed-v2` into transformers' built-in
ModernBertForMaskedLM (no remote code) and applies the SPLADE head the way `sparseup-v2/pack/ref.py` does,
in padded batches:

    w = log1p(relu(logits - shift) / sigma)     per position
    keep the 12 largest w of each position
    drop prefix-token positions ("[Q]" / "[D]"), keep [CLS] and [SEP]
    v = max over positions, then max over vocabulary entries that fold together

Job (`MODE` below is set by the pusher): writes under OUT
    <set>_docs.npz, <set>_queries.npz   CSR fp32 vectors for scifact, nfcorpus, fiqa, arguana
    <set>_meta.npz                      document ids, query ids, query token ids
    fit.npz                             per-token sums for the tables, from MS MARCO queries
    single.npz                          every vocabulary token encoded alone as a query
    heldout.npz                         5,000 held-out MS MARCO queries: token ids and encoder vectors
    info.json                           counts, timings, prefix ids
"""
import json
import os
import sys
import time
from pathlib import Path

MODE = "smoke"          # smoke | full
OUT = os.environ.get("SU_OUT", "/kaggle/working")
MODEL = "Linkup-Platform/linkup-sparseup-embed-v2"
HEAD_KEYS = ("logit_shift", "logit_sigma", "position_top_k", "vocab_fold", "query_prefix", "document_prefix",
             "add_prefix_space", "query_max_length", "doc_max_length", "auto_map", "architectures")
SETS = ["scifact", "nfcorpus", "arguana", "fiqa"]


class SU:
    def __init__(self, src=MODEL, device="cpu", threads=None):
        import torch
        from safetensors.torch import load_file
        from transformers import AutoTokenizer, ModernBertConfig, ModernBertForMaskedLM
        if threads:
            torch.set_num_threads(threads)
        src = Path(src)
        if not (src / "config.json").exists():
            from huggingface_hub import snapshot_download
            src = Path(snapshot_download(str(src), allow_patterns=["*.json", "*.safetensors", "*.txt"]))
        raw = json.loads((src / "config.json").read_text())
        self.cfg = {k: raw[k] for k in HEAD_KEYS if k in raw}
        conf = ModernBertConfig(**{k: v for k, v in raw.items() if k not in HEAD_KEYS})
        conf._attn_implementation = "sdpa"
        self.model = ModernBertForMaskedLM(conf).eval()
        sd = load_file(str(src / "model.safetensors"))
        self.fold = sd.pop("vocab_fold_index").long()
        missing, unexpected = self.model.load_state_dict(sd, strict=False)
        if unexpected or set(missing) - {"decoder.weight"}:
            raise RuntimeError(f"state dict mismatch: missing {missing}, unexpected {unexpected}")
        self.model.tie_weights()
        self.dev = torch.device(device)
        if self.dev.type == "cuda":
            torch.backends.cuda.matmul.allow_tf32 = False
            torch.backends.cudnn.allow_tf32 = False
        self.model.to(self.dev)
        self.fold = self.fold.to(self.dev)
        self.tok = AutoTokenizer.from_pretrained(str(src))
        self.V = conf.vocab_size
        self.k = int(self.cfg.get("position_top_k") or 12)
        self.pad = self.tok.pad_token_id
        assert self.cfg.get("vocab_fold"), "this code assumes the folded vocabulary"

    def tokenize(self, text, kind, max_length=512):
        prefix = self.cfg["query_prefix"] if kind == "query" else self.cfg["document_prefix"]
        if self.cfg.get("add_prefix_space") and not text.startswith(" "):
            text = " " + text
        enc = self.tok(prefix + text, truncation=True, max_length=max_length,
                       return_offsets_mapping=True, return_special_tokens_mask=True)
        pool = [int(not (prefix and o[0] < len(prefix) and not s))
                for o, s in zip(enc["offset_mapping"], enc["special_tokens_mask"])]
        return enc["input_ids"], pool

    def rows(self, ids_list, pool_list):
        """Padded batch -> (vals [B,L,k], folded dims [B,L,k], ids [B,L], keep [B,L]); vals are 0 where dropped."""
        import torch
        B, L = len(ids_list), max(map(len, ids_list))
        ids = torch.full((B, L), self.pad, dtype=torch.long)
        att = torch.zeros((B, L), dtype=torch.long)
        keep = torch.zeros((B, L), dtype=torch.float32)
        for i, (a, p) in enumerate(zip(ids_list, pool_list)):
            ids[i, : len(a)] = torch.tensor(a)
            att[i, : len(a)] = 1
            keep[i, : len(a)] = torch.tensor(p, dtype=torch.float32)
        ids, att, keep = ids.to(self.dev), att.to(self.dev), keep.to(self.dev)
        with torch.inference_mode():
            logits = self.model(input_ids=ids, attention_mask=att).logits.float()
            top, idx = logits.topk(self.k, dim=-1)              # the transform below is monotone in the logit
            del logits
            vals = torch.log1p(torch.relu(top - self.cfg["logit_shift"]) / self.cfg["logit_sigma"]) * keep[..., None]
            f = self.fold[idx]
            # two entries of one position can fold to the same dimension: keep the larger (the earlier one)
            dup = (f[..., :, None] == f[..., None, :]).tril(-1).any(-1)
            vals = vals * (~dup)
        return vals, f, ids, keep

    def pooled(self, vals, f):
        import torch
        B = vals.shape[0]
        out = torch.zeros((B, self.V), dtype=torch.float32, device=self.dev)
        return out.scatter_reduce(1, f.reshape(B, -1), vals.reshape(B, -1), reduce="amax", include_self=True)

    def batches(self, toks, budget):
        order = sorted(range(len(toks)), key=lambda i: len(toks[i][0]))
        i = 0
        while i < len(order):
            L = len(toks[order[i]][0])
            j = i
            while j < len(order) and (j - i + 1) * max(L, len(toks[order[j]][0])) <= budget:
                L = max(L, len(toks[order[j]][0]))
                j += 1
            j = max(j, i + 1)
            yield order[i:j]
            i = j

    def encode_tok(self, toks, budget=8192, log=None, each=None):
        """toks: list of (ids, pool) -> CSR [N, V]. `each(batch_indices, vals, f, ids, keep, pooled)` sees every batch."""
        import numpy as np
        import scipy.sparse as sp
        parts, t0, done = {}, time.time(), 0
        for b in self.batches(toks, budget):
            vals, f, ids, keep = self.rows([toks[i][0] for i in b], [toks[i][1] for i in b])
            v = self.pooled(vals, f)
            if each:
                each(b, vals, f, ids, keep, v)
            m = sp.csr_matrix(v.cpu().numpy())
            for r, i in enumerate(b):
                parts[i] = m[r]
            done += len(b)
            if log and (done // 2000) != ((done - len(b)) // 2000):
                print(log, done, "/", len(toks), f"{done / (time.time() - t0):.1f}/s", flush=True)
        return sp.vstack([parts[i] for i in range(len(toks))]).tocsr().astype(np.float32)

    def encode(self, texts, kind, max_length=512, **kw):
        return self.encode_tok([self.tokenize(t, kind, max_length) for t in texts], **kw)


def pack_ids(toks):
    import numpy as np
    flat = np.concatenate([np.asarray(a, dtype=np.int32) for a, _ in toks])
    pool = np.concatenate([np.asarray(p, dtype=np.int8) for _, p in toks])
    off = np.cumsum([0] + [len(a) for a, _ in toks]).astype(np.int64)
    return {"ids": flat, "pool": pool, "off": off}


def load_beir(name):
    from datasets import load_dataset
    ds = f"mteb/{name}"
    corpus = load_dataset(ds, "corpus")["corpus"]
    queries = load_dataset(ds, "queries")["queries"]
    qrels = load_dataset(ds, "default")["test"]
    qrel = {}
    for r in qrels:
        qrel.setdefault(str(r["query-id"]), {})[str(r["corpus-id"])] = int(r["score"])
    qtext = {str(r["_id"]): r["text"] for r in queries}
    qids = [q for q in qrel if any(v > 0 for v in qrel[q].values()) and q in qtext]
    dids = [str(r["_id"]) for r in corpus]
    dtext = [((r["title"] or "") + " " + (r["text"] or "")).strip() for r in corpus]
    return dids, dtext, qids, [qtext[q] for q in qids], qrel


class Fit:
    """Per-token sums over query positions: rows for the expansion table, own-dimension weights for the weight table."""

    def __init__(self, su):
        import torch
        self.su, self.V = su, su.V
        self.keys, self.vals = [], []
        self.count = torch.zeros(su.V, dtype=torch.float64, device=su.dev)
        self.own = torch.zeros(su.V, dtype=torch.float64, device=su.dev)

    def add(self, b, vals, f, ids, keep, pooled):
        import torch
        on = keep > 0                                            # real, non-prefix positions (CLS and SEP included)
        t = ids[on]
        self.count.index_add_(0, t, torch.ones_like(t, dtype=torch.float64))
        own = pooled.gather(1, self.su.fold[ids])[on]            # encoder weight on each token's own dimension
        self.own.index_add_(0, t, own.double())
        v, d = vals[on], f[on]                                   # [P, k]
        nz = v > 0
        self.keys.append((t[:, None].expand_as(d)[nz] * self.V + d[nz]).cpu())
        self.vals.append(v[nz].double().cpu())

    def result(self):
        import numpy as np
        import torch
        keys, inv = torch.unique(torch.cat(self.keys), return_inverse=True)
        s = torch.zeros(len(keys), dtype=torch.float64).index_add_(0, inv, torch.cat(self.vals))
        return {"keys": keys.numpy(), "sums": s.numpy().astype(np.float32), "count": self.count.cpu().numpy().astype(np.int64),
                "own_sum": self.own.cpu().numpy().astype(np.float32)}


def main():
    import subprocess
    if os.path.isdir("/kaggle"):
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "transformers==5.24.1", "datasets"], check=True)
    import numpy as np
    import scipy.sparse as sp
    import torch
    from datasets import load_dataset

    smoke = MODE == "smoke"
    stages = os.environ.get("SU_STAGES", "single,fit,beir").split(",")   # a CPU run can do the table stages alone
    out = Path(OUT)
    out.mkdir(parents=True, exist_ok=True)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    print("torch", torch.__version__, "device", dev, torch.cuda.get_device_name(0) if dev == "cuda" else "", "mode", MODE, flush=True)
    su = SU(os.environ.get("SU_SRC", MODEL), dev)
    budget = 8192 if dev == "cuda" else 2048
    info = {"mode": MODE, "device": dev, "V": su.V, "k": su.k, "cfg": {k: v for k, v in su.cfg.items() if k not in ("auto_map",)}, "sets": {}}
    np.save(out / "fold.npy", su.fold.cpu().numpy().astype(np.int32))

    # prefix ids, for building one-token queries
    ids, pool = su.tokenize("x", "query")
    cls, sep = ids[0], ids[-1]
    prefix = [i for i, p in zip(ids, pool) if p == 0]
    info.update(cls=cls, sep=sep, query_prefix_ids=prefix)
    print("query template", ids, pool, flush=True)

    if "single" in stages:
        # 1. one-token queries for the whole vocabulary
        t0 = time.time()
        vocab = list(range(su.V))[: 500 if smoke else su.V]
        toks = [([cls] + prefix + [t] + [sep], [1] + [0] * len(prefix) + [1, 1]) for t in vocab]
        at = 1 + len(prefix)
        S_val = np.zeros((len(vocab), su.k), dtype=np.float32)
        S_dim = np.zeros((len(vocab), su.k), dtype=np.int32)
        S_own = np.zeros(len(vocab), dtype=np.float32)

        def grab(b, vals, f, ids, keep, pooled):
            S_val[b] = vals[:, at].cpu().numpy()
            S_dim[b] = f[:, at].cpu().numpy()
            S_own[b] = pooled.gather(1, su.fold[ids[:, at]][:, None])[:, 0].cpu().numpy()

        su.encode_tok(toks, budget, log="single", each=grab)
        np.savez_compressed(out / "single.npz", val=S_val, dim=S_dim, own=S_own)
        info["single_s"] = round(time.time() - t0, 1)
        print("single done", info["single_s"], "s", flush=True)

    if "fit" in stages:
        # 2. fitting statistics from MS MARCO queries
        t0 = time.time()
        q = load_dataset("mteb/msmarco", "queries")["queries"]
        rng = np.random.default_rng(0)
        n_fit, n_held = (2000, 300) if smoke else (200000, 5000)
        pick = rng.permutation(len(q))[: n_fit + n_held]
        texts = [q[int(i)]["text"] for i in pick]
        toks = [su.tokenize(t, "query") for t in texts]
        fit = Fit(su)
        su.encode_tok(toks[:n_fit], budget, log="fit", each=fit.add)
        np.savez_compressed(out / "fit.npz", **fit.result())
        H = su.encode_tok(toks[n_fit:], budget)
        sp.save_npz(out / "heldout_vec.npz", H)
        np.savez_compressed(out / "heldout.npz", **pack_ids(toks[n_fit:]))
        info.update(fit_queries=n_fit, heldout=n_held, msmarco_queries=len(q), fit_s=round(time.time() - t0, 1))
        print("fit done", info["fit_s"], "s", flush=True)
        (out / "info.json").write_text(json.dumps(info, indent=1))

    # 3. BEIR documents and queries, smallest corpus first, each written as it finishes
    for name in (SETS[:1] if smoke else SETS) if "beir" in stages else []:
        t0 = time.time()
        dids, dtext, qids, qtext, _ = load_beir(name)
        if smoke:
            dids, dtext, qids, qtext = dids[:400], dtext[:400], qids[:100], qtext[:100]
        qt = [su.tokenize(t, "query") for t in qtext]
        Q = su.encode_tok(qt, budget)
        sp.save_npz(out / f"{name}_queries.npz", Q)
        np.savez_compressed(out / f"{name}_meta.npz", dids=np.array(dids), qids=np.array(qids), **pack_ids(qt))
        D = su.encode(dtext, "document", 512, budget=budget, log=name)
        sp.save_npz(out / f"{name}_docs.npz", D)
        info["sets"][name] = {"docs": len(dids), "queries": len(qids), "doc_nnz": round(D.getnnz() / D.shape[0], 1),
                              "query_nnz": round(Q.getnnz() / Q.shape[0], 1), "seconds": round(time.time() - t0, 1)}
        print(name, info["sets"][name], flush=True)
        (out / "info.json").write_text(json.dumps(info, indent=1))
    print("ALL DONE", flush=True)


if __name__ == "__main__":
    main()
