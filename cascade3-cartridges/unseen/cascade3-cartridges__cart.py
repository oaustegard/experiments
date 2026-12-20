"""Stateful forward pass for NemotronH hybrids (Nemotron-Labs Cascade-3), built on the
model's own modules, so that per-file "cartridges" can be compiled, composed and pasted.

The stock HF remote code cannot resume a multi-token prefill from a saved Mamba state:
its torch path treats any call with cache_position > 0 as a one-token decode step. This
driver runs each layer itself, keeps the state explicit, and resumes from any state.

State per layer:
  mamba     ssm  (1, H, P, N) fp32   conv (1, K-1, conv_dim) raw pre-conv inputs
  attention K, V (1, kv_heads, T, head_dim)  -- NoPE, so KV is position-free
  moe/mlp   nothing

Group mapping: B and C are shared by groups of H // G consecutive heads (head h uses
group h // (H // G)), as in the mamba_ssm CUDA kernels the model is served with. The HF
remote torch path tiles instead (h % G); `tile_groups=True` reproduces that, to check
this driver against HF's own forward.
"""
import math

import torch
import torch.nn.functional as F


# ---------------------------------------------------------------- state
class State:
    def __init__(self):
        self.ssm, self.conv, self.K, self.V = {}, {}, {}, {}

    def clone(self):
        s = State()
        s.ssm = {k: v.clone() for k, v in self.ssm.items()}
        s.conv = {k: v.clone() for k, v in self.conv.items()}
        s.K = {k: v for k, v in self.K.items()}  # KV tensors are never written in place
        s.V = {k: v for k, v in self.V.items()}
        return s

    def kv_len(self):
        for v in self.K.values():
            return v.shape[2]
        return 0


def empty_state(model):
    cfg = model.config
    dev = model.lm_head.weight.device
    dt = model.lm_head.weight.dtype
    s = State()
    H, P, N = cfg.mamba_num_heads, cfg.mamba_head_dim, cfg.ssm_state_size
    conv_dim = H * P + 2 * cfg.n_groups * N
    for i, blk in enumerate(model.backbone.layers):
        if blk.block_type == "mamba":
            s.ssm[i] = torch.zeros(1, H, P, N, device=dev, dtype=torch.float32)
            s.conv[i] = torch.zeros(1, cfg.conv_kernel - 1, conv_dim, device=dev, dtype=dt)
    return s


# ---------------------------------------------------------------- SSD scan
def segsum(x):
    """[..., T] -> [..., T, T] with out[i, j] = sum_{k=j+1..i} x_k for i >= j, else -inf."""
    T = x.size(-1)
    x = x[..., None].expand(*x.shape, T)  # [..., i, j] = x_i
    m1 = torch.tril(torch.ones(T, T, device=x.device, dtype=torch.bool), diagonal=-1)
    x = x.masked_fill(~m1, 0)
    xs = torch.cumsum(x, dim=-2)
    m0 = torch.tril(torch.ones(T, T, device=x.device, dtype=torch.bool), diagonal=0)
    return xs.masked_fill(~m0, -torch.inf)


