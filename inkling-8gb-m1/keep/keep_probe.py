#!/usr/bin/env python3
"""KEEP feasibility probe for Inkling 2 Mini (arXiv 2611.36547, Kleinegger & Alistarh 2026).

KEEP prefills densely, then restricts decode to a per-prompt kept set of experts predicted from
prefill routing by a per-layer ridge map T (128x128). This probe asks whether that idea holds on
Inkling 2 Mini before any engine work: teacher-forced (prompt, reference reply) pairs from smoltalk,
dense model as reference, kept set applied only to reply positions (the prompt's KV stays dense).

Stage A (dense passes only): share of the reply's decode saliency (sum of gate * ||expert out||)
captured by each kept-set choice. Stops here if KEEP's predictor is no better than a static set.
Stage B: masked forwards, KL(dense || masked) per reply token, top-1 agreement and reply NLL.

Kept-set choices: oracle (top-K of the reply's own saliency, hindsight), keep_T (r_prefill @ T),
prefill_freq (top-K of prefill routing frequency), static (top-K of calibration decode saliency,
one set for all prompts), blend64 (the static K=64 set that ran at 9.5 tok/s on the M1 and garbled).
"""
import json, os, sys, time
sys.path.insert(0, "/content")
import numpy as np
import torch
import torch.nn.functional as F
import heal as H

OUT = "/content/keep"
NCAL = int(os.environ.get("NCAL", 160))
NEVAL = int(os.environ.get("NEVAL", 32))
KS = (64, 32)
NE = 128


class P:
    rec = False
    seg = None        # [T] long: 0 prompt, 1 reply
    keep = None       # {layer: bool[128]} or None
    mask_from = 0


def router_forward(self, hidden_states):
    hs = hidden_states.float().reshape(-1, self.hidden_dim)
    logits = F.linear(hs, self.weight)
    scores = self.score_fn(logits)
    sel = scores + self.e_score_correction_bias
    if P.keep is not None:
        rows = torch.arange(sel.shape[0], device=sel.device) >= P.mask_from
        sel = torch.where(rows[:, None] & ~P.keep[self.layer_idx][None, :], float("-inf"), sel)
    idx = torch.topk(sel, self.top_k, dim=-1, sorted=False).indices
    w = scores.gather(1, idx)
    w = w / (w.sum(dim=-1, keepdim=True) + 1e-20)
    return logits, w * self.routed_scaling_factor, idx


def experts_forward(self, hidden_states, top_k_index, top_k_weights):
    N, Hd = hidden_states.shape
    K = top_k_index.shape[1]
    flat = self.slot_of[top_k_index.reshape(-1)]
    order = torch.argsort(flat, stable=True)
    tok = order // K
    counts = torch.bincount(flat, minlength=self.n_local)
    offs = counts.cumsum(0).to(torch.int32)
    xs = hidden_states[tok]
    h = H.PackedMM.apply(xs, offs, self.packed["w13"], 2 * self.intermediate_dim)
    a = self.act_fn(h[:, 0::2], h[:, 1::2])
    y = H.PackedMM.apply(a, offs, self.packed["w2"], Hd)
    w = top_k_weights.reshape(-1)[order].float()
    if P.rec:
        eid = self.experts.to(flat.device)[flat[order]]
        j = P.seg[tok] * NE + eid
        self.rc.index_add_(0, j, torch.ones_like(w, dtype=torch.float64))
        self.rs.index_add_(0, j, (y.float().norm(dim=-1) * w).double())
    yw = torch.empty(N * K, Hd, dtype=torch.float32, device=hidden_states.device)
    yw[order] = y.float() * w[:, None]
    return yw.view(N, K, Hd).sum(1).to(hidden_states.dtype)


