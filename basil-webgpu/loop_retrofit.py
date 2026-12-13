"""Train the loop-clock retrofit: distil Basil-1B at S = 4 core loops into S = 2.

The base model stays frozen. A LoopRetrofit (basil_ref.py) holds the trainable set, 12,173,568
parameters: copies of the core layers' adaLN projections, a copy of the DiagonalWrite, and a
zero-initialised loop-index embedding (upstream's `loop_iter_conditioning`). At step 0 the
student computes exactly the checkpoint at S = 2.

Data are decode states from the model's own stepwise rollouts at S = 4 on GSM8K *train*
questions (the sweep evaluates on test). B rollouts run in lock-step: prompts are grouped by
their length in 32-token blocks, so every row of a batch shares positions and KV shapes. Each
denoise pass of the teacher is trained on with probability --train-frac. On a trained pass the
student runs at S = 2 on the same xt, sigma, latent and loop noise, against its own S = 2
prefix cache (built without gradient by the current student at each block), and the loss is
KL(teacher || student) over the full vocabulary at the block's still-open positions. Rows whose
answer ended in an earlier block are masked out.

Multi-GPU: one process per GPU, each with its own rollouts; the retrofit's gradients are
averaged with an all-reduce before every optimizer step.

    python3 loop_retrofit.py --ckpt /path/hf --out-dir runs/s2 --steps 400

Writes --out-dir/{best.pt, last.pt, train_log.jsonl}. best.pt is the lowest held-out KL.
Never imports the upstream Rhine-AI-Lab code.
"""
import argparse
import json
import math
import os
import random
import sys
import time
from collections import defaultdict
from pathlib import Path

import torch
import torch.nn.functional as F

sys.path.insert(0, str(Path(__file__).resolve().parent))
from basil_ref import BasilRef, LoopRetrofit  # noqa: E402
from stepwise import alphas  # noqa: E402

BLOCK = 32


