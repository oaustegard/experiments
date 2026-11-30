"""Few-shot preamble search for Olmicro 275M Base short Q&A, scored on CPU with run/olmicro.py.

  python3 run/qa_eval.py gen LABEL [weights=shipped|bf16]   -> results/qa_gen_<weights>_<label>.json (answers)
  python3 run/qa_eval.py score                              -> results/qa_prompts_eval.json (+ web/qa_prompts.json via `write`)

Stops on <|endoftext|> (id 100257, as web/app.js does). Greedy, max 48 new tokens, stop on the candidate's stop strings. The preamble is prefilled once and its
state deep-copied per question (the cached prefix is the longest token prefix shared by every full prompt,
so tokenisation of text + q_prefix + question + a_prefix is exactly what the page would send).
"""
import copy, json, sys, time
from pathlib import Path
import torch
sys.path.insert(0, str(Path(__file__).resolve().parent))
from olmicro import DL, Olmicro, config, load_weights  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "results"
SHIPPED = ROOT / "out/olmicro-gq4-head_gq4-embed_int8-deq.safetensors"
MAXNEW = 48
QA = "Q: {}\nA: {}\n\n"

def qa(pairs, q="Q: ", a="\nA:"):
    return "".join(f"{q}{x}{a} {y}\n\n" for x, y in pairs)

F5 = [("What is the capital of Japan?", "Tokyo."), ("What gas do plants take in from the air?", "Carbon dioxide."),
      ("What is 8 plus 4?", "12."), ("Who wrote Moby-Dick?", "Herman Melville."),
      ("In what year did the Titanic sink?", "1912.")]
F8 = F5 + [("What is the largest mammal?", "The blue whale."), ("What is the opposite of 'big'?", "Small."),
           ("How many months are in a year?", "Twelve.")]
SENT = [("What is the capital of Japan?", "The capital of Japan is Tokyo."),
        ("Who wrote Moby-Dick?", "Moby-Dick was written by Herman Melville."),
        ("What is 8 plus 4?", "8 plus 4 equals 12.")]
WHY = [("What is the capital of Japan?", "Tokyo."), ("Why do ice cubes float on water?", "Ice is less dense than liquid water, so it floats."),
       ("What is 8 plus 4?", "12."), ("How do fish breathe underwater?", "They use gills to take oxygen out of the water."),
       ("Who wrote Moby-Dick?", "Herman Melville."), ("In what year did the Titanic sink?", "1912."),
       ("Why do we wear coats in winter?", "Coats trap body heat and keep us warm.")]

C = {}
def add(label, text, qp="Q: ", ap="\nA:", stop=("\nQ:", "\n\n")):
    C[label] = {"label": label, "text": text, "q_prefix": qp, "a_prefix": ap, "stop": list(stop)}
add("0shot", "")
add("3shot", qa(F5[:3]))
add("5shot", qa(F5))
add("8shot", qa(F8))
add("header+5shot", "Answer each question briefly and correctly.\n\n" + qa(F5))
add("sentence-3shot", qa(SENT))
add("assistant", "The following is a conversation between a user and a helpful, honest assistant that gives short, accurate answers.\n\n"
    + qa(F5[:4], "User: ", "\nAssistant:"), "User: ", "\nAssistant:", ("\nUser:", "\n\n"))
add("quiz", "Pub Quiz Answer Sheet\n\n" + qa(F5, "Question: ", "\nAnswer:"), "Question: ", "\nAnswer:", ("\nQuestion:", "\n\n"))
add("textbook", "General Knowledge Textbook, Chapter 1 Review. Questions and Answer Key\n\n" + qa(F5), )
add("mixed-why", qa(WHY))

def load_model(which):
    W = load_weights(SHIPPED if which == "shipped" else DL / "model.safetensors")
    return Olmicro(W, config())

def run(label, which, threads):
    from tokenizers import Tokenizer
    torch.set_num_threads(threads)
    tok = Tokenizer.from_file("/home/user/olmicro-dl/tokenizer.json")
    c = C[label]; S = json.load(open(RES / "qa_set.json"))
    items = S["factual"] + S["open"]
    m = load_model(which)
    full = {it["id"]: tok.encode(c["text"] + c["q_prefix"] + it["q"] + c["a_prefix"]).ids for it in items}
    pre = tok.encode(c["text"]).ids if c["text"] else []
    k = len(pre)
    for ids in full.values():
        j = 0
        while j < min(k, len(ids)) and ids[j] == pre[j]: j += 1
        k = j
    st0 = m.new_state(); t0 = time.time()
    with torch.no_grad():
        if k: m.forward(pre[:k], st0)
        out = []
        for it in items:
            ids = full[it["id"]]; st = copy.deepcopy(st0)
            lg = m.forward(ids[k:], st); gen = []; text = ""; hit = None
            for _ in range(MAXNEW):
                t = int(lg.argmax())
                if t == 100257: hit = True; break      # <|endoftext|>: the page stops on it too
                gen.append(t)
                text = tok.decode(gen)
                cut = [text.find(s) for s in c["stop"] if s in text]
                if cut: hit = True; text = text[:min(cut)]; break
                lg = m.forward([t], st)
            maxed = hit is None
            print(label, it["id"], len(gen), repr(text.strip()[:50]), flush=True)
            out.append({"id": it["id"], "q": it["q"], "answer": text.strip(), "ntok": len(gen), "maxed": maxed})
    r = {"label": label, "weights": which, "preamble_tokens": len(tok.encode(c["text"]).ids) if c["text"] else 0,
         "cached_prefix_tokens": k, "secs": time.time() - t0, "prompt": c, "answers": out}
    json.dump(r, open(RES / f"qa_gen_{which}_{label}.json", "w"), indent=1)
    print(label, which, f"{r['secs']:.0f}s", flush=True)

