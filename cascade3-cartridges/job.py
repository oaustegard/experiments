"""Cascade-3 cartridge test on Modal: do per-file KV/state cartridges reproduce a real prefill?

Arms, for each context (a fixed header, then several source files, then a question):
  true      the files prefilled normally after the header
  compose   per-file cartridges compiled after the header, pasted: attention KV concatenated,
            Mamba state composed h <- exp(sum dt*A) * h + B_file, conv state from the last file
  attnonly  the same attention KV, Mamba and conv state left as after the header
  none      header only, no files

Metrics: accuracy on questions about the files (graded from the AST), KL(true || arm) over the
true arm's answer tokens (teacher-forced), the same on a 3-sentence summary, and the relative
error of each arm's Mamba state against the true state.

Run (from this directory, through the hub's relay):
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out results/ -- run --detach job.py
"""
import json
import os
import time
from pathlib import Path

import modal

APP = "cascade3-cartridges"
REPO = "nvidia/Nemotron-Labs-Cascade-3-30B-A3B"
MP = "/weights/cascade3"
REQUESTS_TAG = "v2.32.3"

app = modal.App(APP)
vol = modal.Volume.from_name("cascade3-weights", create_if_missing=True)
out_vol = modal.Volume.from_name("cascade3-cartridges-out", create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "torch==2.8.0",
        "transformers==4.56.1",
        "accelerate>=1.0,<2",
        "safetensors",
        "huggingface_hub>=0.34,<1.0",
        "hf_xet",
    )
    .env({"PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"})
    .add_local_python_source("cart")
    .add_local_dir("stubs", "/root/stubs")
    .add_local_dir("unseen", "/root/unseen")
)


@app.function(image=image, cpu=4, memory=16384, timeout=3600, volumes={"/weights": vol})
def download():
    from huggingface_hub import snapshot_download

    marker = os.path.join(MP, "model.safetensors.index.json")
    if os.path.exists(marker) and len([f for f in os.listdir(MP) if f.endswith(".safetensors")]) == 13:
        return "cached"
    t = time.time()
    snapshot_download(REPO, local_dir=MP, allow_patterns=["*.safetensors", "*.json", "*.py", "*.jinja"])
    vol.commit()
    return f"downloaded in {time.time() - t:.0f} s"


# ------------------------------------------------------------------ questions
def fetch_sources(unseen_dir):
    """{display path: source}. requests/* from GitHub at REQUESTS_TAG; the unseen context from
    files bundled in unseen/ (named <dir>__<file>.py), written after the model's release."""
    import urllib.request

    files = {}
    for path in sorted({f for fs in CONTEXTS.values() for f in fs}):
        if path.startswith("requests/"):
            url = f"https://raw.githubusercontent.com/psf/requests/{REQUESTS_TAG}/src/{path}"
            req = urllib.request.Request(url, headers={"User-Agent": "cartridge-test"})
            files[path] = urllib.request.urlopen(req, timeout=60).read().decode()
        else:
            with open(os.path.join(unseen_dir, path.replace("/", "__"))) as f:
                files[path] = f.read()
    return files


def param_list(fn, in_class):
    a = fn.args
    names = [x.arg for x in a.posonlyargs + a.args]
    if in_class and names and names[0] in ("self", "cls"):
        names = names[1:]
    if a.vararg:
        names.append("*" + a.vararg.arg)
    names += [x.arg for x in a.kwonlyargs]
    if a.kwarg:
        names.append("**" + a.kwarg.arg)
    return names


