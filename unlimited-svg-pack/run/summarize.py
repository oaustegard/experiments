"""Collect the numbers RESULTS.md cites into results/summary.json.

    python3 run/summarize.py

Reads results/quality.json and results/sizes.json (run/score_svg.py), results/parity/*.json (test/check_*.mjs),
results/keep.json (run/keep_analyze.py) and the two pack manifests in out/packs/ (run/pack.py, run/shard.py).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
R = ROOT / "results"


def load(p):
    return json.loads(Path(p).read_text())


def main():
    s = {}
    # packs: download (gzip shards) and raw bytes, per part
    s["packs"] = {}
    for name in ("q4", "int8"):
        m = load(ROOT / "out" / "packs" / name / "manifest.json")
        s["packs"][name] = dict(scheme=m["scheme"], shards=len(m["shards"]),
                                gzip_mb=round(sum(x["gzip"] for x in m["shards"]) / 1e6, 1),
                                raw_mb=round(m["bytes"] / 1e6, 1),
                                parts_mb={k: round(v["bytes"] / 1e6, 1) for k, v in m["parts"].items()})
    q4, i8 = s["packs"]["q4"]["parts_mb"], s["packs"]["int8"]["parts_mb"]
    s["packs"]["mix_raw_mb_estimate"] = round(sum(i8.values()) - i8["exp"] + q4["exp"], 1)
    s["packs"]["q4"]["exp_share"] = round(q4["exp"] / sum(q4.values()), 3)

    # quality: one row per case; the blank-white rows are each image's floor
    s["quality"] = {}
    for f in ("quality.json", "sizes.json"):
        for r in load(R / f):
            s["quality"][r["case"].replace(":", "_")] = {k: r.get(k) for k in ("image", "scheme", "S", "tokens", "stopped",
                                                                              "svg_complete", "ssim", "mae", "ms_per_token")}
    # per scheme, the mean SSIM and MAE over the images every scheme in the comparison has
    imgs = ("fix", "pin", "chart", "diagram", "drawing")
    s["ladder"] = {}
    for k in ("bf16", "int8", "mix", "q4", "e3"):
        rows = [s["quality"].get(f"{i}2048-{k}") for i in imgs]
        rows = [r for r in rows if r and r.get("ssim") is not None]
        if rows:
            s["ladder"][k] = dict(n=len(rows), ssim=round(sum(r["ssim"] for r in rows) / len(rows), 4),
                                  mae=round(sum(r["mae"] for r in rows) / len(rows), 2))

    # parity
    P = R / "parity"
    v = load(P / "vision-512.json")
    s["vision_512"] = {k: float(f"{x['rel']:.3g}") for k, x in v["rows"].items()}
    s["vision_512"]["worst"] = max(x["rel"] for x in v["rows"].values())
    for name in ("decoder-fp16kv", "decoder-f32kv"):
        d = load(P / f"{name}.json")
        s[name.replace("-", "_")] = dict(
            **{k: float(f"{d[k]['rel']:.3g}") for k in ("prompt_embeds", "dec_h0", "dec_h1", "dec_h11", "router1", "logits_last")},
            argmax_equal=d["argmax"]["gpu"] == d["argmax"]["ref"],
            greedy={k: d["greedy"][k] for k in ("n", "same", "stopped")},
            dispatches_per_step=d["dispatchesPerStep"], weight_mb=d["weightMB"])
    e = load(P / "end-to-end.json")
    s["end_to_end"] = dict(tokens=e["out"]["tokens"], stopped=e["out"]["stopped"], same=e["same"],
                           dispatches_per_step=e["dispatchesPerStep"])

    k = load(R / "keep.json")
    L = k["coverage"]["layers"]
    mean = lambda xs: round(sum(xs) / len(xs), 2)  # noqa: E731
    s["keep"] = dict(n_images=k["config"]["n_images"], max_new=k["config"]["max_new"],
                     prefill_touched=mean([x["prefill_touched"]["mean"] for x in L]),
                     cover95_per_image=mean([x["cover95"]["per_image_mean"] for x in L]),
                     cover99_per_image=mean([x["cover99"]["per_image_mean"] for x in L]),
                     recall_k16=k["recall_of_decode_mass"]["by_k"]["k16"]["keep"]["mean"],
                     recall_k32=k["recall_of_decode_mass"]["by_k"]["k32"]["keep"]["mean"],
                     unmasked_wellformed=f'{k["generation"]["unmasked"]["well_formed_svg"]}/{k["generation"]["unmasked"]["n"]}',
                     masked_wellformed_k32_keep=f'{k["generation"]["masked"]["k32"]["keep"]["well_formed_svg"]}/'
                                                f'{k["generation"]["masked"]["k32"]["keep"]["n"]}',
                     static_prune_k32_mb=k["static_prune_bytes"]["by_k"]["k32"]["saved_mb"])
    (R / "summary.json").write_text(json.dumps(s, indent=1))
    print(json.dumps(s["ladder"]), json.dumps(s["packs"]["mix_raw_mb_estimate"]))


if __name__ == "__main__":
    main()
