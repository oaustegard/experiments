"""Modal job: NVIDIA Nemotron 3.5 Decision 8B as a local stand-in for Jev's difficulty rating.

NVIDIA's own model code runs on the published 4-bit MLX weights (q4), expanded to bf16, so the numbers are those of the
build a Mac would run, up to bf16 rounding. `bf16` runs the original weights. Input is turns.json from nemotron_data.py
(no ids, credential-filtered); nothing derived from it is stored on Modal, only the public weights are cached.

    main --limit 8            pilot: checks the q4 weights and times a pass
    main                      readout logits and the 4,096-wide readout state of every turn, for heads
    lora [--folds 0,1,2]      LoRA on the q4 model, one GPU per fold (NVIDIA's recipe: rank 32, alpha 64, lr 1e-4, batch 16)
    lora --folds=-9 --save    one adapter trained on every turn but the validation sessions, saved to relay-out/adapter.safetensors
"""
import json, os, time
import modal

NV, MLX = "nvidia/NVIDIA-Nemotron-3.5-Decision-8B-BF16", "pratikgx/NVIDIA-Nemotron-3.5-Decision-8B-mlx-4bit"
app = modal.App("nemotron-decision")
image = (modal.Image.debian_slim().pip_install("torch==2.10.0", "transformers>=5.25,<6", "safetensors", "accelerate", "numpy", "huggingface_hub")
         .env({"HF_HOME": "/hf", "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"}))
hf = modal.Volume.from_name("hf-cache-nemotron", create_if_missing=True)
GPU = dict(gpu="L40S", cpu=4, memory=40960, image=image, volumes={"/hf": hf})


def load(quant):
    """The model and tokenizer; for q4 every linear and embedding weight is replaced by its MLX 4-bit value."""
    import torch
    from huggingface_hub import hf_hub_download
    from safetensors import safe_open
    from transformers import AutoModel, AutoTokenizer
    m = AutoModel.from_pretrained(NV, trust_remote_code=True, dtype=torch.bfloat16, attn_implementation="sdpa").cuda().eval()
    info = {}
    if quant == "q4":
        f, P, err, n = hf_hub_download(MLX, "model.safetensors"), dict(m.named_parameters()), [], 0
        with safe_open(f, "pt", device="cuda") as s:
            keys = set(s.keys())
            for k in sorted(keys):
                if not k.endswith(".weight"):
                    continue
                w = s.get_tensor(k)
                base = k[: -len("weight")]
                if base + "scales" in keys:
                    q = (w.to(torch.int64)[..., None] >> (4 * torch.arange(8, device="cuda"))) & 15
                    sc, bi = s.get_tensor(base + "scales").float(), s.get_tensor(base + "biases").float()
                    w = (q.reshape(*sc.shape, -1).float() * sc[..., None] + bi[..., None]).reshape(w.shape[0], -1)
                    n += 1
                    if len(err) < 24:
                        ref = P[k].float(); err.append(float((w - ref).norm() / ref.norm()))
                P[k].data.copy_(w.to(torch.bfloat16)); del w
        info = {"replaced": n, "relative_error_first_layers": [round(e, 3) for e in err]}
        assert n > 200 and max(err) < 0.25, info      # a wrong unpacking gives errors near 1.4
    hf.commit()
    return m, AutoTokenizer.from_pretrained(NV), info


def prep(m, tok, t, spec, order=None, layout=None):
    crit = spec["criteria"]
    names = order or list(crit)
    q = {"type": "choice", "instructions": spec["instructions"], "criteria": {k: crit[k] for k in names}}
    return m.prepare_decisions({"state": t["state"], "questions": {"effort": q}}, tokenizer=tok, decision_attention_layout=layout)[0].model_inputs


@app.function(**GPU, timeout=1500)
def features(turns, spec, quant, layouts):
    import numpy as np, torch
    t0 = time.time(); m, tok, info = load(quant)
    out = {"info": info, "load_s": time.time() - t0, "gpu": torch.cuda.get_device_name()}
    grab = {}
    m.lm_head.register_forward_pre_hook(lambda mod, a: grab.update(h=a[0].float().cpu().numpy()))
    with torch.inference_mode():
        for lay in layouts:
            Z, H, ms, L = [], [], [], []
            for t in turns:
                x = prep(m, tok, t, spec, layout=lay); L.append(x["input_ids"].shape[1])
                torch.cuda.synchronize(); a = time.time()
                z = m(**x).cpu().numpy(); ms.append(1000 * (time.time() - a))
                Z.append(z); H.append(grab["h"][0])
            out[lay] = {"z": np.array(Z, np.float32).tobytes(), "h": np.array(H, np.float16).tobytes(), "ms_p50": float(np.median(ms)), "tokens_mean": float(np.mean(L)), "tokens_max": max(L)}
    out["total_s"] = time.time() - t0
    return out


