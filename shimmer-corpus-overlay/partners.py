"""Shimmer beside and fused with other first stages on SciFact and NFCorpus.

    python3 partners.py <scifact|nfcorpus> [arm ...]     # no arm: every arm

Score matrices (queries x documents) are cached in cache/<set>/. Fusion weights come from dev queries; test is
scored once. Writes results/partners_<set>.json and results/perq/partners_<set>.npz.

Arms
  shimmer, bm25                the published Shimmer model and Lucene BM25, as in shimmer/eval
  shimmer_agent                Shimmer with the agent-written overlay at its dev-chosen settings (results/<set>.json)
  ettin128, ettin512           the packed Ettin-17m embedder, one vector per text, first 128 or 512 tokens
  ettin128_lora, ettin512_lora the same with the text-only rank-2 adapter trained on this corpus (adapters/)
  ettin_maxsim128              the same embedder's 256-d token states scored by MaxSim, no training
  late17                       mxbai-edge-colbert-v0-17m, a late-interaction model built on Ettin-17m
"""
import json
import sys
import time

import numpy as np
import torch
from lib import (
    HERE,
    RESULTS,
    ROOT,
    bm25_scores,
    build_model,
    delta,
    load_overlay,
    load_set,
    load_shimmer,
    per_query,
    r4,
    score,
    zfuse,
)
from run_overlay import Bench, keep_edges  # noqa: F401

sys.path.insert(0, str(ROOT / "embed-lora-creator" / "run"))
from model import (
    QUERY_PROMPT,
    Embedder,
    Package,
    collate,
    embed,
    load_adapter,
)

PKG = ROOT / "embed-lora-creator" / "out" / "e17c-t4-w8L63"
ARMS = ("shimmer", "bm25", "shimmer_agent", "ettin128", "ettin128_lora", "ettin512", "ettin512_lora", "ettin_maxsim128", "late17")
WEIGHTS = (0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0)
SPLITS = ("dev", "test")


def ids_of(tok, text, limit, prompt=""):
    ids = tok.encode(prompt + text).ids
    return ids[:limit - 1] + ids[-1:] if len(ids) > limit else ids


def maxsim(QT, qoff, T, off):
    """Sum over a query's tokens of the best dot product with any token of the document. Tokens are unit vectors."""
    T = torch.from_numpy(T); starts = off[:-1]
    out = np.zeros((len(qoff) - 1, len(off) - 1), np.float32)
    for i in range(len(qoff) - 1):
        s = (torch.from_numpy(QT[qoff[i]:qoff[i + 1]]) @ T.T).numpy()
        out[i] = np.maximum.reduceat(s, starts, axis=1).sum(0)
    return out


def flatten(rows):
    off = np.concatenate([[0], np.cumsum([len(r) for r in rows])]).astype(np.int64)
    return np.concatenate(rows).astype(np.float32), off


def ettin_single(ds, limit, adapter):
    pkg = Package(PKG); tok = pkg.tokenizer()
    model = load_adapter(adapter, pkg)[0] if adapter else Embedder(pkg, rank=0)
    D = embed(model, [ids_of(tok, d, limit) for d in ds["docs"]], bs=32)
    return {sp: (embed(model, [ids_of(tok, q, limit, QUERY_PROMPT) for q in ds[sp]["queries"]]) @ D.T).numpy() for sp in SPLITS}


@torch.no_grad()
def ettin_tokens(model, seqs, keep=None, bs=32):
    """Unit 256-d token states per text; keep[i] = (first, last) slices a text's tokens (default: all but the two specials)."""
    out = [None] * len(seqs); order = sorted(range(len(seqs)), key=lambda i: len(seqs[i]))
    for a in range(0, len(order), bs):
        idx = order[a:a + bs]; ids, lens = collate([seqs[j] for j in idx])
        h, _ = model.hidden(ids, lens); h = torch.nn.functional.normalize(h.float(), dim=-1).numpy()
        for b, j in enumerate(idx):
            lo, hi = keep[j] if keep else (1, len(seqs[j]) - 1)
            out[j] = h[b, lo:hi]
    return out


def ettin_maxsim(ds, limit):
    pkg = Package(PKG); tok = pkg.tokenizer(); model = Embedder(pkg, rank=0)
    T, off = flatten(ettin_tokens(model, [ids_of(tok, d, limit) for d in ds["docs"]]))
    out = {}
    for sp in SPLITS:
        seqs = [ids_of(tok, q, limit, QUERY_PROMPT) for q in ds[sp]["queries"]]
        n = [len(tok.encode(q).ids) - 2 for q in ds[sp]["queries"]]   # the query's own tokens, after the prompt's
        keep = [(len(s) - 1 - min(k, len(s) - 2), len(s) - 1) for s, k in zip(seqs, n)]
        QT, qoff = flatten(ettin_tokens(model, seqs, keep))
        out[sp] = maxsim(QT, qoff, T, off)
    return out


