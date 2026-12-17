"""Reworded plants: the planted sentence is restated by Haiku in other words, so it is no longer a near-copy of the
original. Compares the pipeline as it was (base) with base plus pairing by meaning (near_conflicts), on reworded
plants, on copied plants and on the unmodified documents. Writes out/reworded_<split>.json and
out/score_reworded_<split>.json.

    python3 reworded.py dev     # set k and tau here
    python3 reworded.py test    # run once, with dev's settings
"""
import json, re, sys, time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline as P
from extract import claude_call
from mutate import NUM, mutants, words
from schema import _norm

K, TAU = 3, 0.8                 # set on dev (every reworded plant caught by a near pair scored 0.80-0.85); frozen
split = sys.argv[1] if len(sys.argv) > 1 else "dev"
PARA_VERSION = "p1"
PARA_SYSTEM = "You rewrite contract sentences. Output only the rewritten sentence."
PARA_PROMPT = """Rewrite this contract sentence in different words. Keep its meaning exactly: the same parties, the same
numbers and time periods, the same conditions and exceptions, and the same obligation, permission or prohibition.
Change the wording and the word order as much as you can, and do not reuse its phrases. Write numbers as digits.
{retry}
Sentence: {sentence}"""
PERMIT = re.compile(r"\b(may|can|is permitted to|are permitted to|is allowed to|are allowed to|is free to|are free to|"
                    r"has the right to|have the right to|is entitled to|are entitled to|is authori[sz]ed to|"
                    r"are authori[sz]ed to)\b", re.I)
NEGATION = re.compile(r"\b(not|no|never|neither|nor|without)\b|n't\b", re.I)


def _words(t):
    return set(re.findall(r"[a-z]+", t.lower()))


def check(mu: dict, para: str) -> str | None:
    """Why a rewording is unusable, or None. It must not be a near-copy of the original sentence, must keep a drift's
    new number, and must keep a flip's permission without adding a negation."""
    orig, planted = mu["original"], mu["planted"]
    a, b = P.skeleton(para), P.skeleton(orig)
    if a in b or b in a:
        return "same skeleton as the original"
    wa, wb = _words(para), _words(orig)
    if len(wa & wb) / max(1, len(wa | wb)) > 0.6:
        return "word overlap with the original above 0.6"
    if mu["kind"] == "drift":
        v = int(NUM.search(planted).group(1))
        if not re.search(rf"\b{v}\b", para) and words(v) not in para.lower():
            return f"lost the planted number {v}"
    else:
        if not PERMIT.search(para):
            return "no permission word"
        if len(NEGATION.findall(para)) > len(NEGATION.findall(planted)):
            return "added a negation"
    return None


FROZEN = {(e["copied"], e["kind"]): e for split in json.loads((HERE / "plants_reworded.json").read_text()).values()
          for e in split} if (HERE / "plants_reworded.json").exists() else {}


def reword(mu: dict) -> dict:
    """The rewrite of one planted sentence. Rewrites used in Round 10 are frozen in plants_reworded.json, so a rerun
    with another extractor sees the same sentences; anything not frozen is rewritten by Haiku and checked."""
    e = FROZEN.get((mu["planted"], mu["kind"]))
    if e:
        return {"text": e["reworded"], "attempts": e["attempts"], "meta": {"frozen": True}, "why_rejected": None}
    why = None
    for attempt in range(3):
        retry = "" if attempt == 0 else f"An earlier rewrite was rejected ({why}); this is attempt {attempt + 1}.\n"
        prompt = PARA_PROMPT.format(retry=retry, sentence=mu["planted"])

        def call():
            out, meta = claude_call(prompt, P.MODEL, PARA_SYSTEM)
            return {"text": " ".join(out.strip().strip('"').split()), "meta": meta}
        r = P._cached("para" + PARA_VERSION + prompt, call)
        why = check(mu, r["text"])
        if why is None:
            return {"text": r["text"], "attempts": attempt + 1, "meta": r["meta"], "why_rejected": None}
    return {"text": None, "attempts": 3, "meta": r["meta"], "why_rejected": why}


man = json.loads((HERE / "manifest.json").read_text())
jobs = []
for slug, m in man.items():
    if m["split"] != split:
        continue
    t = (HERE / "docs" / f"{slug}.txt").read_text()
    jobs.append({"doc": slug, "variant": "original", "text": t})
    for mu in mutants(t, seed=1 if split == "test" else 0):
        if "--no-copy" not in sys.argv:       # test: copied plants were scored in run_dev.py, and near pairs only add
            jobs.append({"doc": slug, "variant": "copy_" + mu["kind"], "kind": mu["kind"], "text": mu["text"],
                         "planted": mu["planted"], "original": mu["original"]})
        jobs.append({"doc": slug, "variant": "reworded_" + mu["kind"], "kind": mu["kind"], "mu": mu})

