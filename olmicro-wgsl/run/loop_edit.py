"""The Monad loop-direction edit, transferred to Olmicro's peri-norm layers.

  python3 olmicro-wgsl/run/loop_edit.py collect [ARM]   # results/loops_dir.json, out/loop_dirs.pt (default ARM shipped)
  python3 olmicro-wgsl/run/loop_edit.py cand NAME       # dev-split greedy run of a candidate edit (CANDS below)
  python3 olmicro-wgsl/run/loop_edit.py test NAME SETTING   # held-out (test split) run of an edit
  python3 olmicro-wgsl/run/loop_edit.py ppl NAME|none [ARM] # WikiText-2 ppl + fixture greedy under an edit
                                                            # -> results/loops_ppl.json

Direction. Teacher-force prompt + generation for the dev-split rows of the ARM's greedy and page runs
(results/loops_gen/ARM__{greedy,page}.json) and read the residual stream after the embedding and after
every layer. Loop positions: from the third occurrence of the onset 8-gram to the end; normal positions:
every generated position of rows that do not loop (<= 200 sampled per row). u_l = mean(loop) - mean(normal),
normalized. AUROC is 2-fold by row (direction from one half of the rows, scored on the other).

Sink. Olmicro has no BOS; the analogue of Monad's sink direction is the first token's residual at the
chosen layer, averaged over the rows (unit). u_perp = u - (u.s) s, renormalized.

Edit. Olmicro is peri-norm: x += post_norm(f(norm(x))). Removing u from o_proj / down_proj would be
undone by the post-norm, so the edit acts on the post-norm output: y <- y - alpha (y.u) u, exact and
one 640-wide dot + axpy per edited sub-block. Writers: mean of (y.u_perp) for each sub-block, loop minus
normal, picks the sub-blocks.
"""
import json
import random
import sys
import time
from pathlib import Path

import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import loops  # noqa: E402
from loops import BModel, GEN_DIR, OUT, RES, arm_weights, load_prompts, loop_info, rate, run_gen, mcnemar  # noqa: E402

DIRS = OUT / "loop_dirs.pt"
EDIT_DIR = RES / "loops_edit"


def auroc(pos, neg):
    s = torch.cat([pos, neg]).double()
    r = torch.empty_like(s)
    r[s.argsort()] = torch.arange(1, len(s) + 1, dtype=s.dtype)
    rp = r[:len(pos)].sum()
    return float((rp - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))


def loop_positions(g, n=8, reps=3):
    """(onset, deep): onset = first position of the first 8-gram to reach `reps` occurrences, deep = position
    of that occurrence (the loop is established from there on)."""
    first, cnt = {}, {}
    for i in range(len(g) - n + 1):
        k = tuple(g[i:i + n])
        first.setdefault(k, i)
        cnt[k] = cnt.get(k, 0) + 1
        if cnt[k] >= reps:
            return first[k], i
    return None, None