def late17(ds):
    from pylate import models
    m = models.ColBERT(model_name_or_path="mixedbread-ai/mxbai-edge-colbert-v0-17m", device="cpu")
    order = np.argsort([len(d) for d in ds["docs"]]); inv = np.empty_like(order); inv[order] = np.arange(len(order))
    D = m.encode([ds["docs"][i] for i in order], is_query=False, batch_size=32, convert_to_numpy=True, show_progress_bar=False)
    T, off = flatten([D[inv[i]] for i in range(len(ds["docs"]))])
    meta = {"query_length": m.query_length, "document_length": m.document_length, "query_expansion": bool(m.do_query_expansion),
            "tokens_per_doc": round(len(T) / len(ds["docs"]), 1), "dim": int(T.shape[1])}
    out = {}
    for sp in SPLITS:
        QT, qoff = flatten(m.encode(ds[sp]["queries"], is_query=True, batch_size=32, convert_to_numpy=True, show_progress_bar=False))
        out[sp] = maxsim(QT, qoff, T, off)
    return out, meta


def shimmer_agent(ds, name, stock):
    cfg = json.loads((RESULTS / f"{name}.json").read_text())["arms"]["agent"]; ov = load_overlay(name, "agent")
    B = Bench.__new__(Bench); B.ds = ds; B.stock = stock; B.vocab = stock.tokenizer.get_vocab(); B.cache = {}
    docs, q, _ = B.texts(ov, cfg["mode"] == "replace"); model, _ = build_model(stock, ov, cfg["g"], cfg["w"])
    return {sp: score(model, docs, q[sp]) for sp in SPLITS}


def matrices(name, ds, arm, meta):
    d = HERE / "cache" / name; d.mkdir(parents=True, exist_ok=True)
    f = {sp: d / f"{arm}_{sp}.npy" for sp in SPLITS}
    if all(p.exists() for p in f.values()):
        return {sp: np.load(f[sp]) for sp in SPLITS}
    t0 = time.time(); stock = load_shimmer(); lora = HERE / "adapters" / f"{name}_text_only.lora"
    if arm == "shimmer":
        S = {sp: score(stock, ds["docs"], ds[sp]["queries"]) for sp in SPLITS}
    elif arm == "bm25":
        S = {sp: bm25_scores(ds["docs"], ds[sp]["queries"])[0] for sp in SPLITS}
    elif arm == "shimmer_agent":
        S = shimmer_agent(ds, name, stock)
    elif arm.startswith("ettin_maxsim"):
        S = ettin_maxsim(ds, int(arm[len("ettin_maxsim"):]))
    elif arm.startswith("ettin"):
        S = ettin_single(ds, int(arm[5:8]), lora if arm.endswith("_lora") else None)
    else:
        S, meta["late17"] = late17(ds)
    for sp in SPLITS:
        np.save(f[sp], S[sp].astype(np.float32))
    meta.setdefault("seconds", {})[arm] = round(time.time() - t0, 1)
    print(f"{name} {arm}: {meta['seconds'][arm]} s", flush=True)
    return S


def main(name, arms):
    ds = load_set(name); meta = {}; p = RESULTS / f"partners_{name}.json"
    out = json.loads(p.read_text()) if p.exists() else {"set": name, "alone": {}, "fused": {}, "meta": {}}
    S = {a: matrices(name, ds, a, meta) for a in arms}
    perq = {a: {sp: per_query(ds, sp, S[a][sp]) for sp in SPLITS} for a in arms}
    for a in arms:
        out["alone"][a] = {"test": r4(perq[a]["test"].mean()), "dev": r4(perq[a]["dev"].mean())}
        if a != "shimmer" and "shimmer" in perq:
            out["alone"][a]["vs_shimmer"] = delta(perq[a]["test"], perq["shimmer"]["test"])
    save = {a: perq[a]["test"] for a in arms}
    for base in ("shimmer", "shimmer_agent"):
        for a in arms:
            if base not in arms or a in ("shimmer", "shimmer_agent"):
                continue
            dev = {w: per_query(ds, "dev", zfuse(S[base]["dev"], S[a]["dev"], w)).mean() for w in WEIGHTS}
            w = max(dev, key=dev.get); test = per_query(ds, "test", zfuse(S[base]["test"], S[a]["test"], w))
            best = max(perq[base]["test"].mean(), perq[a]["test"].mean())
            out["fused"][f"{base}+{a}"] = {"weight": w, "dev": r4(dev[w]), "test": r4(test.mean()), "vs_" + base: delta(test, perq[base]["test"]),
                                           "vs_partner": delta(test, perq[a]["test"]), "over_better_side": r4(test.mean() - best)}
            save[f"{base}+{a}"] = test
    for k, v in meta.items():
        if isinstance(v, dict):
            out["meta"].setdefault(k, {}).update(v)
        else:
            out["meta"][k] = v
    p.write_text(json.dumps(out, indent=1)); (RESULTS / "perq").mkdir(exist_ok=True)
    np.savez_compressed(RESULTS / "perq" / f"partners_{name}.npz", **save)
    for k, v in out["alone"].items():
        print(f"{k:18s} {v['test']:.4f}  vs shimmer {v.get('vs_shimmer', '')}")
    for k, v in out["fused"].items():
        print(f"{k:32s} {v['test']:.4f} w={v['weight']}  over better side {v['over_better_side']:+.4f}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:] or list(ARMS))