def make_questions(ctx_files, sources, rng, n_params=8, n_which=3, n_const=3):
    import ast

    params, defs, consts = [], {}, []
    for fi, name in enumerate(ctx_files):
        tree = ast.parse(sources[name])
        seen = {}
        for node in tree.body:
            items = []
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                items.append((None, node))
                defs.setdefault(node.name, set()).add((name, "function"))
            elif isinstance(node, ast.ClassDef):
                defs.setdefault(node.name, set()).add((name, "class"))
                for sub in node.body:
                    if isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        items.append((node.name, sub))
            elif isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
                tgt = node.targets[0].id
                if (tgt.isupper() or tgt.startswith("__")) and isinstance(node.value, ast.Constant) \
                        and isinstance(node.value.value, (str, int, float)) and not isinstance(node.value.value, bool):
                    consts.append({"type": "const", "file": name, "fi": fi, "name": tgt, "gt": str(node.value.value)})
            for cls, fn in items:
                key = f"{cls}.{fn.name}" if cls else fn.name
                seen[key] = seen.get(key, 0) + 1
                plist = param_list(fn, cls is not None)
                if 2 <= len(plist) <= 6:
                    params.append({"type": "params", "file": name, "fi": fi, "target": key,
                                   "kind": "method" if cls else "function", "gt": plist})
        params = [p for p in params if p["file"] != name or seen.get(p["target"], 0) == 1]
    rng.shuffle(params)
    by_file = {}
    for p in params:
        by_file.setdefault(p["fi"], []).append(p)
    chosen = []
    while len(chosen) < n_params and any(by_file.values()):
        for fi in sorted(by_file):
            if by_file[fi] and len(chosen) < n_params:
                chosen.append(by_file[fi].pop())
    which = []
    if len(ctx_files) > 1:
        uniq = [(nm, next(iter(v))) for nm, v in defs.items() if len(v) == 1 and not nm.startswith("_")]
        rng.shuffle(uniq)
        for nm, (fname, kind) in uniq[:n_which]:
            which.append({"type": "which", "file": fname, "fi": ctx_files.index(fname), "name": nm,
                          "kind": kind, "gt": fname})
    rng.shuffle(consts)
    qs = chosen + which + consts[:n_const]
    for q in qs:
        if q["type"] == "params":
            q["q"] = (f"List the parameter names of the {q['kind']} `{q['target']}` in `{q['file']}`, in "
                      "order, excluding self and cls. Write *args/**kwargs style parameters with their stars. "
                      "Reply with a comma-separated list only.")
        elif q["type"] == "which":
            q["q"] = f"Which file defines the {q['kind']} `{q['name']}`? Reply with the file path only."
        else:
            q["q"] = f"In `{q['file']}`, what is the value assigned to `{q['name']}`? Reply with the value only."
    return qs


def grade(q, ans, ctx_files):
    import re

    a = ans.strip().strip("`").strip()
    if q["type"] == "params":
        a = re.sub(r"[\[\]()`]", "", a)
        got = []
        for part in a.split(","):
            p = part.strip().split("=")[0].split(":")[0].strip()
            if p and p not in ("self", "cls", "*", "/"):
                got.append(p)
        return got == q["gt"]
    if q["type"] == "which":
        base = lambda p: p.rsplit("/", 1)[-1]
        hits = [f for f in ctx_files if re.search(r"(?<![\w.])" + re.escape(base(f)) + r"\b", a)]
        return hits == [q["gt"]]
    norm = lambda s: s.strip().strip("'\"` ").strip()
    return norm(a) == norm(q["gt"])


# ------------------------------------------------------------------ experiment
_R = lambda *names: [f"requests/{n}" for n in names]
CONTEXTS = {
    "small-files": _R("__version__.py", "api.py", "auth.py", "hooks.py", "structures.py", "exceptions.py",
                      "status_codes.py", "compat.py", "certs.py", "packages.py"),
    "two-large": _R("sessions.py", "adapters.py"),
    "mixed": _R("cookies.py", "help.py", "models.py"),
    # written 2026-12-15..20, after the model's release: answers cannot come from memory
    "unseen": ["modal-relay/server.py", "modal-relay/test_server.py", "cascade3-cartridges/cart.py"],
}
HEADER = ("<|im_start|>system\nYou are a precise coding assistant. Answer with exactly what is asked, "
          "nothing else.<|im_end|>\n<|im_start|>user\nBelow are source files from a Python code base.\n\n")
SUMMARY_Q = "In three sentences, summarize what these files do."
MAX_CTX = 18000


@app.function(image=image, gpu="A100-80GB", cpu=8, memory=65536, timeout=3600,
              volumes={"/weights": vol, "/out": out_vol})