@torch.no_grad()
def stage_collect(arm="shipped"):
    rng = random.Random(0)
    rows = {r["idx"]: r for r in load_prompts("dev")}
    W = arm_weights(arm)
    m = BModel(W)
    A = {"loop": [], "pre": [], "normal": []}
    S_loop, S_norm = [], []
    first_tok = []
    meta = []
    for setting in ("greedy", "page"):
        res = json.loads((GEN_DIR / f"{arm}__{setting}.json").read_text())
        for i, r in rows.items():
            rec = res["rows"][str(i)]
            g = rec["gen"]
            if rec["loop"]:
                on, deep = loop_positions(g)
                if on is None:
                    continue
                kind = "loop"
                g = g[:deep + 160]
                P = len(r["ids"])
                pos = list(range(P + deep, P + len(g)))
                pre = list(range(P + max(0, on - 64), P + on))
            else:
                kind = "normal"
                P = len(r["ids"])
                pos = list(range(P, P + len(g)))
                pre = []
            if len(g) < 8:
                continue
            ids = r["ids"] + g
            st = m.new_state(1, len(ids))
            col = {}
            m.forward(torch.tensor([ids]), st, collect=col, logits=False)
            H = col["resid"][:, 0]                    # [11, T, 640]
            Ssub = col["sub"][:, :, 0]                # [10, 2, T, 640]
            first_tok.append(H[:, 0])
            take = rng.sample(pos, min(len(pos), 200))
            A[kind].append((len(meta), H[:, take]))
            (S_loop if kind == "loop" else S_norm).append(Ssub[:, :, take])
            if pre:
                A["pre"].append((len(meta), H[:, rng.sample(pre, min(len(pre), 64))]))
            meta.append({"idx": i, "setting": setting, "kind": kind, "n": len(g)})
        print(setting, {k: len(v) for k, v in A.items()}, flush=True)
    cat = lambda xs: torch.cat([x for _, x in xs], 1)  # noqa: E731
    Lo, No = cat(A["loop"]), cat(A["normal"])
    Pre = cat(A["pre"]) if A["pre"] else None
    # 2-fold by row for AUROC
    rows_l = [j for j, _ in A["loop"]]
    rows_n = [j for j, _ in A["normal"]]
    half = lambda lst, f: [x for k, x in enumerate(lst) if k % 2 == f]  # noqa: E731
    out = {"arm": arm, "counts": {"loop_rows": len(A["loop"]), "normal_rows": len(A["normal"]),
                                  "loop_pos": int(Lo.shape[1]), "normal_pos": int(No.shape[1])}, "layers": []}
    dirs = []
    sink = torch.stack(first_tok).mean(0)              # [11, 640]
    for l in range(Lo.shape[0]):
        d = Lo[l].mean(0) - No[l].mean(0)
        u = d / d.norm()
        dirs.append(u)
        cv = []
        for f in (0, 1):
            lo_tr = torch.cat([x[l] for x in half([x for _, x in A["loop"]], f)])
            no_tr = torch.cat([x[l] for x in half([x for _, x in A["normal"]], f)])
            lo_te = torch.cat([x[l] for x in half([x for _, x in A["loop"]], 1 - f)])
            no_te = torch.cat([x[l] for x in half([x for _, x in A["normal"]], 1 - f)])
            uf = lo_tr.mean(0) - no_tr.mean(0)
            uf = uf / uf.norm()
            cv.append(auroc(lo_te @ uf, no_te @ uf))
        s = sink[l] / sink[l].norm()
        row = {"layer": l, "norm_gap": round(float(d.norm()), 4), "resid_norm": round(float(No[l].norm(dim=-1).mean()), 4),
               "auroc_insample": round(auroc(Lo[l] @ u, No[l] @ u), 4), "auroc_2fold": round(sum(cv) / 2, 4),
               "cos_first_token": round(float(u @ s), 4),
               "first_token_norm": round(float(sink[l].norm()), 4)}
        if Pre is not None:
            row["auroc_pre"] = round(auroc(Pre[l] @ u, No[l] @ u), 4)
        out["layers"].append(row)
        print(row, flush=True)
    U = torch.stack(dirs)
    best = max(range(1, U.shape[0]), key=lambda l: out["layers"][l]["auroc_2fold"])
    s = sink[best] / sink[best].norm()
    up = U[best] - (U[best] @ s) * s
    up = up / up.norm()
    out["best_layer"] = best
    out["cos_u_uperp"] = round(float(U[best] @ up), 4)
    # writers: per sub-block, mean (y . u_perp) loop minus normal; also along u
    SL, SN = torch.cat(S_loop, 2), torch.cat(S_norm, 2)        # [10, 2, N, 640]
    wr = []
    for l in range(SL.shape[0]):
        for j, sub in enumerate(("attn", "mlp")):
            gp = float((SL[l, j] @ up).mean() - (SN[l, j] @ up).mean())
            gu = float((SL[l, j] @ U[best]).mean() - (SN[l, j] @ U[best]).mean())
            wr.append({"layer": l, "sub": sub, "gap_uperp": round(gp, 4), "gap_u": round(gu, 4),
                       "y_norm": round(float(SN[l, j].norm(dim=-1).mean()), 4)})
    out["writers"] = wr
    out["gap_total_uperp"] = round(float((Lo[best] @ up).mean() - (No[best] @ up).mean()), 4)
    torch.save({"dirs": U, "sink": sink, "u_perp": up, "best": best}, DIRS)
    (RES / "loops_dir.json").write_text(json.dumps(out, indent=1))
    print("best", best, "cos(u,u_perp)", out["cos_u_uperp"])
    for w in sorted(wr, key=lambda w: -abs(w["gap_uperp"]))[:8]:
        print(w)


# ---------------------------------------------------------------- candidates

def cands():
    """Named edits. Built from loops_dir.json's writers: the sub-blocks writing the most loop signal along u_perp."""
    d = json.loads((RES / "loops_dir.json").read_text())
    best = d["best_layer"]
    wr = [w for w in d["writers"] if w["layer"] < best]       # only writers upstream of the read-out layer
    pos = sorted([w for w in wr if w["gap_uperp"] > 0], key=lambda w: -w["gap_uperp"])
    top = lambda k: {(w["layer"], w["sub"]): 1.0 for w in pos[:k]}  # noqa: E731
    allb = {(l, s): 1.0 for l in range(best) for s in ("attn", "mlp")}
    attn = {(l, "attn"): 1.0 for l in range(best)}
    mlp = {(l, "mlp"): 1.0 for l in range(best)}
    C = {"top2": ("perp", top(2)), "top4": ("perp", top(4)), "top6": ("perp", top(6)),
         "attn": ("perp", attn), "mlp": ("perp", mlp), "all": ("perp", allb),
         "all_raw": ("raw", allb), "all_a05": ("perp", {k: 0.5 for k in allb}),
         "all_rand": ("rand", allb),
         "all10": ("perp", {(l, s): 1.0 for l in range(10) for s in ("attn", "mlp")}),
         "all10_m05": ("perp", {(l, s): -0.5 for l in range(10) for s in ("attn", "mlp")}),
         "all10_m1": ("perp", {(l, s): -1.0 for l in range(10) for s in ("attn", "mlp")}),
         "all10_m2": ("perp", {(l, s): -2.0 for l in range(10) for s in ("attn", "mlp")}),
         "all10_a2": ("perp", {(l, s): 2.0 for l in range(10) for s in ("attn", "mlp")}),
         "perlayer": ("perlayer", {(l, s): 1.0 for l in range(10) for s in ("attn", "mlp")}),
         "all10_rand": ("rand", {(l, s): 1.0 for l in range(10) for s in ("attn", "mlp")})}
    for k in list(C):
        if k.startswith("top"):
            C[k.replace("top", "top") + "_a05"] = ("perp", {b: 0.5 for b in C[k][1]})
    return C


