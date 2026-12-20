"""Sample HotpotQA distractor validation questions into data/items.jsonl.

    python3 run/prep.py [--n 500] [--seed 0] [--dataset hotpot|2wiki]

hotpot writes data/items.jsonl (HotpotQA distractor validation); 2wiki writes data/items_2wiki.jsonl
(2WikiMultihopQA validation, framolfese/2WikiMultihopQA, same layout: 10 paragraphs, supporting-fact sentences).

Each item: id, question, answer, type, level, paragraphs [{title, sents, gold}], where gold[i] marks a
supporting-fact sentence. The dataset (CC BY-SA 4.0) is downloaded from the Hugging Face hub, not committed.
"""
import argparse, json, random
from pathlib import Path
from huggingface_hub import hf_hub_download
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser()
ap.add_argument("--n", type=int, default=500)
ap.add_argument("--seed", type=int, default=0)
ap.add_argument("--dataset", default="hotpot", choices=["hotpot", "2wiki"])
a = ap.parse_args()
if a.dataset == "hotpot":
    p = hf_hub_download("hotpotqa/hotpot_qa", "distractor/validation-00000-of-00001.parquet", repo_type="dataset")
    dest = HERE / "data/items.jsonl"
else:
    p = hf_hub_download("framolfese/2WikiMultihopQA", "data/validation-00000-of-00001.parquet", repo_type="dataset")
    dest = HERE / "data/items_2wiki.jsonl"
rows = pq.read_table(p).to_pylist()
rng = random.Random(a.seed)
pick = sorted(rng.sample(range(len(rows)), a.n))
(HERE / "data").mkdir(exist_ok=True)
n_sf = n_miss = 0
with open(dest, "w") as f:
    for i in pick:
        r = rows[i]
        sf = set(zip(r["supporting_facts"]["title"], r["supporting_facts"]["sent_id"]))
        paras = []
        for t, ss in zip(r["context"]["title"], r["context"]["sentences"]):
            sents = [s.strip() for s in ss]
            gold = [(t, k) in sf for k in range(len(sents))]
            keep = [k for k, s in enumerate(sents) if s]          # drop empty sentences
            paras.append({"title": t, "sents": [sents[k] for k in keep], "gold": [gold[k] for k in keep]})
        found = sum(sum(p["gold"]) for p in paras)
        n_sf += len(sf); n_miss += len(sf) - found                 # a few gold ids point past the paragraph
        f.write(json.dumps({"id": r["id"], "question": r["question"], "answer": r["answer"], "type": r["type"],
                            "level": r.get("level"), "paragraphs": paras}) + "\n")
print(f"{a.n} questions, {n_sf} supporting facts, {n_miss} not locatable")