def run():
    import random
    import sys

    sys.path.insert(0, "/root/stubs")
    import cart
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    T0 = time.time()
    log = lambda *a: print(f"[{time.time() - T0:7.1f}s]", *a, flush=True)
    res = {"model": REPO, "requests": REQUESTS_TAG, "sanity": {}, "contexts": {}, "timing": {}}

    tok = AutoTokenizer.from_pretrained(MP)
    model = AutoModelForCausalLM.from_pretrained(MP, trust_remote_code=True, torch_dtype=torch.bfloat16,
                                                 device_map="cuda").eval()
    res["timing"]["load_s"] = time.time() - T0
    log("model loaded", torch.cuda.memory_allocated() / 2**30, "GiB")
    dev = "cuda"
    enc = lambda s: torch.tensor([tok.encode(s, add_special_tokens=False)], device=dev)
    stop = {tok.convert_tokens_to_ids("<|im_end|>"), model.config.eos_token_id}
    stop = {s for s in stop if isinstance(s, int) and s >= 0}

    sources = fetch_sources("/root/unseen")
    log("source files", len(sources))
    qblock = lambda q: f"Question: {q}<|im_end|>\n<|im_start|>assistant\n<think></think>"
    fblock = lambda path: f"### {path}\n```python\n{sources[path].rstrip()}\n```\n\n"

    s0 = cart.empty_state(model)
    H = enc(HEADER)
    _, SH, _ = cart.forward(model, H, s0)

    # ---------------- sanity 1: driver vs HF forward, and the group mapping
    try:
        f1 = enc(fblock("requests/sessions.py"))[:, :1024]
        ids = torch.cat([H, f1[:, :150]], 1)
        with torch.no_grad():
            ref = model(ids, use_cache=False).logits[0].float()
        hk, _, _ = cart.forward(model, ids, s0, tile_groups=True)
        lk = cart.logits_at(model, hk)
        res["sanity"]["driver_tile_vs_hf_max_abs_logit"] = (lk - ref).abs().max().item()
        res["sanity"]["driver_tile_vs_hf_mean_kl"] = cart.kl_rows(ref, lk).mean().item()
        for name, tg in (("interleave", False), ("tile", True)):
            hid, _, _ = cart.forward(model, f1, SH, tile_groups=tg)
            res["sanity"][f"nll_sessions_1024_{name}"] = cart.token_nll(model, hid[:, :-1], f1[0, 1:])
        log("sanity mapping", res["sanity"])
    except Exception as e:  # noqa: BLE001 -- record the failure and run the experiment anyway
        res["sanity"]["hf_compare_error"] = repr(e)
        log("sanity hf compare failed", repr(e))

    rng = random.Random(0)
    for cname, files in CONTEXTS.items():
        tc = time.time()
        fids = [enc(fblock(f)) for f in files]
        while sum(x.shape[1] for x in fids) > MAX_CTX and len(fids) > 1:
            fids.pop()
            files = files[: len(fids)]
        C = {"files": files, "file_tokens": [x.shape[1] for x in fids], "header_tokens": H.shape[1]}
        log(cname, files, C["file_tokens"])

        # true arm, file by file, with per-file NLL
        ST, nll = SH, []
        for x in fids:
            hid, ST, _ = cart.forward(model, x, ST)
            nll.append(cart.token_nll(model, hid[:, :-1], x[0, 1:]))
        C["file_nll"] = nll
        # cartridges
        carts = [cart.compile_cartridge(model, x, SH) for x in fids]
        C["cartridge_bytes"] = [
            sum(v.numel() * v.element_size() for v in list(c["K"].values()) + list(c["V"].values()))
            + sum(v.numel() * 4 for v in c["Bst"].values()) for c in carts]
        C["kv_bytes"] = [sum(v.numel() * v.element_size() for v in list(c["K"].values()) + list(c["V"].values()))
                         for c in carts]
        dec = torch.stack([torch.stack([torch.exp(c["ld"][i]) for i in sorted(c["ld"])]) for c in carts])  # f,L,H
        C["decay"] = {"frac_heads_gt_0.01": (dec > 0.01).float().mean().item(),
                      "frac_heads_gt_0.5": (dec > 0.5).float().mean().item(),
                      "per_file_frac_gt_0.01": (dec > 0.01).float().mean((1, 2)).tolist(),
                      "per_layer_frac_gt_0.01": (dec > 0.01).float().mean((0, 2)).tolist()}
        # noise floor: the same tokens prefilled in fixed 2,048-token chunks that ignore file
        # boundaries. Exact in real arithmetic; any difference from "true" is bf16 kernel and
        # segmentation noise. (One pass over 12K+ tokens ran out of memory on an A100-80GB.)
        allf, ST1 = torch.cat(fids, 1), SH
        for s in range(0, allf.shape[1], 2048):
            _, ST1, _ = cart.forward(model, allf[:, s : s + 2048], ST1)
        torch.cuda.empty_cache()
        arms = {"true": ST, "true_chunked": ST1, "compose": cart.paste(SH, carts, "compose"),
                "attnonly": cart.paste(SH, carts, "none"), "none": SH}
        # state-level error vs true
        C["state_relerr"] = {}
        for a in ("true_chunked", "compose", "attnonly", "none"):
            errs = [((arms[a].ssm[i] - ST.ssm[i]).norm() / ST.ssm[i].norm()).item() for i in sorted(ST.ssm)]
            C["state_relerr"][a] = {"mean": sum(errs) / len(errs), "per_layer": errs}
        kv_ok = all(torch.equal(arms["compose"].K[i][:, :, : H.shape[1] + fids[0].shape[1]],
                                ST.K[i][:, :, : H.shape[1] + fids[0].shape[1]]) for i in ST.K)
        C["kv_header_file1_bitwise_equal"] = kv_ok
        C["timing_prefill_compile_s"] = time.time() - tc
        log(cname, "state relerr", {a: round(v["mean"], 4) for a, v in C["state_relerr"].items()},
            "decay>0.01", round(C["decay"]["frac_heads_gt_0.01"], 3))

        # questions
        qs = make_questions(files, sources, rng)
        for q in qs:
            qi = enc(qblock(q["q"]))
            q["answers"], q["correct"] = {}, {}
            for a, st in arms.items():
                ids = cart.greedy(model, st, qi, 48, stop)
                q["answers"][a] = tok.decode(ids)
                q["correct"][a] = grade(q, q["answers"][a], files)
                if a == "true":
                    ref_ids = ids
            q["kl_mean"], q["kl_first"], q["top1"] = {}, {}, {}
            if ref_ids:
                lt = cart.teacher_logits(model, arms["true"], qi, ref_ids)
                for a, st in arms.items():
                    la = lt if a == "true" else cart.teacher_logits(model, st, qi, ref_ids)
                    kl = cart.kl_rows(lt, la)
                    q["kl_mean"][a] = kl.mean().item()
                    q["kl_first"][a] = kl[0].item()
                    q["top1"][a] = (la.argmax(-1) == lt.argmax(-1)).float().mean().item()
        C["questions"] = qs
        acc = {a: sum(q["correct"][a] for q in qs) / len(qs) for a in arms}
        C["accuracy"] = acc
        log(cname, "accuracy", acc)

        # summary (gist)
        qi = enc(qblock(SUMMARY_Q))
        summ = {a: cart.greedy(model, st, qi, 120, stop) for a, st in arms.items()}
        lt = cart.teacher_logits(model, arms["true"], qi, summ["true"])
        C["summary"] = {"text": {a: tok.decode(v) for a, v in summ.items()}, "kl_mean": {}, "top1": {}}
        for a, st in arms.items():
            la = lt if a == "true" else cart.teacher_logits(model, st, qi, summ["true"])
            C["summary"]["kl_mean"][a] = cart.kl_rows(lt, la).mean().item()
            C["summary"]["top1"][a] = (la.argmax(-1) == lt.argmax(-1)).float().mean().item()
        log(cname, "summary KL", C["summary"]["kl_mean"])
        C["timing_total_s"] = time.time() - tc
        res["contexts"][cname] = C
        with open("/out/results.json", "w") as f:
            json.dump(res, f, indent=1)
        out_vol.commit()

    # sanity 2: one-shot vs resumed prefill, at the last position of a question
    x = enc(fblock("requests/sessions.py"))[:, :2000]
    qi = enc(qblock(SUMMARY_Q))
    h1, _, _ = cart.forward(model, torch.cat([H, x, qi], 1), s0)
    _, sx, _ = cart.forward(model, x, SH)
    h2, _, _ = cart.forward(model, qi, sx)
    res["sanity"]["oneshot_vs_resumed_kl_last"] = cart.kl_rows(cart.logits_at(model, h1, [-1]),
                                                               cart.logits_at(model, h2, [-1])).item()
    res["timing"]["total_s"] = time.time() - T0
    with open("/out/results.json", "w") as f:
        json.dump(res, f, indent=1)
    out_vol.commit()
    log("done", res["sanity"])
    return res


