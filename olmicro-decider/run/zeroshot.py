"""Olmicro zero-shot as a decision model: options scored by log-probability, no training.

    python3 -I run/zeroshot.py run MODEL EVAL [--threads 2] [--subset N]   # resumable -> results/MODEL_EVAL.jsonl
    python3 -I run/zeroshot.py summary                                      # -> results/summary.json

MODEL: base | sft.   EVAL: dev | ood | td.
  dev  200 decisions (10 cases per workflow, fixed seed) from the TD *train* parquet: used only to pick the formulation.
  ood  the hub decider_eval.jsonl (104 items), converted by browser-decider/run/eval_ood.convert.
  td   TD test split, 4 workflows x 100 cases x 5 questions = 2000 decisions (or --subset N decisions, fixed seed).
Items, options, gold and the scorer are browser-decider/run/common.py (the dataset's own scorer logic).

Two prompt formulations per item, both scored from a copy of the state after the shared prefix:
  letter  options lettered A.. with description; cue "Answer:"; probability over the letter tokens.
  text    options as "- value: description"; cue "Answer:"; each option's value tokens scored, summed
          ("text_sum") and divided by token count ("text_mean").
The case state (shared by the five questions of a case) is prefilled once per case.
"""
import argparse, copy, json, math, random, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
EXP = HERE.parent
sys.path.insert(0, str(EXP / "browser-decider" / "run"))
sys.path.insert(0, str(EXP / "olmicro-wgsl" / "run"))
import common  # noqa: E402
RES = HERE / "results"
LETTERS = "ABCDEFGH"
IM_S, IM_E = 100264, 100265
WEIGHTS = {"base": "/home/user/olmicro-dl/model.safetensors", "sft": "/home/user/olmicro-sft-out/final/model.safetensors"}
VARIANTS = ["letter", "text_sum", "text_mean"]


def load_items(name, subset=None):
    if name == "ood":
        import eval_ood
        rows = [json.loads(l) for l in open(eval_ood.HUB_EVAL)]
        ex = [eval_ood.convert(r) for r in rows]
        for e in ex:
            e["instructions"] = e["question"].split(": ", 1)[1]
    else:
        ex = []
        if name == "dev":
            rng = random.Random(0)
            for w in common.WORKFLOWS:
                cs = common.load_cases(w, "train")
                ex += common.examples(rng.sample(cs, 10))
        else:
            for w in common.WORKFLOWS:
                ex += common.examples(common.load_cases(w, "test"))
            if subset and subset < len(ex):
                ex = random.Random(0).sample(ex, subset)
                ex.sort(key=lambda e: (e["workflow"], e["case"]))
    for e in ex:
        e["id"] = f"{e['case']}|{e['qname']}"
    return ex


def question_block(e):
    t, ins = e["type"], e["instructions"]
    if t == "noul":
        return f"Statement: {ins}\nIs the statement true or false for this case?"
    if t == "score":
        return f"Rate the case: {ins}\nChoose the level."
    return f"Question: {ins}"


def parts(e, variant):
    """(shared prefix text, question text, cue-after text list). The question text ends right before the answer."""
    head = f"Case:\n{e['state']}\n\n"
    q = question_block(e) + "\nOptions:\n"
    if variant == "letter":
        q += "".join(f"{LETTERS[i]}. {o}: {d}\n" for i, (o, d) in enumerate(e["options"]))
        q += "Reply with the letter of the best option."
    else:
        q += "".join(f"- {o}: {d}\n" for o, d in e["options"])
        q += "Reply with the name of the best option."
    return head, q


class Scorer:
    def __init__(self, model_name, threads):
        import torch, olmicro
        from tokenizers import Tokenizer
        torch.set_num_threads(threads)
        self.torch = torch
        self.m = olmicro.Olmicro(olmicro.load_weights(WEIGHTS[model_name]))
        self.tk = Tokenizer.from_file("/home/user/olmicro-dl/tokenizer.json")
        self.chat = model_name == "sft"

    def enc(self, s):
        return self.tk.encode(s, add_special_tokens=False).ids

    def wrap(self, head, q):
        """-> (prefix ids, rest ids, answer-start ids) for base (plain text) or sft (ChatML)."""
        if self.chat:
            return ([IM_S] + self.enc("user\n") + self.enc(head),
                    self.enc(q) + [IM_E] + self.enc("\n") + [IM_S] + self.enc("assistant\n"))
        return self.enc(head), self.enc(q + "\nAnswer:")

    def logp(self, lg):
        return self.torch.log_softmax(lg.float(), -1)

    def score_case_items(self, items, prefix_cache):
        """items share a case state. Returns {id: {variant: [per-option score], ...}}."""
        out = {}
        for e in items:
            r = {}
            for variant in ("letter", "text"):
                head, q = parts(e, variant)
                pre, rest = self.wrap(head, q)
                key = tuple(pre)
                if key not in prefix_cache:
                    st = self.m.new_state()
                    self.m.forward(pre, st)
                    prefix_cache.clear()
                    prefix_cache[key] = st
                st = copy.deepcopy(prefix_cache[key])
                lg = self.m.forward(rest, st)
                lp = self.logp(lg)
                if variant == "letter":
                    # one-token answer: the bare letter in chat, " A" after the base cue; the other form is also kept
                    sp = [self.enc(" " + LETTERS[i])[0] for i in range(len(e["options"]))]
                    nsp = [self.enc(LETTERS[i])[0] for i in range(len(e["options"]))]
                    r["letter"] = [float(lp[(nsp if self.chat else sp)[i]]) for i in range(len(e["options"]))]
                    r["letter_alt"] = [float(lp[(sp if self.chat else nsp)[i]]) for i in range(len(e["options"]))]
                else:
                    sums, ns = [], []
                    for o, _ in e["options"]:
                        ids = self.enc(o if self.chat else " " + o)
                        s2, l2, tot = copy.deepcopy(st), lp, 0.0
                        for j, t in enumerate(ids):
                            tot += float(l2[t])
                            if j + 1 < len(ids):
                                l2 = self.logp(self.m.forward([t], s2))
                        sums.append(tot)
                        ns.append(len(ids))
                    r["text_sum"] = sums
                    r["text_mean"] = [s / n for s, n in zip(sums, ns)]
                    r["ntok"] = ns
            out[e["id"]] = r
        return out


