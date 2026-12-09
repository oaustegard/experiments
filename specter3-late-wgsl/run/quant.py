"""Which packed weight format should the SPECTER3-late query encoder ship in the browser?

  python3 run/quant.py data     # 1,500 SPECTER-Bench queries with an instruction prefix (calibration), out/cal.json
  python3 run/quant.py hess     # per-input Hessians from the fp32 reference (run/late.py), out/hess/
  python3 run/quant.py gptq     # rotated GPTQ, 4 bits, R = 128, every layer matrix, out/gq/
  python3 run/quant.py eval [V ..]   # score variants into results/quant.json
  python3 run/quant.py export V      # out/late-V.safetensors (packed) + out/late-V-deq.safetensors (fp32)

Every stage checkpoints per unit and skips finished ones. The quantizers are olmicro-wgsl/run/quant.py's
(rotated GPTQ onto 4-bit Lloyd-Max levels with an fp16 scale per 32 weights, "gq4"; int8 per output row, "rtn8";
asymmetric 4-bit with a zero point per 32, "rtn4g32"), imported, not copied.

Layer matrices: per DeltaNet layer in_proj_qkv, in_proj_z, out_proj; per attention layer q_proj (query | gate),
k_proj, v_proj, o_proj; per layer the MLP gate/up/down. in_proj_a / in_proj_b (16 x 1024), the 1024 -> 128 Dense
head, norms, conv taps, A_log and dt_bias stay fp16 (A_log, dt_bias and the norms are bf16 in the checkpoint, so
exact). The token table is gathered, never multiplied: int8row or rtn4g32.

Scores: the MSD fixture's identifier (375) and description (259) queries, alias-rewritten, with the biomedical
instruction, as in shimmer/domain-msd Arm G. Each variant encodes every query; MaxSim against the bf16 document
tokens (shimmer/domain-msd/dense/data/late_tokens.npz); R@10 and MRR on the test split, paired bootstrap against
the fp32 reference; and the mean / worst token cosine against the fp32 reference over all 634 queries.
"""
from __future__ import annotations

import json, os, pickle, sys, time
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parent.parent
EXP = ROOT.parent
sys.path.insert(0, str(ROOT / "run"))
import late  # noqa: E402
import importlib.util  # noqa: E402
_spec = importlib.util.spec_from_file_location("olmicro_quant", EXP / "olmicro-wgsl" / "run" / "quant.py")
oq = importlib.util.module_from_spec(_spec)   # by path: `import quant` from run/export.py would find this file
_spec.loader.exec_module(oq)                  # (olmicro-wgsl/run/quant.py: gq, deq_gq, q_int8, q_rtn4, lloyd_max, ...)

torch.set_num_threads(4)
OUT, RES = ROOT / "out", ROOT / "results"
CAL_N, CAL_MAXLEN, R = 1500, 128, 128
TEXTS = Path(os.environ.get("SB_TEXTS", "/tmp/claude-0/s/764673244718/scratchpad/texts.parquet"))
MSD = EXP / "shimmer" / "domain-msd"
INSTR = "Instruct: Given a biomedical question, find relevant scientific papers using their title and abstract.\nQuery: "

VARIANTS = {   # name: (layer format, embed format, which layers: all | mlp)
    "ref": ("ref", "ref", "all"),
    "rtn8": ("rtn8", "ref", "all"),
    "gq4": ("gq4", "ref", "all"),
    "gq4mlp+rtn8": ("gq4", "ref", "mlp"),          # gq4 on MLPs, int8 on the token mixers
    "rtn4": ("rtn4", "ref", "all"),
    "embed_int8": ("ref", "int8", "all"),
    "embed_rtn4": ("ref", "rtn4", "all"),
    "gq4+embed_rtn4": ("gq4", "rtn4", "all"),
    "gq4mlp+rtn8+embed_rtn4": ("gq4", "rtn4", "mlp"),
    "rtn8+embed_rtn4": ("rtn8", "rtn4", "all"),
}


def layer_matrices(W):
    return [k for k, v in W.items() if k.startswith("language_model.layers.") and v.ndim == 2
            and ".in_proj_a." not in k and ".in_proj_b." not in k]


def tag(name):
    i = int(name.split(".")[2]); leaf = name.split(".")[-2]
    if leaf in ("in_proj_qkv", "in_proj_z", "q_proj", "k_proj", "v_proj"):
        return f"L{i}.mix_in"
    if leaf in ("out_proj", "o_proj"):
        return f"L{i}.o_in"
    if leaf in ("gate_proj", "up_proj"):
        return f"L{i}.mlp_in"
    if leaf == "down_proj":
        return f"L{i}.down_in"
    raise ValueError(name)


