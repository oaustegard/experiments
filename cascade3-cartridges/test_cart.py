"""CPU checks of cart.py against a tiny random NemotronH built from the model's own remote code.

Run: NEMH_PKG=<dir holding nemh/{modeling,configuration}_nemotron_h.py> python3 test_cart.py
The remote code comes from huggingface.co/nvidia/Nemotron-Labs-Cascade-3-30B-A3B.
"""
import os
import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent / "stubs"))
sys.path.insert(0, os.environ["NEMH_PKG"])
import cart
from nemh import modeling_nemotron_h as mod
from nemh.configuration_nemotron_h import NemotronHConfig

torch.manual_seed(0)


def tiny():
    cfg = NemotronHConfig(
        vocab_size=97, hidden_size=64, hybrid_override_pattern="MEM*EM*E", num_hidden_layers=8,
        mamba_num_heads=8, mamba_head_dim=8, n_groups=2, ssm_state_size=16, chunk_size=8, conv_kernel=4,
        num_attention_heads=4, num_key_value_heads=2, head_dim=16, n_routed_experts=8, num_experts_per_tok=2,
        moe_intermediate_size=32, moe_shared_expert_intermediate_size=48, n_group=1, topk_group=1,
        intermediate_size=32, use_conv_bias=True, mamba_proj_bias=False, attention_bias=False,
    )
    m = mod.NemotronHForCausalLM(cfg).float().eval()
    with torch.no_grad():  # make the Mamba decay and the attention matter
        for blk in m.backbone.layers:
            if blk.block_type == "mamba":
                blk.mixer.A_log.uniform_(-2, 1)
                blk.mixer.dt_bias.uniform_(-3, 0)
            for p in blk.parameters():
                if p.dim() >= 2:
                    p.normal_(0, 0.15)
        m.backbone.embeddings.weight.normal_(0, 1)
        m.lm_head.weight.normal_(0, 0.2)
    return m


def close(a, b, tol, what):
    d = (a - b).abs().max().item()
    assert d < tol, f"{what}: max abs diff {d}"
    print(f"ok  {what}  (max diff {d:.2e})")


def test_ssd():
    b, T, h, p, n = 1, 32, 4, 3, 5
    X = torch.randn(b, T, h, p)
    A = -torch.rand(b, T, h)
    B, C = torch.randn(b, T, h, n), torch.randn(b, T, h, n)
    h0 = torch.randn(b, h, p, n)
    Y, fin = cart.ssd(X, A, B, C, 8, h0)
    Yr, finr = cart.ssd_reference(X, A, B, C, h0)
    close(Y, Yr, 1e-4, "ssd chunked == sequential (outputs)")
    close(fin, finr, 1e-4, "ssd chunked == sequential (final state)")


def test_model(m):
    ids = torch.randint(0, 97, (1, 45))
    s0 = cart.empty_state(m)
    h_all, s_all, _ = cart.forward(m, ids, s0)
    _, s1, _ = cart.forward(m, ids[:, :29], s0)
    h2, s2, _ = cart.forward(m, ids[:, 29:], s1)
    close(h_all[:, 29:], h2, 1e-4, "resume from state == one-shot (hidden)")
    for i in s_all.ssm:
        close(s_all.ssm[i], s2.ssm[i], 1e-4, f"resume == one-shot (ssm layer {i})")
    st = s1
    hs = []
    for t in range(29, 45):
        h, st, _ = cart.forward(m, ids[:, t : t + 1], st)
        hs.append(h)
    close(torch.cat(hs, 1), h_all[:, 29:], 1e-4, "token-by-token decode == one-shot")

    # Against HF's own forward (torch path, rmsnorm_fn from stubs/), which tiles groups.
    # NemotronHBlock.forward opens a CUDA stream unconditionally; make that a no-op on CPU.
    if not torch.cuda.is_available():
        import contextlib
        torch.cuda.default_stream = lambda device=None: None
        torch.cuda.stream = lambda s: contextlib.nullcontext()
    with torch.no_grad():
        ref = m(ids, use_cache=False).logits
    hk, _, _ = cart.forward(m, ids, s0, tile_groups=True)
    close(cart.logits_at(m, hk), ref[0], 1e-3, "driver (tile_groups) == HF forward logits")
    hi, _, _ = cart.forward(m, ids, s0, tile_groups=False)
    d = (cart.logits_at(m, hi) - ref[0]).abs().max().item()
    print(f"info interleaved groups differ from HF torch path by {d:.3f} (expected > 0 with n_groups=2)")


def test_cartridges(m):
    hdr = torch.randint(0, 97, (1, 7))
    f1 = torch.randint(0, 97, (1, 19))
    f2 = torch.randint(0, 97, (1, 23))
    q = torch.randint(0, 97, (1, 6))
    s0 = cart.empty_state(m)
    _, sH, _ = cart.forward(m, hdr, s0)
    # one file: composition is exact
    c1 = cart.compile_cartridge(m, f1, sH)
    sp = cart.paste(sH, [c1], "compose")
    _, strue, _ = cart.forward(m, f1, sH)
    for i in strue.ssm:
        close(sp.ssm[i], strue.ssm[i], 1e-4, f"1-file compose == true (ssm {i})")
    hq_p, _, _ = cart.forward(m, q, sp)
    hq_t, _, _ = cart.forward(m, q, strue)
    close(hq_p, hq_t, 1e-4, "1-file compose: question hidden == true")
    # two files: layer-0 (first mamba) state is exact, deeper layers approximate
    c2 = cart.compile_cartridge(m, f2, sH)
    sp2 = cart.paste(sH, [c1, c2], "compose")
    _, strue2, _ = cart.forward(m, torch.cat([f1, f2], 1), sH)
    first_mamba = min(strue2.ssm)
    # layer-0 inputs do not depend on context, so the transfer is exact there except for the conv seam
    d0 = (sp2.ssm[first_mamba] - strue2.ssm[first_mamba]).abs().max().item()
    print(f"info 2-file compose, first mamba layer state diff {d0:.2e} (conv seam only)")
    for i in strue2.K:
        close(sp2.K[i][:, :, :26], strue2.K[i][:, :, :26], 1e-4, f"2-file KV of header+file1 exact (layer {i})")
    sa = cart.paste(sH, [c1, c2], "none")
    for i in sa.ssm:
        close(sa.ssm[i], sH.ssm[i], 1e-12, f"attention-only keeps header ssm (layer {i})")
    assert sa.kv_len() == 7 + 19 + 23
    print("ok  attention-only paste has all KV")


if __name__ == "__main__":
    test_ssd()
    m = tiny()
    test_model(m)
    test_cartridges(m)
    print("all checks passed")