def build_items(tok, n):
    from datasets import load_dataset
    ds = load_dataset("HuggingFaceTB/smoltalk", "all", split="train", streaming=True).shuffle(seed=7, buffer_size=20000)
    items, shown = [], False
    for ex in ds:
        m = ex["messages"]
        i = next((j for j, x in enumerate(m) if x["role"] == "user"), None)
        if i is None or i + 1 >= len(m) or m[i + 1]["role"] != "assistant":
            continue
        try:
            # Inkling's add_generation_prompt adds no model header; append the one the full template uses
            p = tok.apply_chat_template(m[:i + 1], tokenize=False) + "<|message_model|><|content_text|>"
        except Exception:
            continue
        pi = tok(p, add_special_tokens=False).input_ids
        ri = tok(m[i + 1]["content"], add_special_tokens=False).input_ids
        if not (32 <= len(pi) <= 512 and len(ri) >= 128):
            continue
        if not shown:
            print("prompt tail:", repr(p[-160:]), flush=True)
            shown = True
        items.append({"p": pi, "r": ri[:384], "src": ex.get("source", "")})
        if len(items) >= n:
            return items
    return items


def forward(model, item, keep=None, rec=False):
    ids = torch.tensor([item["p"] + item["r"]], device="cuda")
    p0, T = len(item["p"]), ids.shape[1]
    P.seg = (torch.arange(T, device="cuda") >= p0).long()
    P.rec, P.keep, P.mask_from = rec, keep, p0
    h = model.model(input_ids=ids).last_hidden_state[0, p0:T - 1]
    lp = torch.log_softmax(H.logits_from_hidden(model, h), -1)
    tgt = ids[0, p0 + 1:T]
    P.rec, P.keep = False, None
    return lp, tgt


def topk_mask(score, k):
    m = np.zeros(NE, bool)
    m[np.argsort(-score)[:k]] = True
    return m


