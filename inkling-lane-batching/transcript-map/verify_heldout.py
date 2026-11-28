"""Held-out test of the frozen relevance verifier. The verifier's system prompt and prompt() are read from
verify_items.py and hashed, so they are the ones used on the development set. Labels come from heldout_labels.json
(written by a grader that saw no verdicts and none of the development labels). Writes heldout_verify.json."""
import hashlib, importlib.util, json, random, subprocess, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("srv", HERE.parent.parent / "inkling-fact-forwarding" / "tooling" / "inkling_batch_mcp.py")
srv = importlib.util.module_from_spec(spec); spec.loader.exec_module(srv)

src = (HERE / "verify_items.py").read_text()
seg = src[src.index('system = "'):src.index("def gpu")]            # the frozen system prompt and prompt() function
frozen_hash = hashlib.sha256(seg.encode()).hexdigest()[:12]
items, labels = [], json.load(open(HERE / "heldout_labels.json"))
for arm in ("off", "low"):
    its = json.load(open(HERE / f"heldout_{arm}_items.json"))
    assert len(its) == len(labels[arm]), (arm, len(its), len(labels[arm]))
    for it, lab in zip(its, labels[arm]):
        items.append({**it, "label": 1 if lab["label"] == "CORRECT" else 0})
ns = {"qs": {i["q"]: {"question": i["question"]} for i in items}}
exec(seg, ns); system, prompt = ns["system"], ns["prompt"]

def gpu():
    out = subprocess.run("ioreg -r -d 1 -w0 -c IOAccelerator | grep -o '\"Device Utilization %\"=[0-9]*'", shell=True, capture_output=True, text=True).stdout
    return int(out.split("=")[1]) if "=" in out else -1

def stats(s):
    kept = [i for i in s if i["verdict"] == "YES"]; cor = [i for i in s if i["label"]]; wr = [i for i in s if not i["label"]]
    kc = sum(i["label"] for i in kept)
    qs_cor = {i["q"] for i in cor}; qk = {}
    for i in kept: qk.setdefault(i["q"], []).append(i["label"])
    return {"items": len(s), "correct": len(cor), "wrong": len(wr), "kept": len(kept), "kept_correct": kc, "kept_wrong": len(kept) - kc,
            "precision_before_pct": round(100 * len(cor) / len(s), 1),
            "precision_after_pct": round(100 * kc / len(kept), 1) if kept else None,
            "correct_items_kept_pct": round(100 * kc / len(cor), 1) if cor else None,
            "wrong_items_rejected_pct": round(100 * sum(1 for i in wr if i["verdict"] != "YES") / len(wr), 1) if wr else None,
            "questions_with_a_correct_item_before": len(qs_cor),
            "questions_with_a_correct_kept_item": sum(1 for l in qk.values() if any(l)),
            "questions_with_a_wrong_item_before": len({i["q"] for i in wr}),
            "questions_where_kept_items_include_a_wrong_one": sum(1 for l in qk.values() if not all(l))}

def boot(s, n=2000, seed=1):
    rng = random.Random(seed); out = {"wrong_rejected": [], "correct_kept": [], "gain": []}
    for _ in range(n):
        b = [rng.choice(s) for _ in s]; st = stats(b)
        if st["wrong_items_rejected_pct"] is None or st["correct_items_kept_pct"] is None or st["precision_after_pct"] is None: continue
        out["wrong_rejected"].append(st["wrong_items_rejected_pct"]); out["correct_kept"].append(st["correct_items_kept_pct"])
        out["gain"].append(st["precision_after_pct"] - st["precision_before_pct"])
    q = lambda xs: [round(sorted(xs)[int(.025 * len(xs))], 1), round(sorted(xs)[int(.975 * len(xs)) - 1], 1)]
    return {k: q(v) for k, v in out.items()}

res = {"frozen_prompt_sha256_12": frozen_hash, "n_items": len(items)}
for mode in ("off", "low"):
    g = gpu()
    if g > 11: sys.exit(f"GPU busy ({g}%), not running {mode}")
    sp = srv._sampling({"thinking": mode, "max_tokens": 16 if mode == "off" else 4000, "deadline_s": 900, "temperature": 0.7})
    t0 = time.time()
    rows, summary, meta = srv.run_engine([prompt(i) for i in items], sp, system=system, lanes=64)
    wall = round(time.time() - t0, 1)
    for r in rows:
        txt = (r.get("content") or "").strip().upper()
        items[r["i"]]["verdict"] = "YES" if txt.startswith("YES") else "NO" if txt.startswith("NO") else "NONE"
    res[mode] = {"gpu_before": g, "wall_s": wall, "gen_tokens": meta.get("gen_tokens"), "warnings": meta.get("warnings"),
                 "unparsed": sum(1 for i in items if i["verdict"] == "NONE"),
                 "off_arm_items": stats([i for i in items if i["arm"] == "off"]), "low_arm_items": stats([i for i in items if i["arm"] == "low"]),
                 "both": stats(items), "bootstrap95_both": boot(items)}
p = res["low"]["both"]; o = res["off"]["both"]; b = res["low"]["bootstrap95_both"]
res["predictions"] = {
  "low_wrong_rejected_at_least_35": p["wrong_items_rejected_pct"] is not None and p["wrong_items_rejected_pct"] >= 35,
  "low_correct_kept_at_least_80": p["correct_items_kept_pct"] >= 80,
  "low_precision_gain_at_least_3": p["precision_after_pct"] - p["precision_before_pct"] >= 3,
  "low_more_than_15_of_17_questions_still_answered": p["questions_with_a_correct_kept_item"] > 15,
  "off_wrong_rejected_at_most_15": o["wrong_items_rejected_pct"] is not None and o["wrong_items_rejected_pct"] <= 15}
print(json.dumps(res, indent=1)); json.dump(res, open(HERE / "heldout_verify.json", "w"), indent=1)