def ssd(X, A, B, C, L, h0):
    """Chunked SSD (Mamba2) scan with an initial state.

    X (b,T,h,p) already multiplied by dt; A (b,T,h) = dt * A_head (log decay per step);
    B, C (b,T,h,n); T a multiple of L; h0 (b,h,p,n). Returns Y (b,T,h,p), final (b,h,p,n).
    """
    b, T, h, p = X.shape
    c = T // L
    X = X.reshape(b, c, L, h, p)
    B = B.reshape(b, c, L, h, -1)
    C = C.reshape(b, c, L, h, -1)
    A = A.reshape(b, c, L, h).permute(0, 3, 1, 2)  # b h c l
    A_cs = torch.cumsum(A, dim=-1)

    Lm = torch.exp(segsum(A))  # b h c l s
    CB = torch.einsum("bclhn,bcshn->bhcls", C, B)
    Y_diag = torch.einsum("bhcls,bcshp->bclhp", CB * Lm, X)
    del CB, Lm

    decay_states = torch.exp(A_cs[..., -1:] - A_cs)  # b h c l
    Xd = X * decay_states.permute(0, 2, 3, 1)[..., None]
    states = torch.einsum("bclhn,bclhp->bchpn", B, Xd)
    del Xd

    states = torch.cat([h0[:, None], states], dim=1)  # b (c+1) h p n
    decay_chunk = torch.exp(segsum(F.pad(A_cs[..., -1], (1, 0))))  # b h (c+1) (c+1)
    new_states = torch.einsum("bhzc,bchpn->bzhpn", decay_chunk, states)
    states, final = new_states[:, :-1], new_states[:, -1]

    Y_off = torch.einsum("bclhn,bchpn->bclhp", C, states)
    Y_off = Y_off * torch.exp(A_cs).permute(0, 2, 3, 1)[..., None]
    return (Y_diag + Y_off).reshape(b, T, h, p), final


def ssd_reference(X, A, B, C, h0):
    """Sequential recurrence, for tests: h_t = exp(A_t) h_{t-1} + B_t x_t^T; y_t = h_t C_t."""
    b, T, h, p = X.shape
    st = h0.clone()
    ys = []
    for t in range(T):
        st = st * torch.exp(A[:, t])[:, :, None, None] + X[:, t, :, :, None] * B[:, t, :, None, :]
        ys.append(torch.einsum("bhpn,bhn->bhp", st, C[:, t]))
    return torch.stack(ys, 1), st


