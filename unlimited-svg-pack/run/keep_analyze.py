"""Local analysis of the keep_job.py output. Regenerates results/keep.json and prints the summary table.

    python3 run/keep_analyze.py            # reads results/keep/ (and out/keep/ when present, refreshing results/keep/ from it)

Inputs, as keep_job.py writes them (pulled with scripts/kaggle_job.py pull SLUG out/keep):
  out/keep/raw/<name>.npz       per-token routing (prefill and decode) of the unmasked run; large, kept in out/keep only
  out/keep/gens/*.json          output ids and text of every unmasked and masked run
  out/keep/meta.json, masks_index.json, masks.npz, inputs/<name>.png (512 px padded inputs, not redistributed)
results/keep/ holds the small derived inputs this script rebuilds from out/keep: stats.json (per-image routing counts and mass),
gens.json (ids and text), meta.json, masks_index.json. The analysis reads only results/keep/ plus the optional inputs/ images.
Needs numpy, scikit-image, cairosvg (pip install --target out/pylib cairosvg scikit-image; run with PYTHONPATH=out/pylib).
"""
import io
import json
import re
import shutil
import sys
from pathlib import Path
from xml.etree import ElementTree

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT / "out" / "pylib"))
import keep_job as kj  # noqa: E402  (numpy-only parts: decode_stats, fit_selectors)

RES = ROOT / "results" / "keep"
RAW = ROOT / "out" / "keep"
NL, NE = kj.NL, kj.NE
ROUTED_PARAMS, TOTAL_PARAMS = 2.42e9, 3.33e9
Q4_BITS = 4.5          # 4-bit codes plus one fp16 scale per 32 weights
KS = (16, 32)


# ---------------------------------------------------------------- refresh results/keep from out/keep

def refresh():
    if not (RAW / "raw").exists():
        return
    RES.mkdir(parents=True, exist_ok=True)
    stats = {}
    for f in sorted((RAW / "raw").glob("*.npz")):
        z = np.load(f)
        s = kj.decode_stats(z["pre_idx"], z["pre_w"], z["dec_idx"], z["dec_w"])
        stats[f.stem] = {k: (v.round(4).tolist() if isinstance(v, np.ndarray) else v) for k, v in s.items()}
    failed = sorted(p.stem for p in (RAW / "raw").glob("*.FAILED")) + sorted(p.stem for p in (RAW / "gens").glob("*.FAILED"))
    (RES / "stats.json").write_text(json.dumps(stats))
    gens = {}
    for f in sorted((RAW / "gens").glob("*.json")):
        gens[f.stem] = json.loads(f.read_text())
    (RES / "gens.json").write_text(json.dumps(dict(gens=gens, failed=failed)))
    for n in ("meta.json", "masks_index.json"):
        if (RAW / n).exists():
            shutil.copy(RAW / n, RES / n)


# ---------------------------------------------------------------- helpers

def cover_n(v, p):
    """Fewest experts whose mass reaches fraction p of the total."""
    v = np.sort(np.asarray(v, float))[::-1]
    tot = v.sum()
    if tot <= 0:
        return None
    return int(np.searchsorted(np.cumsum(v) / tot, p - 1e-12) + 1)


def stat_arr(st, key):
    return np.array(st[key], float)


def svg_of(text):
    m = re.search(r"<svg\b.*?</svg>", text, re.DOTALL)
    return m.group() if m else None


def well_formed(text):
    s = svg_of(text)
    if s is None:
        return False
    try:
        ElementTree.fromstring(s)
        return True
    except ElementTree.ParseError:
        return False


def render(text, size=512):
    """Grey float image of the SVG on white, or None."""
    s = svg_of(text)
    if s is None:
        return None
    try:
        import cairosvg
        from PIL import Image
        png = cairosvg.svg2png(bytestring=s.encode("utf-8"), output_width=size, output_height=size, background_color="white")
        return np.asarray(Image.open(io.BytesIO(png)).convert("L"), float)
    except Exception:
        return None


def ssim(a, b):
    if a is None or b is None:
        return None
    from skimage.metrics import structural_similarity
    return float(structural_similarity(a, b, data_range=255))


def prefix_len(a, b):
    n = min(len(a), len(b))
    for i in range(n):
        if a[i] != b[i]:
            return i
    return n


def mean(x):
    x = [v for v in x if v is not None]
    return float(np.mean(x)) if x else None


def r(x, d=4):
    return None if x is None else round(float(x), d)


# ---------------------------------------------------------------- analysis

