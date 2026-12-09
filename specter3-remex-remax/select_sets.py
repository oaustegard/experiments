"""The SPECTER-Bench test sets this experiment scores, and the release folders they need.

Kept: every test set whose text the release ships (route `data`), scored per query (no list
scoring), on passages or abstracts (no whole-paper set). Dropped for encode cost: the three
PatRepEval sets with 100k-document metadata corpora (same inventor, patent and paper co-citation).
"""
import json
from pathlib import Path

import yaml

HERE = Path(__file__).parent
HEAVY = {"patrepeval_same_inventor", "patrepeval_patent_cocite", "patrepeval_papers_cocite"}


def selected(manifest_path):
    m = json.load(open(manifest_path))
    parts = {p["name"]: p for p in m["parts"]}
    out = []
    for s in yaml.safe_load(open(HERE / "sets.yaml"))["test"]:
        p = parts.get(s["part"])
        r = s.get("retrieval") or {}
        if (not p or p["route"] != "data" or s.get("list") or s.get("whole_papers")
                or r.get("scoring") == "list" or s["name"] in HEAVY):
            continue
        out.append(s)
    return out


def patterns(manifest_path):
    return sorted({f"data/{s['part']}/{sp}/**" for s in selected(manifest_path) for sp in ("test", "test_haystack")})


if __name__ == "__main__":
    import sys
    ss = selected(sys.argv[1])
    print(len(ss), [s["name"] for s in ss])