def gated_rmsnorm(y, z, weight, group_size, eps):
    """mamba_ssm rmsnorm_fn with norm_before_gate=False, in fp32: rmsnorm_g(y * silu(z)) * w."""
    x = y.float() * F.silu(z.float())
    shp = x.shape
    xg = x.reshape(*shp[:-1], shp[-1] // group_size, group_size)
    xg = xg * torch.rsqrt(xg.square().mean(-1, keepdim=True) + eps)
    return xg.reshape(shp) * weight.float()


# ---------------------------------------------------------------- mixers
def mamba_fwd(mx, h, ssm0, conv0, tile_groups=False):
    H, P, N, G = mx.num_heads, mx.head_dim, mx.ssm_state_size, mx.n_groups
    zxbcdt = mx.in_proj(h)
    z, xBC, dt = torch.split(zxbcdt, [mx.intermediate_size, mx.conv_dim, H], dim=-1)
    T = xBC.shape[1]
    km1 = mx.conv_kernel_size - 1
    xin = torch.cat([conv0.to(xBC.dtype), xBC], dim=1)  # (1, K-1+T, conv_dim)
    new_conv = xin[:, -km1:].clone()
    xc = F.conv1d(xin.transpose(1, 2), mx.conv1d.weight, mx.conv1d.bias, groups=mx.conv_dim)
    xc = F.silu(xc.transpose(1, 2))  # (1, T, conv_dim)
    x, Bm, Cm = torch.split(xc, [mx.intermediate_size, G * N, G * N], dim=-1)

    x = x.reshape(1, T, H, P).float()
    Bm = Bm.reshape(1, T, G, N).float()
    Cm = Cm.reshape(1, T, G, N).float()
    if tile_groups:
        Bm, Cm = Bm.repeat(1, 1, H // G, 1), Cm.repeat(1, 1, H // G, 1)
    else:
        Bm, Cm = Bm.repeat_interleave(H // G, dim=2), Cm.repeat_interleave(H // G, dim=2)

    dt = F.softplus(dt.float() + mx.dt_bias.float())
    lo, hi = mx.time_step_limit
    if (lo, hi) != (0.0, float("inf")):
        dt = dt.clamp(lo, hi)
    A = -torch.exp(mx.A_log.float())
    dA = dt * A  # (1, T, H)

    L = T if T <= mx.chunk_size else mx.chunk_size
    pad = (L - T % L) % L
    Xs = x * dt[..., None]
    if pad:
        Xs = F.pad(Xs, (0, 0, 0, 0, 0, pad))
        dAp = F.pad(dA, (0, 0, 0, pad))
        Bp = F.pad(Bm, (0, 0, 0, 0, 0, pad))
        Cp = F.pad(Cm, (0, 0, 0, 0, 0, pad))
    else:
        dAp, Bp, Cp = dA, Bm, Cm
    Y, final = ssd(Xs, dAp, Bp, Cp, L, ssm0)
    Y = Y[:, :T] + x * mx.D.float()[None, None, :, None]
    y = gated_rmsnorm(Y.reshape(1, T, H * P), z, mx.norm.weight, mx.norm.group_size, mx.norm.variance_epsilon)
    out = mx.out_proj(y.to(h.dtype))
    return out, final, new_conv, dA.sum(1)[0]  # log decay per head over the segment


def attn_fwd(at, h, Kc, Vc):
    b, T, _ = h.shape
    q = at.q_proj(h).view(b, T, at.num_heads, at.head_dim).transpose(1, 2)
    k = at.k_proj(h).view(b, T, at.num_key_value_heads, at.head_dim).transpose(1, 2)
    v = at.v_proj(h).view(b, T, at.num_key_value_heads, at.head_dim).transpose(1, 2)
    K = k if Kc is None else torch.cat([Kc, k], dim=2)
    V = v if Vc is None else torch.cat([Vc, v], dim=2)
    Tc = K.shape[2] - T
    rep = at.num_key_value_groups
    Kr, Vr = K.repeat_interleave(rep, dim=1), V.repeat_interleave(rep, dim=1)
    if Tc == 0:
        o = F.scaled_dot_product_attention(q, Kr, Vr, is_causal=T > 1)
    else:
        ar = torch.arange(Tc + T, device=h.device)
        mask = ar[None, :] <= (Tc + torch.arange(T, device=h.device))[:, None]
        o = F.scaled_dot_product_attention(q, Kr, Vr, attn_mask=mask)
    o = o.transpose(1, 2).reshape(b, T, at.num_heads * at.head_dim)
    return at.o_proj(o), K, V


def moe_fwd(m, h):
    shp = h.shape
    x = h.reshape(-1, shp[-1])
    idx, w = m.gate(h)
    out = torch.zeros_like(x, dtype=w.dtype)
    for e in idx.unique().tolist():
        tok, slot = torch.where(idx == e)
        out.index_add_(0, tok, m.experts[e](x[tok]) * w[tok, slot, None])
    return out.to(x.dtype).reshape(shp) + m.shared_experts(h)


# ---------------------------------------------------------------- model
@torch.no_grad()
def forward(model, ids, state, tile_groups=False):
    """Run token ids (1, T) from `state`. Returns final normed hidden (1,T,D), new state,
    per-mamba-layer log decay over this segment {layer: (H,)}."""
    bb = model.backbone
    x = bb.embeddings(ids)
    new = State()
    lds = {}
    for i, blk in enumerate(bb.layers):
        h = blk.norm(x.to(dtype=blk.norm.weight.dtype))
        t = blk.block_type
        if t == "mamba":
            o, new.ssm[i], new.conv[i], lds[i] = mamba_fwd(blk.mixer, h, state.ssm[i], state.conv[i], tile_groups)
        elif t == "attention":
            o, new.K[i], new.V[i] = attn_fwd(blk.mixer, h, state.K.get(i), state.V.get(i))
        elif t == "moe":
            o = moe_fwd(blk.mixer, h)
        else:
            o = blk.mixer(h)
        x = x + o
    return bb.norm_f(x), new, lds


@torch.no_grad()
def logits_at(model, hidden, positions=None):
    hs = hidden[0] if positions is None else hidden[0, positions]
    return model.lm_head(hs.to(model.lm_head.weight.dtype)).float()


@torch.no_grad()
def token_nll(model, hidden, targets, chunk=1024):
    """Mean NLL of targets[t] given hidden[t] (caller aligns them)."""
    tot, n = 0.0, 0
    for s in range(0, targets.shape[0], chunk):
        lg = logits_at(model, hidden[:, s : s + chunk])
        tot += F.cross_entropy(lg, targets[s : s + chunk], reduction="sum").item()
        n += lg.shape[0]
    return tot / max(n, 1)


@torch.no_grad()
def greedy(model, state, prompt_ids, max_new, stop_ids):
    """Greedy decode from `state` after feeding prompt_ids. Returns generated ids (list)."""
    hid, st, _ = forward(model, prompt_ids, state)
    out = []
    nxt = int(logits_at(model, hid, [-1])[0].argmax())
    for _ in range(max_new):
        if nxt in stop_ids:
            break
        out.append(nxt)
        hid, st, _ = forward(model, torch.tensor([[nxt]], device=prompt_ids.device), st)
        nxt = int(logits_at(model, hid, [-1])[0].argmax())
    return out


@torch.no_grad()
def teacher_logits(model, state, prompt_ids, ref_ids):
    """Logits predicting each ref token, given prompt then ref prefix: (len(ref), V)."""
    dev = prompt_ids.device
    ids = torch.cat([prompt_ids, torch.tensor([ref_ids], device=dev, dtype=prompt_ids.dtype)], dim=1)
    hid, _, _ = forward(model, ids, state)
    P = prompt_ids.shape[1]
    pos = list(range(P - 1, P - 1 + len(ref_ids)))
    return logits_at(model, hid, pos)


def kl_rows(lp_ref, lp_arm):
    """KL(ref || arm) per row from logits."""
    a = F.log_softmax(lp_ref, -1)
    b = F.log_softmax(lp_arm, -1)
    return (a.exp() * (a - b)).sum(-1)


# ---------------------------------------------------------------- cartridges
def segment_kv(state_after, state_before):
    """The K, V a segment added on top of state_before."""
    n0 = state_before.kv_len()
    return ({i: K[:, :, n0:] for i, K in state_after.K.items()},
            {i: V[:, :, n0:] for i, V in state_after.V.items()})


def compile_cartridge(model, file_ids, base):
    """Compile one file from the canonical base state (the fixed header). Returns a dict:
    K, V (file's own KV per attention layer), ld (log decay per head per mamba layer),
    Bst (zero-start state contribution: end - exp(ld) * base.ssm), conv (end conv inputs)."""
    _, st, lds = forward(model, file_ids, base)
    K, V = segment_kv(st, base)
    Bst = {i: st.ssm[i] - torch.exp(lds[i])[None, :, None, None] * base.ssm[i] for i in st.ssm}
    return {"K": K, "V": V, "ld": lds, "Bst": Bst, "conv": st.conv, "ntok": file_ids.shape[1]}


def paste(base, carts, mamba="compose"):
    """Build a context state from the base (header) state and cartridges, in order.
    mamba="compose": h <- exp(ld) * h + Bst per file, conv from the last file.
    mamba="none":    Mamba state left as the base (attention-only cartridges)."""
    s = base.clone()
    for i in list(s.K.keys()):
        s.K[i] = torch.cat([base.K[i]] + [c["K"][i] for c in carts], dim=2)
        s.V[i] = torch.cat([base.V[i]] + [c["V"][i] for c in carts], dim=2)
    if mamba == "compose":
        for c in carts:
            for i in s.ssm:
                s.ssm[i] = torch.exp(c["ld"][i])[None, :, None, None] * s.ssm[i] + c["Bst"][i]
        if carts:
            s.conv = {i: v.clone() for i, v in carts[-1]["conv"].items()}
    elif mamba != "none":
        raise ValueError(mamba)
    return s