# ---- data ------------------------------------------------------------------------------------------------------
def stage_data():
    import pyarrow.parquet as pq
    OUT.mkdir(exist_ok=True)
    texts = [t for t in pq.read_table(TEXTS, columns=["text"]).column("text").to_pylist() if t.startswith("Instruct: ")]
    rng = np.random.default_rng(0)
    pick = [texts[i] for i in rng.choice(len(texts), CAL_N, replace=False)]
    tok = late.tokenizer()
    ids = [late.query_ids(tok, t)[:CAL_MAXLEN] for t in pick]
    (OUT / "cal.json").write_text(json.dumps({"n_pool": len(texts), "ids": ids}))
    print(f"{len(texts)} prefixed queries in the pool, {CAL_N} picked, {sum(map(len, ids))} tokens")


# ---- Hessians --------------------------------------------------------------------------------------------------
def stage_hess():
    d = OUT / "hess"; d.mkdir(parents=True, exist_ok=True)
    W = late.load_weights()
    tags = sorted({tag(n) for n in layer_matrices(W)})
    if all((d / f"{t}.pt").exists() for t in tags):
        print("hessians done"); return
    Hs, cnt, seen = {}, {}, set()

    def hook(name, x):
        if name not in W or name not in names:
            return
        t = tag(name)
        if (t, id(x)) in seen:          # several matrices share one input: count it once
            return
        seen.add((t, id(x)))
        x = x.reshape(-1, x.shape[-1]).double()
        Hs[t] = Hs.get(t, 0) + x.T @ x; cnt[t] = cnt.get(t, 0) + x.shape[0]
    names = set(layer_matrices(W))
    m = late.Late(W, hook=hook)
    cal = json.loads((OUT / "cal.json").read_text())["ids"]
    t0 = time.time()
    for i, ids in enumerate(cal):
        seen.clear()
        m.hidden(ids)
        if i % 100 == 0:
            print(f"hess {i}/{len(cal)} {time.time() - t0:.0f} s", flush=True)
    assert set(Hs) == set(tags), set(Hs) ^ set(tags)
    for t in tags:
        torch.save(Hs[t] / cnt[t], d / f"{t}.pt")
    print(f"hessians: {len(tags)} tags, {cnt['L0.mix_in']} tokens, {time.time() - t0:.0f} s")


# ---- GPTQ ------------------------------------------------------------------------------------------------------
def gq_path(name):
    return OUT / "gq" / f"{name}.pt"


def stage_gptq():
    W = late.load_weights(); t_all = time.time(); Hc = {}
    for n in layer_matrices(W):
        p = gq_path(n)
        if p.exists():
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        t = tag(n); H = Hc.setdefault(t, torch.load(OUT / "hess" / f"{t}.pt"))
        if len(Hc) > 4:
            Hc = {t: H}
        t1 = time.time()
        codes, scales = oq.gq(W[n], H, 4, R)
        Wq = oq.deq_gq(codes, scales, 4, R)
        E = W[n].double() - Wq.double()
        rel = float(((E @ H) * E).sum() / ((W[n].double() @ H) * W[n].double()).sum())
        torch.save({"codes": codes, "scales": scales, "rel_err": rel, "seconds": time.time() - t1}, p)
        print(f"  {n} {tuple(W[n].shape)} rel_err {rel:.4f} {time.time() - t1:.1f} s", flush=True)
    print(f"gptq total {time.time() - t_all:.0f} s")


# ---- variants --------------------------------------------------------------------------------------------------
def quantize(kind, name, w):
    """(packed components, fp32 dequantized)."""
    if kind == "ref":
        return None, w
    if kind in ("rtn8", "int8"):
        q, s = oq.q_int8(w); return {"codes": q, "scales": s}, oq.deq_int8(q, s)
    if kind == "rtn4":
        q, s, z = oq.q_rtn4(w); return {"codes": q, "scales": s, "zeros": z}, oq.deq_rtn4(q, s, z)
    if kind == "gq4":
        d = torch.load(gq_path(name))
        return {"codes": d["codes"], "scales": d["scales"], "bits": 4, "block": R}, oq.deq_gq(d["codes"], d["scales"], 4, R)
    raise ValueError(kind)


def variant_weights(v, W):
    lay, emb, which = VARIANTS[v]
    out = {}
    for n in layer_matrices(W):
        kind = lay if (which == "all" or ".mlp." in n) else "rtn8"
        out[n] = quantize(kind, n, W[n])
    if emb != "ref":
        out["language_model.embed_tokens.weight"] = quantize(emb, "embed", W["language_model.embed_tokens.weight"])
    return out


