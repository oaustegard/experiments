"""Score runs.jsonl. Prints and writes summary.json. WANDS CSVs are expected in $WANDS."""
import json
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).parent
HC = HERE.parent / "hypothetical-classification"
sys.path.insert(0, str(HC))
sys.path.insert(0, "/home/user/claude-skills/hallucinating-labels/scripts")
from bench import load
from snap import Index

from screens import screens

LINT = "/home/user/claude-skills/declauding/scripts/declaude_lint.py"


def labels_of(reply: str) -> list:
    got = {int(m[1]): m[2].strip().strip('"') for m in re.finditer(r"^\s*(\d+)[.)]\s*(.+)$", reply, re.MULTILINE)}
    return [got.get(i + 1, "") for i in range(40)]


def score_labels(rows: list) -> dict:
    vocab, _ = load()
    h40 = json.loads((HC / "h40.json").read_text())
    out = {}
    for backend in ("minilm", "tfidf"):
        idx = Index(vocab, backend=backend)

        def acc(texts, idx=idx):
            hits = [[x[0] if isinstance(x, (tuple, list)) else x["label"] for x in r] for r in idx.rank(texts, k=3)]
            return [sum(g in h[:k] for h, g in zip(hits, h40["g"])) / 40 for k in (1, 3)]
        out[f"{backend} query"] = acc(h40["q"])
        for arm in ("novelty", "register"):
            per = [acc(labels_of(r["reply"])) for r in rows if r["arm"] == arm]
            out[f"{backend} {arm}"] = {"mean": [round(sum(c) / len(per), 3) for c in zip(*per)], "runs": per}
    out["missing"] = sum(not x for r in rows for x in labels_of(r["reply"]))
    return out


def tokens(text: str) -> Counter:
    """Whitespace tokens with Markdown table and code marks stripped from their ends."""
    return Counter(t for t in (w.strip("`|*") for w in text.replace("|", " ").split()) if t)


def score_images(rows: list) -> dict:
    truth = {k: tokens(t) for k, (_, t) in screens().items()}
    out = defaultdict(list)
    for r in rows:
        want, got = truth[r["screen"]], tokens(r["reply"])
        out[f"{r['arm']} {r['screen']}"].append(
            {"recall": round(sum((want & got).values()) / sum(want.values()), 3), "words": len(r["reply"].split()),
             "usd": round(r["usd"], 5), "wall_s": r["wall_s"], "out_tokens": r["out_tokens"]})
    return out


def score_drafts(rows: list) -> dict:
    out = []
    (HERE / "drafts").mkdir(exist_ok=True)
    for r in rows:
        p = HERE / "drafts" / f"haiku-5-5-{r['rep']}.md"
        p.write_text(r["reply"] + "\n")
        res = subprocess.run([sys.executable, LINT, str(p), "--json"], capture_output=True, text=True, check=False)
        hits = json.loads(res.stdout)
        out.append({"words": len(r["reply"].split()), "lint": hits})
    return {"drafts": out}


if __name__ == "__main__":
    rows = [json.loads(x) for x in (HERE / "runs.jsonl").read_text().splitlines()]
    by = {c: [r for r in rows if r["check"] == c] for c in ("labels", "images", "drafts")}
    res = {"labels": score_labels(by["labels"]), "images": score_images(by["images"]), "usd": round(sum(r["usd"] for r in rows), 4)}
    (HERE / "summary.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res, indent=1))
    d = score_drafts(by["drafts"])
    print(json.dumps(d)[:1500])
