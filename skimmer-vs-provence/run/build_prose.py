"""Prose training data for the mixed-domain skimmer, in tool-output-skimmer's sample/label format.

    python3 run/build_prose.py [--squad 1500] [--hotpot 750] [--seed 0]

Each sample is one paragraph: query = the question, lines = [title] + sentences, label 1 on the sentences needed to
answer (the title line is always 0, and it is not scored at test time).
  SQuAD v1.1 train: the question's own paragraph (label: the sentence holding the answer start) and, as a negative,
    another paragraph of the same article (all 0). Val: the same from SQuAD validation.
  HotpotQA distractor train: per question its two gold paragraphs (supporting-fact sentences) and two of its
    distractor paragraphs (all 0). Val: further train questions. HotpotQA validation, the test set, is never read.
Writes out/prose.jsonl.gz (samples with id, repo, query, lines) and out/labels_{squad,hotpot}_{train,val}.jsonl.
"repo" is a per-source group key (article or question) so tool-output-skimmer/run/train.py's repo checks hold.
"""
import argparse, gzip, json, random, re
from pathlib import Path
from huggingface_hub import hf_hub_download
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parents[1]
SPLIT = re.compile(r"(?<=[.!?])\s+(?=[\"'(\[]?[A-Z0-9])")


def sentences_with_spans(text):
    out, start = [], 0
    for m in SPLIT.finditer(text):
        out.append((start, m.start())); start = m.end()
    out.append((start, len(text)))
    return [(text[a:b].strip(), a, b) for a, b in out if text[a:b].strip()]


def squad(n, split, rng, samples, labels):
    p = hf_hub_download("rajpurkar/squad", f"plain_text/{split}-00000-of-00001.parquet", repo_type="dataset")
    rows = pq.read_table(p).to_pylist()
    by_title = {}
    for r in rows:
        by_title.setdefault(r["title"], set()).add(r["context"])
    picked = rng.sample(rows, n)
    for r in picked:
        ss = sentences_with_spans(r["context"]); a0 = r["answers"]["answer_start"][0]
        y = [int(a <= a0 < b + 1) for _, a, b in ss]
        if sum(y) != 1:
            continue
        title = r["title"].replace("_", " ")
        sid = f"squad:{r['id']}"
        samples.append({"id": sid, "repo": f"squad:{r['title']}", "query": r["question"], "lines": [title] + [s for s, _, _ in ss]})
        labels.append({"id": sid, "needed": [0] + y})
        others = sorted(by_title[r["title"]] - {r["context"]})
        if others:
            ctx = rng.choice(others); ns = [s for s, _, _ in sentences_with_spans(ctx)]
            samples.append({"id": sid + ":neg", "repo": f"squad:{r['title']}", "query": r["question"], "lines": [title] + ns})
            labels.append({"id": sid + ":neg", "needed": [0] * (1 + len(ns))})


def hotpot(n_train, n_val, rng):
    p = hf_hub_download("hotpotqa/hotpot_qa", "distractor/train-00000-of-00002.parquet", repo_type="dataset")
    rows = pq.read_table(p).to_pylist()
    picked = rng.sample(rows, n_train + n_val)
    out = {"train": ([], []), "val": ([], [])}
    for k, r in enumerate(picked):
        part = "train" if k < n_train else "val"
        sf = set(zip(r["supporting_facts"]["title"], r["supporting_facts"]["sent_id"]))
        gold_t = {t for t, _ in sf}
        paras = list(zip(r["context"]["title"], r["context"]["sentences"]))
        gold = [x for x in paras if x[0] in gold_t]
        dis = [x for x in paras if x[0] not in gold_t]
        for j, (t, ss) in enumerate(gold + rng.sample(dis, min(2, len(dis)))):
            ss = [s.strip() for s in ss]
            keep = [i for i, s in enumerate(ss) if s]
            sid = f"hotpot:{r['id']}:{j}"
            out[part][0].append({"id": sid, "repo": f"hotpot:{r['id']}", "query": r["question"], "lines": [t] + [ss[i] for i in keep]})
            out[part][1].append({"id": sid, "needed": [0] + [int((t, i) in sf) for i in keep]})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--squad", type=int, default=1500); ap.add_argument("--squad-val", type=int, default=150)
    ap.add_argument("--hotpot", type=int, default=750); ap.add_argument("--hotpot-val", type=int, default=50)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    rng = random.Random(a.seed)
    samples, L = [], {}
    for name, split, n in (("squad_train", "train", a.squad), ("squad_val", "validation", a.squad_val)):
        labels = []; squad(n, split, rng, samples, labels); L[name] = labels
    h = hotpot(a.hotpot, a.hotpot_val, rng)
    for part in ("train", "val"):
        samples += h[part][0]; L[f"hotpot_{part}"] = h[part][1]
    out = HERE / "out"; out.mkdir(exist_ok=True)
    with gzip.open(out / "prose.jsonl.gz", "wt") as f:
        for s in samples:
            f.write(json.dumps(s) + "\n")
    for name, labels in L.items():
        with open(out / f"labels_{name}.jsonl", "w") as f:
            for l in labels:
                f.write(json.dumps(l) + "\n")
        pos = sum(sum(l["needed"]) for l in labels); tot = sum(len(l["needed"]) for l in labels)
        print(f"{name}: {len(labels)} samples, positive rate {pos / tot:.3f}")


if __name__ == "__main__":
    main()