def run(a):
    ex = load_items(a.eval, a.subset)
    path = RES / f"{a.model}_{a.eval}.jsonl"
    done = {json.loads(l)["id"] for l in path.read_text().splitlines()} if path.exists() else set()
    sc = Scorer(a.model, a.threads)
    by_case = {}
    for e in ex:
        by_case.setdefault(e["case"], []).append(e)
    t0, n = time.time(), 0
    cache = {}
    for case, items in by_case.items():
        items = [e for e in items if e["id"] not in done]
        if not items:
            continue
        t1 = time.time()
        res = sc.score_case_items(items, cache)
        dt = (time.time() - t1) / len(items) * 1000
        with path.open("a") as f:
            for e in items:
                f.write(json.dumps({"id": e["id"], "workflow": e["workflow"], "type": e["type"], "ms": dt,
                                    "gold": e["gold"], "options": [o for o, _ in e["options"]], **res[e["id"]]}) + "\n")
        n += len(items)
        if n % 25 < len(items):
            print(f"{n} items new, {len(done) + n}/{len(ex)}, {(time.time() - t0) / n:.2f}s/item", flush=True)
    print("done", path, flush=True)


def softmax(v):
    m = max(v)
    z = [math.exp(x - m) for x in v]
    s = sum(z)
    return [x / s for x in z]


def metrics(rows, variant):
    """rows: jsonl records. Dataset scorer logic on softmax over the option scores."""
    sc = []
    for r in rows:
        p = softmax(r[variant])
        g = r["gold"]
        am = p.index(max(p)) == g.index(max(g))
        kl = sum(gi * math.log(gi / max(pi, 1e-9)) for gi, pi in zip(g, p) if gi > 0)
        sc.append((am, kl, sum((pi - gi) ** 2 for pi, gi in zip(p, g)), max(p)))
    return common.summarize(sc)


def load(model, ev):
    p = RES / f"{model}_{ev}.jsonl"
    return [json.loads(l) for l in p.read_text().splitlines()] if p.exists() else []


def summary(a):
    out = {"variants": VARIANTS, "dev": {}, "chosen": {}, "ood": {}, "td": {}, "lowo": {}}
    for model in ("base", "sft"):
        dev = load(model, "dev")
        if not dev:
            continue
        out["dev"][model] = {v: metrics(dev, v) for v in VARIANTS + ["letter_alt"]}
        best = max(VARIANTS, key=lambda v: out["dev"][model][v]["accuracy"] - 1e-3 * out["dev"][model][v]["ece"])
        out["chosen"][model] = best
        for ev in ("ood", "td"):
            rows = load(model, ev)
            if not rows:
                continue
            o = {"n": len(rows), "chosen": {**metrics(rows, best), "ms_per_item": sum(r["ms"] for r in rows) / len(rows)},
                 "all_variants": {v: metrics(rows, v) for v in VARIANTS}, "by_type" if ev == "ood" else "by_workflow": {}}
            key = "by_type" if ev == "ood" else "by_workflow"
            grp = "type" if ev == "ood" else "workflow"
            for g in sorted({r[grp] for r in rows}):
                o[key][g] = {"n": sum(1 for r in rows if r[grp] == g), "accuracy": metrics([r for r in rows if r[grp] == g], best)["accuracy"]}
            out[ev][model] = o
            if ev == "td":
                wf = [o["by_workflow"][w]["accuracy"] for w in o["by_workflow"]]
                out["lowo"][model] = {"accuracy_mean_of_workflows": sum(wf) / len(wf), "accuracy_pooled": o["chosen"]["accuracy"],
                                      "per_workflow": {w: o["by_workflow"][w]["accuracy"] for w in o["by_workflow"]}}
    out["lowo_note"] = ("Zero-shot has no training, so each held-out workflow is scored on its own TD test split, exactly the items "
                        "the LOWO runs tested on; the mean over the four workflows matches how the 0.413/0.353 are averaged. "
                        "LOWO and TD-test items are therefore identical for these models.")
    out["baselines"] = {"td_test": {"ettin17": 0.736, "ettin32": 0.751, "ettin68": 0.770, "jev": 0.727, "haiku_decider": [0.741, 0.747]},
                        "lowo": {"ettin68": 0.413, "ettin17": 0.353, "prior": 0.470},
                        "decider_eval": {"ettin68": 0.298, "ettin17": 0.279, "haiku_decider": 0.846, "jev": 0.894}}
    (RES / "summary.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["run", "summary"])
    ap.add_argument("model", nargs="?")
    ap.add_argument("eval", nargs="?")
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--subset", type=int)
    a = ap.parse_args()
    run(a) if a.cmd == "run" else summary(a)