def main():
    os.makedirs(OUT, exist_ok=True)
    from transformers import AutoTokenizer
    import transformers.models.inkling2_loop.modeling_inkling2_loop as M
    tok = AutoTokenizer.from_pretrained(H.MODEL_DIR)
    items = build_items(tok, NCAL + NEVAL)
    print(f"items {len(items)}; prompt median {np.median([len(x['p']) for x in items]):.0f} reply median "
          f"{np.median([len(x['r']) for x in items]):.0f}", flush=True)
    model, experts = H.load_model(None)
    M.Inkling2LoopTopKRouter.forward = router_forward
    H.PackedExperts.forward = experts_forward
    H.STATE.student = False
    layers = sorted(experts)
    for mod in experts.values():
        mod.rc = torch.zeros(2 * NE, dtype=torch.float64, device="cuda")
        mod.rs = torch.zeros_like(mod.rc)

    # ---- dense passes: per-item prefill frequency and reply saliency per layer; dense log-probs for eval items
    R = np.zeros((len(items), len(layers), NE)); S = np.zeros_like(R)
    dense = []
    t0 = time.time()
    with torch.no_grad():
        for n, it in enumerate(items):
            for mod in experts.values():
                mod.rc.zero_(); mod.rs.zero_()
            lp, tgt = forward(model, it, rec=True)
            for a, li in enumerate(layers):
                c = experts[li].rc.view(2, NE).cpu().numpy(); s = experts[li].rs.view(2, NE).cpu().numpy()
                R[n, a] = c[0] / c[0].sum(); S[n, a] = s[1] / s[1].sum()
            if n >= NCAL:
                dense.append((lp.to(torch.bfloat16).cpu(), tgt.cpu()))
            if n % 20 == 0:
                print(f"dense {n}/{len(items)} {time.time()-t0:.0f}s", flush=True)
    np.savez(f"{OUT}/routing.npz", R=R, S=S)
    Rc, Sc, Re, Se = R[:NCAL], S[:NCAL], R[NCAL:], S[NCAL:]

    # ---- ridge T per layer, lambda picked on the last 20% of calibration by captured saliency at K=64
    def fit(Rx, Sx, lam):
        Ts = []
        for a in range(len(layers)):
            X, Y = Rx[:, a], np.sqrt(Sx[:, a])
            G = X.T @ X
            Ts.append(np.linalg.solve(G + lam * np.trace(G) / NE * np.eye(NE), X.T @ Y))
        return Ts

    def captured(Rx, Sx, scorer, k):
        v = []
        for n in range(len(Rx)):
            for a in range(len(layers)):
                v.append(Sx[n, a][topk_mask(scorer(n, a), k)].sum())
        return float(np.mean(v))

    cut = int(NCAL * 0.8)
    best = None
    for lam in (1e-3, 1e-2, 1e-1, 1.0, 10.0):
        Ts = fit(Rc[:cut], Sc[:cut], lam)
        c = captured(Rc[cut:], Sc[cut:], lambda n, a: Rc[cut + n, a] @ Ts[a], 64)
        print(f"lambda {lam}: held-out captured@64 {c:.4f}", flush=True)
        if best is None or c > best[1]:
            best = (lam, c)
    Ts = fit(Rc, Sc, best[0])
    static = Sc.sum(0)
    blend = {int(k): v for k, v in json.load(open("/content/keep_blended_64.json")).items()}
    blend_m = np.stack([np.isin(np.arange(NE), blend[li]) for li in layers])

    def scorers(n):
        return {"oracle": lambda a: Se[n, a], "keep_T": lambda a: Re[n, a] @ Ts[a],
                "prefill_freq": lambda a: Re[n, a], "static": lambda a: static[a]}

    stageA = {"lambda": best[0]}
    for k in KS:
        for name in ("oracle", "keep_T", "prefill_freq", "static"):
            stageA[f"{name}@{k}"] = float(np.mean([Se[n, a][topk_mask(scorers(n)[name](a), k)].sum()
                                                   for n in range(len(Se)) for a in range(len(layers))]))
    stageA["blend64@64"] = float(np.mean([Se[n, a][blend_m[a]].sum() for n in range(len(Se)) for a in range(len(layers))]))
    stageA["overlap_prefill_vs_reply_top64"] = float(np.mean([
        (topk_mask(Re[n, a], 64) & topk_mask(Se[n, a], 64)).sum() / 64 for n in range(len(Se)) for a in range(len(layers))]))
    print("STAGE_A", json.dumps(stageA, indent=1), flush=True)
    json.dump(stageA, open(f"{OUT}/stageA.json", "w"), indent=1)
    if stageA["keep_T@64"] < stageA["static@64"] + 0.02 and not os.environ.get("FORCE_B"):
        print("FAIL_EARLY: keep_T is not clearly better than a static set; skipping stage B", flush=True)
        return

    # ---- stage B: masked forwards on eval items
    res = {}
    with torch.no_grad():
        for n, it in enumerate(items[NCAL:]):
            lpd, tgt = dense[n]
            lpd = lpd.cuda().float()
            nll_d = -lpd.gather(1, tgt.cuda()[:, None]).mean().item()
            res.setdefault("dense", []).append({"nll": nll_d})
            cfgs = [(f"{name}@{k}", name, k) for k in KS for name in ("oracle", "keep_T", "prefill_freq", "static")]
            cfgs.append(("blend64@64", "blend64", 64))
            for label, name, k in cfgs:
                if name == "blend64":
                    keep = {li: torch.from_numpy(blend_m[a]).cuda() for a, li in enumerate(layers)}
                else:
                    keep = {li: torch.from_numpy(topk_mask(scorers(n)[name](a), k)).cuda() for a, li in enumerate(layers)}
                lpm, _ = forward(model, it, keep=keep)
                kl = (lpd.exp() * (lpd - lpm)).sum(-1)
                res.setdefault(label, []).append({
                    "kl": kl.mean().item(), "top1": (lpd.argmax(-1) == lpm.argmax(-1)).float().mean().item(),
                    "nll": -lpm.gather(1, tgt.cuda()[:, None]).mean().item()})
            print(f"eval {n+1}/{len(dense)} {time.time()-t0:.0f}s", flush=True)
            summ = {lab: {m: float(np.mean([r[m] for r in v])) for m in v[0]} for lab, v in res.items()}
            json.dump({"stageA": stageA, "stageB": summ, "n_eval": n + 1, "per_item": res}, open(f"{OUT}/results.json", "w"), indent=1)
    print("STAGE_B", json.dumps(summ, indent=1), flush=True)
    print("PROBE_DONE", flush=True)


if __name__ == "__main__":
    main()