t0 = time.time()
rw = [j for j in jobs if "mu" in j]
with ThreadPoolExecutor(8) as ex:
    paras = list(ex.map(lambda j: reword(j["mu"]), rw))
for j, p in zip(rw, paras):
    mu = j.pop("mu")
    j.update({"original": mu["original"], "copied": mu["planted"], "reword": p})
    if p["text"]:
        assert mu["text"].count(mu["planted"]) == 1
        j["text"] = mu["text"].replace(mu["planted"], p["text"], 1)
        j["planted"] = p["text"]
jobs = [j for j in jobs if j.get("text")]

with ThreadPoolExecutor(8) as ex:              # model calls in threads; Z3 on the main thread
    docs = list(ex.map(lambda j: P.document(j["text"]), jobs))


def hits(j, st, ids):
    return bool(j.get("planted")) and any(_norm(j["planted"])[:80] in _norm(st[i].get("sentence") or st[i]["quote"])
                                          for i in ids)


results = []
for j, d in zip(jobs, docs):
    st = {s["id"]: s for s in d["statements"]}
    base = P.conflicts(d["statements"])
    seen = {frozenset(c["ids"]) for c in base}
    near = [c for c in P.near_conflicts(d["statements"], K, TAU) if frozenset(c["ids"]) not in seen]
    cs = base + near
    with ThreadPoolExecutor(8) as ex:
        vs = list(ex.map(lambda c: P.judge(c, st, j["text"], j["doc"]), cs))
    for c, v in zip(cs, vs):
        c["verdict"] = v
        c["hits_planted"] = hits(j, st, c["ids"])
        c["statements"] = [{k: st[i].get(k) for k in ("var", "kind", "party", "op", "value", "unit", "modality",
                            "condition", "exception", "quote")} for i in c["ids"]]
    metas = [m or {} for m in d["metas"]] + [v.get("meta") or {} for v in vs] + \
        ([j["reword"]["meta"]] if j.get("reword") else [])
    results.append({k: j.get(k) for k in ("doc", "variant", "kind", "planted", "original", "copied", "reword")} |
                   {"conflicts": cs, "planted_extracted": bool(j.get("planted")) and any(
                       _norm(j["planted"])[:80] in _norm(s.get("sentence") or "") for s in d["statements"]),
                    "cost": sum(m.get("cost_usd") or 0 for m in metas),
                    "efforts_ran": dict(Counter(str(m.get("effort_ran")) for m in metas))})
    print(j["doc"], j["variant"], len(base), "base", len(near), "near",
          sum(c["verdict"].get("verdict") == "conflict" for c in cs), "kept", flush=True)

failed = [{"doc": j["doc"], "variant": j["variant"], "why": j["reword"]["why_rejected"]}
          for j, p in zip(rw, paras) if not p["text"]]
(HERE / "out").mkdir(exist_ok=True)
(HERE / "out" / f"reworded_{split}.json").write_text(json.dumps(
    {"k": K, "tau": TAU, "elapsed": time.time() - t0, "reword_failed": failed, "results": results}, indent=1))


def kept(c):
    return (c.get("verdict") or {}).get("verdict") == "conflict"


score = {"split": split, "k": K, "tau": TAU, "embed_model": P.EMBED_MODEL,
         "cost_usd": round(sum(r["cost"] for r in results), 3),
         "model_calls_by_effort_ran": dict(sum((Counter(r["efforts_ran"]) for r in results), Counter())),
         "reword_failed": len(failed)}
for v in ("copy_drift", "copy_flip", "reworded_drift", "reworded_flip"):
    rs = [r for r in results if r["variant"] == v]
    score[v] = {"planted": len(rs), "extracted": sum(r["planted_extracted"] for r in rs),
                "caught_base": sum(any(c["hits_planted"] and kept(c) and c["kind"] != "near" for c in r["conflicts"])
                                   for r in rs),
                "caught_with_near": sum(any(c["hits_planted"] and kept(c) for c in r["conflicts"]) for r in rs)}
orig = [r for r in results if r["variant"] == "original"]
for arm, use in (("base", lambda c: c["kind"] != "near"), ("with_near", lambda c: True)):
    score["originals_" + arm] = {
        "documents": len(orig),
        "z3_conflicts": sum(use(c) for r in orig for c in r["conflicts"]),
        "kept_flags": sum(use(c) and kept(c) for r in orig for c in r["conflicts"]),
        "documents_cleared": sum(not any(use(c) and kept(c) for c in r["conflicts"]) for r in orig)}
    score["unplanted_flags_on_mutants_" + arm] = sum(use(c) and kept(c) and not c["hits_planted"] for r in results
                                                     if r["variant"] != "original" for c in r["conflicts"])
score["reworded_total"] = {k: score["reworded_drift"][k] + score["reworded_flip"][k]
                           for k in ("planted", "caught_base", "caught_with_near")}
print(json.dumps(score, indent=1))
(HERE / "out" / f"score_reworded_{split}.json").write_text(json.dumps(score, indent=1))