def main():
    refresh()
    if not (RES / "stats.json").exists():
        sys.exit("no results/keep/stats.json: pull the job output into out/keep first (see docstring)")
    stats = {n: {k: (np.array(v) if isinstance(v, list) else v) for k, v in s.items()} for n, s in json.loads((RES / "stats.json").read_text()).items()}
    G = json.loads((RES / "gens.json").read_text())
    gens, failed = G["gens"], G["failed"]
    meta = json.loads((RES / "meta.json").read_text())
    mi = json.loads((RES / "masks_index.json").read_text())
    cfg = meta["cfg"]
    train = [n for n in mi["train"] if n in stats]
    test = [n for n in mi["test"] if n in stats]
    names = [n for n in meta["all"]]
    completed = [n for n in names if n in stats]
    max_new = cfg["max_new"]
    out = dict(config=dict(cfg, n_images=len(names), n_completed=len(completed), n_train=len(train), n_test=len(test), failed=failed,
                           missing=[n for n in names if n not in stats], groups={g: sum(1 for _, gg, _ in meta["items"] if gg == g) for g in sorted({gg for _, gg, _ in meta["items"]})},
                           job_wall_seconds=meta.get("gpu_seconds_wall"), n_gpus=meta.get("ngpu")),
               train=train, test=test)

    # 1. per-layer coverage
    dm = np.stack([_n(stats[n]["dec_mass"]) for n in completed]) if completed else None
    pooled = np.stack([stats[n]["dec_mass"] for n in completed]).sum(0)           # [NL, NE]
    layers = []
    for l in range(NL):
        touched = [int((stats[n]["pre_count"][l] > 0).sum()) for n in completed]
        pc95 = [cover_n(stats[n]["dec_mass"][l], .95) for n in completed]
        pc99 = [cover_n(stats[n]["dec_mass"][l], .99) for n in completed]
        in_pre = [float(stats[n]["dec_mass"][l][stats[n]["pre_count"][l] > 0].sum() / max(stats[n]["dec_mass"][l].sum(), 1e-12)) for n in completed]
        layers.append(dict(layer=l + 1,
                           prefill_touched=dict(mean=r(mean(touched), 2), min=min(touched), max=max(touched)),
                           decode_touched_pooled=int((pooled[l] > 0).sum()),
                           cover95=dict(pooled=cover_n(pooled[l], .95), per_image_mean=r(mean(pc95), 2), per_image_median=float(np.median(pc95)), per_image_max=max(pc95)),
                           cover99=dict(pooled=cover_n(pooled[l], .99), per_image_mean=r(mean(pc99), 2), per_image_median=float(np.median(pc99)), per_image_max=max(pc99)),
                           decode_mass_on_prefill_touched=r(mean(in_pre))))
    out["coverage"] = dict(layers=layers, mean_over_layers=dict(
        prefill_touched=r(mean([x["prefill_touched"]["mean"] for x in layers]), 2),
        cover95_pooled=r(mean([x["cover95"]["pooled"] for x in layers]), 2), cover99_pooled=r(mean([x["cover99"]["pooled"] for x in layers]), 2),
        cover95_per_image=r(mean([x["cover95"]["per_image_mean"] for x in layers]), 2), cover99_per_image=r(mean([x["cover99"]["per_image_mean"] for x in layers]), 2),
        decode_mass_on_prefill_touched=r(mean([x["decode_mass_on_prefill_touched"] for x in layers]))))

    # 2. selector recall on test images (selectors refit here from train stats; must equal the masks the job used)
    ks = tuple(cfg["ks"])
    tr_s = [{k: (v if not isinstance(v, np.ndarray) else v) for k, v in stats[n].items()} for n in train]
    te_s = [stats[n] for n in test]
    masks, info = kj.fit_selectors(tr_s, te_s, ks)
    out["predictor"] = dict(lambda_scale_c_per_layer=info["lambda_c"], loo_r2_per_layer=[r(x, 3) for x in info["loo_r2"]],
                            note="ridge from prefill frequency vector to decode routing-mass share, per layer; lambda chosen by leave-one-out on the train split; loo_r2 is 1 - LOO SSE / total variance")
    try:
        MK = np.load(RAW / "masks.npz")
        same = all(np.array_equal(MK[f"{s}_k{k}_{n}"], masks[s][k][i]) for s in kj.SELECTORS for k in ks for i, n in enumerate(test) if f"{s}_k{k}_{n}" in MK.files)
        out["predictor"]["refit_matches_job_masks"] = bool(same)
    except FileNotFoundError:
        out["predictor"]["refit_matches_job_masks"] = None
    recall = {}
    for k in ks:
        row = {}
        sel_masks = dict(masks)
        for s in list(kj.SELECTORS) + ["oracle"]:
            vals = np.zeros((len(test), NL))
            for i, n in enumerate(test):
                dmass = stats[n]["dec_mass"]
                if s == "oracle":
                    m = np.zeros((NL, NE), bool)
                    np.put_along_axis(m, np.argsort(-dmass, axis=-1)[:, :k], True, axis=-1)
                else:
                    m = masks[s][k][i]
                vals[i] = (dmass * m).sum(-1) / np.maximum(dmass.sum(-1), 1e-12)
            row[s] = dict(mean=r(vals.mean()), worst_image=r(vals.mean(1).min()), worst_layer=r(vals.mean(0).min()), per_layer=[r(x) for x in vals.mean(0)])
        recall[f"k{k}"] = row
    out["recall_of_decode_mass"] = dict(split="test", chance=r(max(ks) / NE), by_k=recall)

    # 3. masked vs unmasked generations
    thumbs = {}
    for n in names:
        p = RAW / "inputs" / f"{n}.png"
        if p.exists():
            from PIL import Image
            thumbs[n] = np.asarray(Image.open(p).convert("L"), float)
    base = {n: gens[f"base-{n}"] for n in test if f"base-{n}" in gens}
    base_render = {n: render(g["text"]) for n, g in base.items()}

    def block(rows):
        """rows: list of (name, gen) -> aggregate metrics against the unmasked output of the same image."""
        pre, wf, ss_u, ss_i, cap, nrend = [], [], [], [], 0, 0
        ntok = []
        for n, g in rows:
            b = base[n]
            pre.append(prefix_len(g["ids"], b["ids"]))
            ntok.append(len(g["ids"]))
            ok = well_formed(g["text"])
            wf.append(ok)
            cap += int(g.get("hit_cap", False))
            rd = render(g["text"]) if ok else None
            if rd is not None:
                nrend += 1
            ss_u.append(ssim(rd, base_render[n]) if n in base_render else None)
            ss_i.append(ssim(rd, thumbs.get(n)))
        return dict(n=len(rows), identical_prefix_mean=r(mean(pre), 1), identical_prefix_median=r(float(np.median(pre)) if pre else None, 1),
                    identical_prefix_frac_of_unmasked=r(mean([p / max(len(base[n]["ids"]), 1) for p, (n, _) in zip(pre, rows)])),
                    fully_identical=int(sum(p == len(g["ids"]) == len(base[n]["ids"]) for p, (n, g) in zip(pre, rows))),
                    well_formed_svg=int(sum(wf)), well_formed_frac=r(sum(wf) / max(len(wf), 1)), rendered=nrend,
                    ssim_vs_unmasked_mean=r(mean(ss_u)), ssim_vs_input_mean=r(mean(ss_i)), hit_token_cap=cap, mean_new_tokens=r(mean(ntok), 1))

    unm_rows = [(n, base[n]) for n in test if n in base]
    ref = block(unm_rows) if unm_rows else None
    masked = {}
    for k in ks:
        for s in kj.SELECTORS:
            rows = [(n, gens[f"mask-{s}-k{k}-{n}"]) for n in test if f"mask-{s}-k{k}-{n}" in gens and n in base]
            masked.setdefault(f"k{k}", {})[s] = block(rows) if rows else None
    out["generation"] = dict(split="test", max_new_tokens=max_new, unmasked=ref, masked=masked,
                             note="ssim on 512x512 grey renders (cairosvg, white background); vs_input compares to the 2048-pad-gray input thumbnail (None when out/keep/inputs is absent); "
                                  "ssim means are over outputs that are well formed and render")

    # 4. byte saving of a static prune of the q4 pack
    routed_q4 = ROUTED_PARAMS * Q4_BITS / 8
    total_q4 = TOTAL_PARAMS * Q4_BITS / 8
    out["static_prune_bytes"] = dict(
        assumption=f"{Q4_BITS} bits/weight (4-bit codes + fp16 scale per 32); routed experts {ROUTED_PARAMS / 1e9:.2f}B of {TOTAL_PARAMS / 1e9:.2f}B params; ungzipped",
        routed_experts_mb=r(routed_q4 / 1e6, 0), whole_model_mb=r(total_q4 / 1e6, 0),
        by_k={f"k{k}": dict(kept_experts_per_layer=k, saved_mb=r(routed_q4 * (1 - k / NE) / 1e6, 0), saved_frac_of_pack=r(ROUTED_PARAMS * (1 - k / NE) / TOTAL_PARAMS, 3),
                            pack_mb_after=r((total_q4 - routed_q4 * (1 - k / NE)) / 1e6, 0)) for k in ks})

    # summary
    out["answer"] = summarize(out, ks)
    (ROOT / "results" / "keep.json").write_text(json.dumps(out, indent=1))
    table(out, ks)