class Rollouts:
    """Lock-step stepwise rollouts of the frozen model (teacher) over a batch of equal-length
    prompts, yielding the inputs of each denoise pass; the student's prefix cache follows along."""

    def __init__(self, bb, parts, dev, s_teacher, s_student, gen_blocks, stop_id, gen):
        self.bb, self.parts, self.dev = bb, parts, dev
        self.st, self.ss = s_teacher, s_student
        self.gen_blocks, self.stop_id, self.gen = gen_blocks, stop_id, gen
        self.al = alphas()
        self.dim = bb.dim

    def gauss(self, B):
        return torch.randn((B, BLOCK, self.dim), generator=self.gen, device=self.dev)

    @torch.no_grad()
    def _extend(self, ids, cache_len, past_t, past_s):
        B = ids.shape[0]
        pos = torch.arange(cache_len, cache_len + BLOCK, device=self.dev)[None].expand(B, -1)
        z = torch.zeros((B, BLOCK, self.dim), device=self.dev)
        sig = torch.zeros(B, device=self.dev)
        nz = self.gauss(B)
        _, _, kt = self.bb.hidden(ids, pos, sig, z, nz, past_t, self.st)
        _, _, ks = self.bb.hidden(ids, pos, sig, z, nz, past_s, self.ss, self.parts)
        return kt, ks

    def run(self, prompts, want):
        """prompts: [B, p_len] long on dev. want(): True to yield this pass.
        Yields dict(ids, pos, sig, latent, noise, past_s, open, t_logits) for chosen passes."""
        B, p_len = prompts.shape
        assert p_len % BLOCK == 0
        past_t = past_s = None
        cache_len = 0
        for b in range(p_len // BLOCK):
            past_t, past_s = self._extend(prompts[:, b * BLOCK:(b + 1) * BLOCK], cache_len, past_t, past_s)
            cache_len += BLOCK
        alive = torch.ones(B, dtype=torch.bool, device=self.dev)
        for _ in range(self.gen_blocks):
            pos = torch.arange(cache_len, cache_len + BLOCK, device=self.dev)[None].expand(B, -1)
            xt = torch.randint(0, self.bb.output.out_features, (B, BLOCK), generator=self.gen, device=self.dev)
            frozen = torch.zeros((B, BLOCK), dtype=torch.bool, device=self.dev)
            latent = torch.zeros((B, BLOCK, self.dim), device=self.dev)
            rows = torch.arange(B, device=self.dev)
            for step in range(BLOCK):
                sig = torch.full((B,), -math.log(max(float(self.al[step]), 1e-12)), device=self.dev)
                nz = self.gauss(B)
                with torch.no_grad():
                    t_logits, t_lat, _ = self.bb.logits(xt, pos, sig, latent, nz, past_t, self.st)
                if want():
                    yield dict(ids=xt.clone(), pos=pos, sig=sig, latent=latent, noise=nz, past_s=past_s,
                               open=(~frozen) & alive[:, None], t_logits=t_logits)
                prob, tok = t_logits.float().softmax(-1).max(-1)
                score = torch.where(frozen, torch.full_like(prob, -math.inf), prob)
                pick = score.argmax(-1)
                xt[rows, pick] = tok[rows, pick]
                frozen[rows, pick] = True
                latent = t_lat
            alive &= ~(xt == self.stop_id).any(-1)
            if not bool(alive.any()):
                return
            past_t, past_s = self._extend(xt, cache_len, past_t, past_s)
            cache_len += BLOCK


def kl_loss(bb, parts, s, n_loops):
    """KL(teacher || student) summed over open positions, the open count, and top-1 agreements."""
    s_logits, _, _ = bb.logits(s["ids"], s["pos"], s["sig"], s["latent"], s["noise"], s["past_s"], n_loops, parts)
    t_lp = F.log_softmax(s["t_logits"].float(), -1)
    s_lp = F.log_softmax(s_logits.float(), -1)
    kl = (t_lp.exp() * (t_lp - s_lp)).sum(-1)  # [B, 32]
    m = s["open"].float()
    agree = ((s_logits.argmax(-1) == s["t_logits"].argmax(-1)).float() * m).sum()
    return (kl * m).sum(), m.sum(), agree


def load_questions(split):
    from loop_sweep import load_gsm8k
    return [q for q, _ in load_gsm8k(None, split)]


def group_prompts(pb, questions):
    """{n_blocks: [prompt ids]} for no-think prompts."""
    groups = defaultdict(list)
    for q in questions:
        p = pb.build(q, think=False)
        groups[len(p) // BLOCK].append(p)
    return groups


def batches(groups, B, rng):
    """Endless batches of B equal-length prompts; a group is picked in proportion to its size."""
    keys = [k for k in groups if groups[k]]
    w = [len(groups[k]) for k in keys]
    while True:
        k = rng.choices(keys, weights=w)[0]
        g = groups[k]
        yield rng.sample(g, B) if len(g) >= B else [rng.choice(g) for _ in range(B)]


@torch.no_grad()
def heldout_eval(bb, parts, dev, a, prompts, stop_id):
    """Mean KL and top-1 agreement over every denoise pass of fixed-seed rollouts of `prompts`."""
    gen = torch.Generator(device=dev).manual_seed(12345)
    ro = Rollouts(bb, parts, dev, a.teacher_loops, a.student_loops, a.eval_blocks, stop_id, gen)
    tot = cnt = agr = 0.0
    for s in ro.run(prompts, lambda: True):
        k, n, g = kl_loss(bb, parts, s, a.student_loops)
        tot, cnt, agr = tot + float(k), cnt + float(n), agr + float(g)
    return tot / max(cnt, 1), agr / max(cnt, 1)


def lr_at(step, a):
    if step < a.warmup:
        return (step + 1) / a.warmup
    p = (step - a.warmup) / max(1, a.steps - a.warmup)
    return 0.5 * (1 + math.cos(math.pi * min(1.0, p)))


def train(rank, world, a):
    import torch.distributed as dist
    if world > 1:
        os.environ.setdefault("MASTER_ADDR", "127.0.0.1")
        os.environ.setdefault("MASTER_PORT", "29517")
        dist.init_process_group("nccl" if a.gpus > 0 else "gloo", rank=rank, world_size=world)
    dev = f"cuda:{rank}" if a.gpus > 0 else "cpu"
    if a.gpus > 0:
        torch.cuda.set_device(dev)
    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    def log(**row):
        if rank == 0:
            row["t"] = round(time.time() - t0, 1)
            print(json.dumps(row), flush=True)
            with open(out / "train_log.jsonl", "a") as f:
                f.write(json.dumps(row) + "\n")

    t0 = time.time()
    model = a.model_fn() if a.model_fn else BasilRef.load(a.ckpt)
    bb = model.backbone.to(dev)
    for p in bb.parameters():
        p.requires_grad_(False)
    parts = LoopRetrofit(bb, seed=a.seed).to(dev)  # same seed on every rank: identical start
    n_train = sum(p.numel() for p in parts.parameters())
    groups = [{"params": list(parts.loop_map.parameters()), "lr": a.lr * a.loop_map_lr_mult}]
    if a.train_only == "all":
        groups.insert(0, {"params": [p for n, p in parts.named_parameters() if not n.startswith("loop_map")],
                          "lr": a.lr})
    else:  # loop_map only: the copies stay at the checkpoint's values
        for n, p in parts.named_parameters():
            p.requires_grad_(n.startswith("loop_map"))
    opt = torch.optim.AdamW(groups, betas=(0.9, 0.95), weight_decay=0.0)
    train_params = [p for g in groups for p in g["params"]]
    base_lrs = [g["lr"] for g in opt.param_groups]

    if a.prompts_fn:
        train_groups, held = a.prompts_fn()
    else:
        from prompt import PromptBuilder
        pb = PromptBuilder(Path(a.ckpt) / "tokenizer" / "tokenizer.json")
        qs = load_questions("train")
        held_q, train_q = qs[-a.heldout_pool:], qs[:-a.heldout_pool]
        train_groups = group_prompts(pb, train_q)
        hg = group_prompts(pb, held_q)
        k = max(hg, key=lambda k: len(hg[k]))
        held = hg[k][:a.heldout]
    stop_id = a.stop_id if a.prompts_fn else pb.ids["im_end"]
    held_t = torch.tensor(held, device=dev)
    log(event="start", world=world, trainable=n_train, train_groups={k: len(v) for k, v in train_groups.items()},
        heldout=len(held), heldout_len=held_t.shape[1])

    best = float("inf")

    def evaluate(step):
        nonlocal best
        if rank == 0:
            kl, ag = heldout_eval(bb, parts, dev, a, held_t, stop_id)
            log(event="eval", step=step, heldout_kl=kl, heldout_top1=ag)
            sd = {k: v.detach().cpu() for k, v in parts.state_dict().items()}
            meta = dict(step=step, heldout_kl=kl, heldout_top1=ag, student_loops=a.student_loops,
                        teacher_loops=a.teacher_loops)
            torch.save({"state_dict": sd, "meta": meta}, out / "last.pt")
            if kl < best:
                best = kl
                torch.save({"state_dict": sd, "meta": meta}, out / "best.pt")
        if world > 1:
            dist.barrier()

    evaluate(0)
    rng = random.Random(a.seed * 7919 + rank)
    gen = torch.Generator(device=dev).manual_seed(a.seed * 104729 + rank)
    ro = Rollouts(bb, parts, dev, a.teacher_loops, a.student_loops, a.gen_blocks, stop_id, gen)
    want = lambda: rng.random() < a.train_frac  # noqa: E731
    stream = (s for prompts in batches(train_groups, a.batch, rng)
              for s in ro.run(torch.tensor(prompts, device=dev), want))
    pool = None
    if a.pool:
        # Fixed-pool test: the first --pool yielded states, cycled with no further rollouts.
        # The student's prefix caches stay as built at step 0.
        pool = []
        for s in stream:
            s["t_logits"] = s["t_logits"].half()
            pool.append(s)
            if len(pool) >= a.pool:
                break
        log(event="pool", states=len(pool), open=sum(int(s["open"].sum()) for s in pool))

        def pool_eval(step):
            with torch.no_grad():
                tot = cnt = agr = 0.0
                for s in pool:
                    k, n, g = kl_loss(bb, parts, s, a.student_loops)
                    tot, cnt, agr = tot + float(k), cnt + float(n), agr + float(g)
            log(event="pool_eval", step=step, pool_kl=tot / max(cnt, 1), pool_top1=agr / max(cnt, 1))

        pool_eval(0)
        stream = (pool[i % len(pool)] for i in range(10 ** 12))
    step, k_sum, n_sum, g_sum, t_step = 0, 0.0, 0.0, 0.0, time.time()
    opt.zero_grad(set_to_none=True)
    while step < a.steps:
        # one optimizer step: --accum passes, the loss normalised by their total open count
        chunk = [next(stream) for _ in range(a.accum)]
        n_tot = sum(float(c["open"].sum()) for c in chunk)
        for c in chunk:
            k, n, g = kl_loss(bb, parts, c, a.student_loops)
            if n_tot > 0 and float(n) > 0:
                (k / n_tot).backward()
            k_sum, n_sum, g_sum = k_sum + float(k.detach()), n_sum + float(n), g_sum + float(g)
        del chunk
        if world > 1:
            for p in train_params:
                if p.grad is None:
                    p.grad = torch.zeros_like(p)
                dist.all_reduce(p.grad)
                p.grad /= world
        gn = float(torch.nn.utils.clip_grad_norm_(train_params, a.clip))
        f = lr_at(step, a)
        for grp, lr0 in zip(opt.param_groups, base_lrs):
            grp["lr"] = lr0 * f
        opt.step()
        opt.zero_grad(set_to_none=True)
        step += 1
        if step % a.log_every == 0 or step == 1:
            log(event="train", step=step, kl=k_sum / max(n_sum, 1), top1=g_sum / max(n_sum, 1), grad_norm=gn,
                lr=a.lr * f, s_per_step=(time.time() - t_step) / (a.log_every if step > 1 else 1),
                loop_map_out=float(parts.loop_map.mlp[-1].weight.abs().max()))
            k_sum = n_sum = g_sum = 0.0
            t_step = time.time()
        if step % a.eval_every == 0 or step == a.steps:
            evaluate(step)
            if pool is not None and rank == 0:
                pool_eval(step)
    log(event="done", step=step, best_heldout_kl=best)
    if world > 1:
        dist.destroy_process_group()


def parse(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", required=False, help="HF snapshot dir (config.json, model.safetensors, tokenizer/)")
    ap.add_argument("--hf-repo", default="Rhine-AI/basil-1b", help="downloaded into --ckpt if absent")
    ap.add_argument("--out-dir", default="runs/retrofit_s2")
    ap.add_argument("--steps", type=int, default=400)
    ap.add_argument("--batch", type=int, default=8, help="rollouts run in lock-step per GPU")
    ap.add_argument("--accum", type=int, default=4, help="trained passes per GPU per optimizer step")
    ap.add_argument("--train-frac", type=float, default=0.25, help="probability a teacher pass is trained on")
    ap.add_argument("--gen-blocks", type=int, default=6, help="generated blocks per training rollout")
    ap.add_argument("--teacher-loops", type=int, default=4)
    ap.add_argument("--student-loops", type=int, default=2)
    ap.add_argument("--lr", type=float, default=5e-5)
    ap.add_argument("--loop-map-lr-mult", type=float, default=10.0)
    ap.add_argument("--warmup", type=int, default=20)
    ap.add_argument("--clip", type=float, default=1.0)
    ap.add_argument("--heldout-pool", type=int, default=200, help="last N train questions, never trained on")
    ap.add_argument("--heldout", type=int, default=16, help="held-out rollouts (one batch)")
    ap.add_argument("--eval-blocks", type=int, default=2)
    ap.add_argument("--eval-every", type=int, default=50)
    ap.add_argument("--log-every", type=int, default=10)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--pool", type=int, default=0, help="fixed-pool test: train on the first N states only")
    ap.add_argument("--train-only", default="all", choices=["all", "loop_map"])
    ap.add_argument("--gpus", type=int, default=None, help="processes, one per GPU; 0 = CPU; default all visible")
    a = ap.parse_args(argv)
    a.model_fn = a.prompts_fn = a.stop_id = None  # test hooks
    return a


def main(argv=None):
    a = parse(argv)
    if a.gpus is None:
        a.gpus = torch.cuda.device_count()
    if a.ckpt and not (Path(a.ckpt) / "model.safetensors").exists():
        from huggingface_hub import snapshot_download
        snapshot_download(a.hf_repo, local_dir=a.ckpt)
    world = max(1, a.gpus)
    if world == 1:
        train(0, 1, a)
    else:
        torch.multiprocessing.spawn(train, args=(world, a), nprocs=world, join=True)


if __name__ == "__main__":
    main()