@app.function(**GPU, timeout=3000)
def train(turns, spec, fold, epochs, limit, save=False):
    """Soft cross-entropy to Jev's probabilities; half the training reads shuffle the options, as in NVIDIA's recipe."""
    import math, random
    import numpy as np, torch
    from torch import nn
    t0 = time.time(); m, tok, _ = load("q4")
    m.requires_grad_(False)
    R, S, HARD = 32, 2.0, ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]

    class Lora(nn.Module):
        def __init__(s, b):
            super().__init__(); s.b = b
            s.A = nn.Parameter(torch.empty(R, b.in_features, device="cuda")); s.B = nn.Parameter(torch.zeros(b.out_features, R, device="cuda"))
            nn.init.kaiming_uniform_(s.A, a=math.sqrt(5))

        def forward(s, x):
            return s.b(x) + (x.float() @ s.A.T @ s.B.T * S).to(x.dtype)
    torch.manual_seed(0)
    for mod in list(m.model.layers.modules()):
        for n, c in list(mod.named_children()):
            if n in HARD:
                setattr(mod, n, Lora(c))
    par = [p for p in m.parameters() if p.requires_grad]
    names = list(spec["criteria"])
    tr = [t for t in turns if t["fold"] != fold and not t["val"]]; va = [t for t in turns if t["fold"] != fold and t["val"]]; te = [t for t in turns if t["fold"] == fold]
    if limit:
        tr, va, te = tr[:limit], va[:8], te[:8]
    opt = torch.optim.AdamW(par, lr=1e-4, betas=(0.9, 0.95), weight_decay=0.0)
    BS = 16; total = math.ceil(len(tr) / BS) * epochs; warm = max(1, int(0.05 * total))
    sch = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: (s + 1) / warm if s < warm else 0.1 + 0.45 * (1 + math.cos(math.pi * (s - warm) / max(1, total - warm))))
    rng, log, res = random.Random(fold), [], {}

    def score(ts):
        with torch.inference_mode():
            return np.array([m(**prep(m, tok, t, spec)).cpu().numpy() for t in ts])
    kl = lambda Z, ts: float(np.mean([(lambda p, g: (g * (np.log(g + 1e-9) - np.log(p + 1e-9))).sum())(np.exp(z - z.max()) / np.exp(z - z.max()).sum(), np.array(t["gold"])) for z, t in zip(Z, ts)]))
    log.append({"epoch": 0, "val_kl": kl(score(va), va), "s": time.time() - t0}); print(fold, log[-1], flush=True)
    for ep in range(1, epochs + 1):
        rng.shuffle(tr); tot = 0.0
        for i in range(0, len(tr), BS):
            b = tr[i: i + BS]
            for t in b:
                o = names[:]
                if rng.random() < 0.5:
                    rng.shuffle(o)
                z = m(**prep(m, tok, t, spec, o))
                g = torch.tensor([t["gold"][names.index(k)] for k in o], device="cuda")
                loss = -(g * torch.log_softmax(z, -1)).sum() / len(b)
                loss.backward(); tot += loss.item() * len(b)
            torch.nn.utils.clip_grad_norm_(par, 1.0); opt.step(); sch.step(); opt.zero_grad(set_to_none=True)
        log.append({"epoch": ep, "train_loss": tot / len(tr), "val_kl": kl(score(va), va), "s": time.time() - t0, "gb": torch.cuda.max_memory_allocated() / 2**30})
        res[ep] = score(te).tolist(); print(fold, log[-1], flush=True)
    blob = None
    if save:                                            # PEFT names: lora_A is rank x in, lora_B is out x rank; scale alpha / rank = 2
        from safetensors.torch import save as st_save
        blob = st_save({f"{n}.lora_{k}.weight": getattr(c, k).detach().to(torch.float16).cpu().contiguous() for n, c in m.named_modules() if isinstance(c, Lora) for k in "AB"},
                       metadata={"rank": str(R), "alpha": str(int(R * S)), "epochs": str(epochs)})
    return {"adapter": blob, "fold": fold, "log": log, "test_i": [t["i"] for t in te], "test_z": res, "n_train": len(tr), "total_s": time.time() - t0}


def _in():
    d = json.load(open("turns.json")); os.makedirs("relay-out", exist_ok=True)
    return d["turns"], d["spec"]


@app.local_entrypoint()
def main(limit: int = 0):
    turns, spec = _in()
    lay = ["state_sees_own_question", "state_sees_no_questions"]
    for q, r in zip(["q4", "bf16"], features.starmap([(turns[:limit or None], spec, q, lay) for q in ("q4", "bf16")])):
        meta = {k: v for k, v in r.items() if k not in lay}
        for l in lay:
            for k in "zh":
                open(f"relay-out/{q}_{l}_{k}.bin", "wb").write(r[l].pop(k))
            meta[l] = r[l]
        print(q, json.dumps(meta), flush=True); json.dump(meta, open(f"relay-out/{q}.json", "w"))


@app.local_entrypoint()
def lora(folds: str = "0,1,2", epochs: int = 3, limit: int = 0, save: bool = False):
    turns, spec = _in()
    for r in train.starmap([(turns, spec, int(f), epochs, limit, save) for f in folds.split(",")]):
        if blob := r.pop("adapter"):
            open("relay-out/adapter.safetensors", "wb").write(blob)
        json.dump(r, open(f"relay-out/lora_{r['fold']}.json", "w")); print(r["fold"], r["log"], r["total_s"], flush=True)