def _n(a):
    return a / np.maximum(a.sum(-1, keepdims=True), 1e-12)


def usable(g, ref, tol=0.1):
    """A configuration looks usable when nearly all outputs stay well formed, the picture stays close to the unmasked one
    and repetition loops do not increase."""
    if g is None or ref is None or g["n"] == 0:
        return None
    return bool(g["well_formed_frac"] >= ref["well_formed_frac"] - tol and (g["ssim_vs_unmasked_mean"] or 0) >= 0.9
                and g["hit_token_cap"] <= ref["hit_token_cap"] + max(1, int(0.1 * g["n"])))


def summarize(o, ks):
    ref = o["generation"]["unmasked"]
    c = o["coverage"]["mean_over_layers"]
    cfg = o["config"]
    if ref is None:
        return "No masked-generation results are present yet."
    lines = [f"{cfg['n_completed']} of {cfg['n_images']} images completed ({cfg['n_train']} train, {cfg['n_test']} test)."]
    lines.append(f"Per layer, prefill touches {c['prefill_touched']} of 64 experts on average and decode needs {c['cover95_per_image']} per image "
                 f"({c['cover95_pooled']} pooled across images) for 95% of its routing mass and {c['cover99_per_image']} ({c['cover99_pooled']} pooled) for 99%.")
    for k in ks:
        rc = o["recall_of_decode_mass"]["by_k"][f"k{k}"]
        lines.append(f"At k={k} the share of decode routing mass kept is KEEP {rc['keep']['mean']}, prefill-frequency {rc['prefill']['mean']}, static {rc['static']['mean']} (oracle {rc['oracle']['mean']}).")
    verdict = {}
    for s in kj.SELECTORS:
        good = [k for k in ks if usable(o["generation"]["masked"][f"k{k}"][s], ref)]
        verdict[s] = good
    for s, good in verdict.items():
        lines.append(f"{s}: " + (f"usable at k={min(good)}" + (f" (and {', '.join(map(str, good[1:]))})" if len(good) > 1 else "") if good else f"not usable at k in {list(ks)}")
                     + " (usable = well-formed outputs within 0.1 of unmasked, SSIM to unmasked output at least 0.9, no extra repetition loops).")
    gm = o["generation"]["masked"]
    lines.append("Detail: " + "; ".join(f"k{k} {s}: prefix {gm[f'k{k}'][s]['identical_prefix_mean']} tokens, well-formed {gm[f'k{k}'][s]['well_formed_svg']}/{gm[f'k{k}'][s]['n']}, SSIM {gm[f'k{k}'][s]['ssim_vs_unmasked_mean']}, capped {gm[f'k{k}'][s]['hit_token_cap']}"
                                        for k in ks for s in kj.SELECTORS if gm[f"k{k}"][s]) + f". Unmasked: well-formed {ref['well_formed_svg']}/{ref['n']}, capped {ref['hit_token_cap']}.")
    sp = o["static_prune_bytes"]["by_k"]
    lines.append("A static prune would save " + ", ".join(f"{sp[f'k{k}']['saved_mb']:.0f} MB at k={k} ({sp[f'k{k}']['saved_frac_of_pack'] * 100:.0f}% of the q4 pack)" for k in ks) + ".")
    return " ".join(lines)