def norm(s): return s.lower()

def score_file(p):
    S = json.load(open(RES / "qa_set.json")); r = json.load(open(p))
    acc = {a["id"]: a for a in r["answers"]}
    fact = [(it, acc[it["id"]]) for it in S["factual"]]
    ok = [any(x in norm(a["answer"]) for x in it["accept"]) for it, a in fact]
    kinds = {}
    for (it, a), o in zip(fact, ok): kinds.setdefault(it["kind"], []).append(o)
    allans = r["answers"]
    return {"label": r["label"], "weights": r["weights"], "preamble_tokens": r["preamble_tokens"],
            "factual_acc": sum(ok) / len(ok), "factual_n": len(ok), "acc_by_kind": {k: sum(v) / len(v) for k, v in kinds.items()},
            "mean_answer_tokens": sum(a["ntok"] for a in allans) / len(allans),
            "max_token_rate": sum(a["maxed"] for a in allans) / len(allans),
            "secs": r["secs"], "prompt": r["prompt"],
            "answers": [{"id": a["id"], "q": a["q"], "answer": a["answer"], "ntok": a["ntok"], "maxed": a["maxed"],
                         **({"correct": o} if i < len(ok) else {}) } for i, (a, o) in enumerate(zip(allans, ok + [None] * 99))]}

# Open-question rubric, judged by hand from the answers in results/qa_gen_shipped_*.json (open ids 100..109).
# Pass = on topic, one or two sentences, no new question / rambling / cut-off mid-sentence, and not a
# non-answer (one-word label such as "Magnetism.", or an answer that only restates the question, e.g.
# "Because of the salt in the ocean."). Correctness of the explanation is NOT required (it is a 275M model).
# Value = open indices (0-9) that FAIL; everything else passes. 0shot: every answer runs to 48 tokens or loops.
RUBRIC_FAIL = {
    "0shot": set(range(10)), "3shot": {4, 7}, "5shot": {7}, "8shot": {7}, "header+5shot": {7},
    "sentence-3shot": {2, 4, 7}, "assistant": {5, 7}, "quiz": {7}, "textbook": {7}, "mixed-why": set(),
}

def full_score():
    out = {}
    for l in C:
        s = score_file(RES / f"qa_gen_shipped_{l}.json")
        s["rubric_pass"] = 10 - len(RUBRIC_FAIL[l]); s["rubric_n"] = 10
        s["rubric_failed_ids"] = sorted(100 + i for i in RUBRIC_FAIL[l])
        s["combined"] = round((s["factual_acc"] * s["factual_n"] + s["rubric_pass"]) / (s["factual_n"] + 10), 4)
        bf = RES / f"qa_gen_bf16_{l}.json"
        if bf.exists():
            b = score_file(bf)
            s["bf16"] = {k: b[k] for k in ("factual_acc", "acc_by_kind", "mean_answer_tokens", "max_token_rate")}
            s["bf16"]["answers"] = b["answers"]
            s["bf16"]["answers_identical_to_shipped"] = sum(x["answer"] == y["answer"] for x, y in zip(b["answers"], s["answers"]))
        out[l] = s
    return out

def write():
    sc = full_score()
    rank = sorted(sc.values(), key=lambda s: (-s["combined"], s["preamble_tokens"]))
    json.dump({"set": "results/qa_set.json", "maxnew": MAXNEW, "ranking": [s["label"] for s in rank], "candidates": sc},
              open(RES / "qa_prompts_eval.json", "w"), indent=1)
    top = rank[:4]
    P = {s["label"]: {k: s["prompt"][k] for k in ("label", "text", "q_prefix", "a_prefix", "stop")} for s in top}
    json.dump({"default": top[0]["label"], "prompts": P}, open(ROOT / "web/qa_prompts.json", "w"), indent=2)
    for s in rank:
        print(f"{s['label']:15s} tok {s['preamble_tokens']:4d} acc {s['factual_acc']:.3f} rubric {s['rubric_pass']}/10 "
              f"len {s['mean_answer_tokens']:.1f} max {s['max_token_rate']:.2f} comb {s['combined']:.3f}",
              f"bf16 acc {s['bf16']['factual_acc']:.3f} same {s['bf16']['answers_identical_to_shipped']}/63" if "bf16" in s else "")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "gen":
        run(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "shipped", int(sys.argv[4]) if len(sys.argv) > 4 else 1)
    elif cmd == "write":
        write()
    elif cmd == "list":
        print(" ".join(C))