def nbytes(kind, N, K):
    if kind == "ref":
        return 2 * N * K
    if kind in ("rtn8", "int8"):
        return N * K + 2 * N
    if kind == "rtn4":
        return N * K // 2 + 2 * N * (K // 32) + N * ((K // 32 + 1) // 2)
    return N * K // 2 + 2 * N * (K // 32)


def variant_size(v, W):
    lay, emb, which = VARIANTS[v]
    big = layer_matrices(W) + ["language_model.embed_tokens.weight"]
    total = 0
    for n in layer_matrices(W):
        total += nbytes(lay if (which == "all" or ".mlp." in n) else "rtn8", *W[n].shape)
    total += nbytes(emb, *W["language_model.embed_tokens.weight"].shape)
    small = sum(2 * t.numel() for k, t in W.items() if k not in big)
    return {"layers_and_table_MB": round(total / 1e6, 1), "small_MB": round(small / 1e6, 2),
            "total_MB": round((total + small) / 1e6, 1)}


# ---- scoring on MSD ----------------------------------------------------------------------------------------------
def msd():
    sys.path.insert(0, str(MSD)); sys.path.insert(0, str(MSD / "dense"))
    from lib import load_fixture, Rewriter, HERE  # noqa: F401
    from encode import description_queries
    texts, ident = load_fixture()
    desc, _ = description_queries(ident)
    rw = pickle.load(open(MSD / "cache_rewrites.pkl", "rb")); rwA = Rewriter(rw["canon"])
    qs = {"id": ident, "desc": desc}
    qtext = {"id": [INSTR + x for x in rw["qA"]], "desc": [INSTR + rwA(q["text"]) for q in desc]}
    z = np.load(MSD / "dense" / "data" / "late_tokens.npz")
    D = z["D"].astype(np.float32); off = z["doff"][:-1]
    return len(texts), qs, qtext, D, off


def stage_eval(names):
    sys.path.insert(0, str(MSD))
    from lib import per_query, boot_idx, paired_ci, r4
    N, QS, QT, D, off = msd()
    tok = late.tokenizer()
    ids = {k: [late.query_ids(tok, t) for t in QT[k]] for k in QS}
    W = late.load_weights()
    RES.mkdir(exist_ok=True)
    path = RES / "quant.json"
    res = json.loads(path.read_text()) if path.exists() else {}
    vec_ref = None
    refp = OUT / "ref_vectors.pt"
    if refp.exists():
        vec_ref = torch.load(refp)
    for v in ["ref"] + [x for x in names if x != "ref"]:
        if v in res and v != "ref" and vec_ref is not None:
            continue
        t0 = time.time()
        Wv = dict(W)
        for n, (_, w) in variant_weights(v, W).items():
            Wv[n] = w
        m = late.Late(Wv)
        vecs = {k: [m.encode_ids(x).numpy() for x in ids[k]] for k in QS}
        if v == "ref":
            vec_ref = vecs; torch.save(vecs, refp)
        rec = {"size": variant_size(v, W)}
        cos = np.concatenate([np.sum(a * b, 1) for k in QS for a, b in zip(vecs[k], vec_ref[k])])
        rec["token_cos_mean"], rec["token_cos_min"] = float(cos.mean()), float(cos.min())
        for k in QS:
            S = np.stack([np.maximum.reduceat(q @ D.T, off, axis=1).sum(0) for q in vecs[k]])
            test = [i for i, q in enumerate(QS[k]) if q["split"] == "test"]
            p = per_query(S[test], [QS[k][i] for i in test], N)
            rec[k] = {"r10": r4(p[:, 0].mean()), "mrr": r4(p[:, 1].mean())}
            if v == "ref":
                res.setdefault("_ref_perq", {})[k] = p.tolist()
            else:
                base = np.array(res["_ref_perq"][k])
                rec[k]["vs_ref"] = {kk: r4(x) for kk, x in paired_ci(p[:, 0] - base[:, 0], boot_idx(len(p))).items()}
        rec["seconds"] = round(time.time() - t0)
        res[v] = rec
        path.write_text(json.dumps(res, indent=1))
        d = "" if v == "ref" else f"  Δ id {rec['id']['vs_ref']['d']:+.4f} desc {rec['desc']['vs_ref']['d']:+.4f}"
        print(f"{v:26s} {rec['size']['total_MB']:7.1f} MB  cos {rec['token_cos_mean']:.5f} (min {rec['token_cos_min']:.4f})  "
              f"id {rec['id']['r10']:.4f}  desc {rec['desc']['r10']:.4f}{d}  [{rec['seconds']} s]", flush=True)


if __name__ == "__main__":
    st = sys.argv[1]
    {"data": stage_data, "hess": stage_hess, "gptq": stage_gptq}.get(st, lambda: None)()
    if st == "eval":
        stage_eval(sys.argv[2:] or list(VARIANTS))
