"""Collect the numbers RESULTS.md cites into results/headline.json."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]


def main():
    out = {}
    for tag, name in (("small", "small.en"), ("medium", "medium.en")):
        path = HERE / "results" / f"scores-{name}.json"
        if not path.exists():
            continue
        s = json.loads(path.read_text())["summary"]
        out["words_total"] = s["orig"]["words_total"]
        out["clips"] = s["orig"]["n"]
        for cond, v in s.items():
            out[f"{tag}_{cond}_words_right"] = v["words_correct_total"]
            out[f"{tag}_{cond}_words_right_pct"] = round(100 * v["words_correct_total"] / v["words_total"], 1)
            out[f"{tag}_{cond}_exact"] = v["exact"]
        rows = json.loads(path.read_text())["rows"]
        hyps = [r["hyp"].strip().lower() for r in rows if r["cond"] == "T2"]
        out[f"{tag}_T2_heard_as_nonspeech"] = sum(
            (h == "" or "beep" in h or "whistl" in h or "squeak" in h) for h in hyps)
    (HERE / "results" / "headline.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