def table(o, ks):
    print("\n=== KEEP analysis ===")
    print(o["answer"])
    print("\nlayer  prefill-touched  cover95(pooled/img)  cover99(pooled/img)")
    for x in o["coverage"]["layers"]:
        print(f"{x['layer']:5d}  {x['prefill_touched']['mean']:15}  {x['cover95']['pooled']:>5}/{x['cover95']['per_image_mean']:<12}  {x['cover99']['pooled']:>5}/{x['cover99']['per_image_mean']}")
    print("\nk   selector  recall  prefix  wellformed  ssim_unm  ssim_in  capped")
    for k in ks:
        rc = o["recall_of_decode_mass"]["by_k"][f"k{k}"]
        for s in kj.SELECTORS:
            g = o["generation"]["masked"][f"k{k}"][s]
            if g:
                print(f"{k:<3} {s:9} {rc[s]['mean']:<7} {g['identical_prefix_mean']:<7} {g['well_formed_svg']}/{g['n']:<8} {g['ssim_vs_unmasked_mean']!s:9} {g['ssim_vs_input_mean']!s:8} {g['hit_token_cap']}")
    u = o["generation"]["unmasked"]
    if u:
        print(f"unmasked (test): well-formed {u['well_formed_svg']}/{u['n']}, ssim vs input {u['ssim_vs_input_mean']}, capped {u['hit_token_cap']}")


if __name__ == "__main__":
    main()