def edit_spec(name):
    if name in (None, "none"):
        return None
    D = torch.load(DIRS)
    kind, blocks = cands()[name]
    if kind == "perp":
        u = D["u_perp"]
    elif kind == "raw":
        u = D["dirs"][D["best"]]
    elif kind == "perlayer":
        # sub-blocks of layer l lose the direction read after layer l (residual index l + 1), sink removed per layer
        U, Sk = D["dirs"][1:], D["sink"][1:]
        Sk = Sk / Sk.norm(dim=-1, keepdim=True)
        Up = U - (U * Sk).sum(-1, keepdim=True) * Sk
        return {"u": Up[0], "u_by_layer": Up / Up.norm(dim=-1, keepdim=True), "blocks": blocks, "kind": kind}
    else:
        g = torch.Generator().manual_seed(0)
        u = torch.randn(640, generator=g)
    return {"u": u / u.norm(), "blocks": blocks, "kind": kind}


def stage_cand(name, setting="greedy", split="dev", arm="shipped"):
    rows = load_prompts(split)
    m = BModel(arm_weights(arm), edit=edit_spec(name))
    tag = f"{arm}+{name}__{setting}__{split}"
    res = run_gen(m, rows, setting, EDIT_DIR / f"{tag}.json", tag)
    idx = [r["idx"] for r in rows]
    base = json.loads((GEN_DIR / f"{arm}__{setting}.json").read_text())
    a = [base["rows"][str(i)]["loop"] for i in idx]
    b = [res["rows"][str(i)]["loop"] for i in idx]
    print(tag, "edit", rate(res, idx), "base", rate(base, idx), "mcnemar (new-only, fixed, p)", mcnemar(a, b))


@torch.no_grad()
def stage_ppl(name, arm="shipped"):
    data = json.loads((OUT / "data.json").read_text())
    W = arm_weights(arm)
    m = BModel(W, edit=edit_spec(name))
    nll, n = 0.0, 0
    t0 = time.time()
    for s in data["test"]:
        st = m.new_state(1, len(s))
        lg = m.forward(torch.tensor([s]), st, all_logits=True)[0]
        lp = torch.log_softmax(lg[:-1], -1)
        nll -= lp.gather(-1, torch.tensor(s[1:])[:, None]).sum().item()
        n += len(s) - 1
    ppl = float(torch.tensor(nll / n).exp())
    fx = json.loads((ROOT_FX).read_text())
    fids = json.loads(fx["ids"]) if isinstance(fx["ids"], str) else fx["ids"]
    g, _ = loops.generate(m, [{"idx": 0, "ids": fids}], {"temp": 0}, new=8)
    gens = {}
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(str(loops.MODEL / "tokenizer.json"))
    for p in ["The capital of France is", "def fibonacci(n):", "Once upon a time", "Water boils at"]:
        gg, _ = loops.generate(m, [{"idx": 0, "ids": tok.encode(p, add_special_tokens=False).ids}], {"temp": 0}, new=40)
        gens[p] = tok.decode(gg[0])
    p = RES / "loops_ppl.json"
    allr = json.loads(p.read_text()) if p.exists() else {}
    key = f"{arm}+{name}"
    allr[key] = {"ppl": round(ppl, 4), "tokens": n, "fixture_greedy": g[0], "fixture_greedy_release": fx["greedy"][:9],
                 "gen40": gens, "seconds": round(time.time() - t0, 1)}
    p.write_text(json.dumps(allr, indent=1))
    print(key, allr[key])


ROOT_FX = loops.ROOT / "test" / "fixture.json"


def main():
    torch.set_num_threads(loops.THREADS)
    cmd = sys.argv[1]
    if cmd == "collect":
        stage_collect(*(sys.argv[2:3] or ["shipped"]))
    elif cmd == "cand":
        stage_cand(sys.argv[2], *(sys.argv[3:4] or ["greedy"]))
    elif cmd == "test":
        stage_cand(sys.argv[2], sys.argv[3], "test")
    elif cmd == "ppl":
        stage_ppl(sys.argv[2], *(sys.argv[3:4] or ["shipped"]))
    elif cmd == "list":
        for k, v in cands().items():
            print(k, v[0], sorted(v[1].items()))
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