REPEAT_BUG = "{}.repeat(1, 1, self.num_heads // self.n_groups, 1)"
REPEAT_FIX = "{}.repeat_interleave(self.num_heads // self.n_groups, dim=2, output_size=self.num_heads)"


@app.function(image=image, gpu="A100-80GB", cpu=8, memory=65536, timeout=1200,
              volumes={"/weights": vol, "/out": out_vol})
def sanity():
    """Driver vs NVIDIA's forward with the group-mapping fix applied to our copy of the remote
    code, NLL under each mapping, and one-shot vs resumed prefill, on the real weights."""
    import shutil
    import sys

    sys.path.insert(0, "/root/stubs")
    import cart
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    out = {}
    path = Path(MP) / "modeling_nemotron_h.py"
    src = path.read_text()
    if REPEAT_BUG.format("B") in src:
        shutil.copy(path, str(path) + ".orig")
        for v in ("B", "C"):
            src = src.replace(REPEAT_BUG.format(v), REPEAT_FIX.format(v))
        path.write_text(src)
        vol.commit()
    out["remote_code_patched"] = REPEAT_FIX.format("B") in path.read_text()

    tok = AutoTokenizer.from_pretrained(MP)
    model = AutoModelForCausalLM.from_pretrained(MP, trust_remote_code=True, torch_dtype=torch.bfloat16,
                                                 device_map="cuda").eval()
    enc = lambda s: torch.tensor([tok.encode(s, add_special_tokens=False)], device="cuda")
    sources = fetch_sources("/root/unseen")
    fb = lambda p: f"### {p}\n```python\n{sources[p].rstrip()}\n```\n\n"
    s0 = cart.empty_state(model)
    H = enc(HEADER)
    _, SH, _ = cart.forward(model, H, s0)
    f1 = enc(fb("requests/sessions.py"))[:, :1024]

    ids = torch.cat([H, f1[:, :150]], 1)
    with torch.no_grad():
        ref = model(ids, use_cache=False).logits[0].float()
    for name, tg in (("interleave", False), ("tile", True)):
        h, _, _ = cart.forward(model, ids, s0, tile_groups=tg)
        lg = cart.logits_at(model, h)
        out[f"driver_{name}_vs_patched_hf_max_abs_logit"] = (lg - ref).abs().max().item()
        out[f"driver_{name}_vs_patched_hf_mean_kl"] = cart.kl_rows(ref, lg).mean().item()
        hid, _, _ = cart.forward(model, f1, SH, tile_groups=tg)
        out[f"nll_sessions_1024_{name}"] = cart.token_nll(model, hid[:, :-1], f1[0, 1:])

    x = enc(fb("requests/sessions.py"))[:, :2000]
    qi = enc(f"Question: {SUMMARY_Q}<|im_end|>\n<|im_start|>assistant\n<think></think>")
    h1, _, _ = cart.forward(model, torch.cat([H, x, qi], 1), s0)
    _, sx, _ = cart.forward(model, x, SH)
    h2, _, _ = cart.forward(model, qi, sx)
    out["oneshot_vs_resumed_kl_last"] = cart.kl_rows(cart.logits_at(model, h1, [-1]),
                                                     cart.logits_at(model, h2, [-1])).item()
    with open("/out/sanity.json", "w") as f:
        json.dump(out, f, indent=1)
    out_vol.commit()
    print(json.dumps(out, indent=1), flush=True)
    return out


@app.local_entrypoint()
def sanity_main():
    res = sanity.remote()
    os.makedirs("relay-out", exist_ok=True)
    with open("relay-out/sanity.json", "w") as f:
        json.dump(res, f, indent=1)


@app.local_entrypoint()
def main():
    print("download:", download.remote())
    res = run.remote()
    os.makedirs("relay-out", exist_ok=True)
    with open("relay-out/results.json", "w") as f:
        json.dump(res, f, indent=1)
