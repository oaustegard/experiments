"""Collect the numbers RESULTS.md cites into results/headline.json.

small.en covers all 40 clips (Harvard lists 1 and 2, both voices) and every version; medium.en covers list 1
(20 clips) and the first six versions.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
NONSPEECH = ("beep", "whistl", "squeak", "boing", "chirp", "siren")


def main():
    out = {}
    for tag, name in (("small", "small.en"), ("medium", "medium.en")):
        path = HERE / "results" / f"scores-{name}.json"
        if not path.exists():
            continue
        data = json.loads(path.read_text())
        s = data["summary"]
        out[f"{tag}_words_total"] = s["orig"]["words_total"]
        out[f"{tag}_clips"] = s["orig"]["n"]
        out[f"{tag}_minutes"] = round(data["seconds"] / 60, 1)
        for cond, v in s.items():
            out[f"{tag}_{cond}_words_right"] = v["words_correct_total"]
            out[f"{tag}_{cond}_words_right_pct"] = round(100 * v["words_correct_total"] / v["words_total"], 1)
            out[f"{tag}_{cond}_exact"] = v["exact"]
        hyps = [r["hyp"].strip().lower() for r in data["rows"] if r["cond"] == "T2"]
        out[f"{tag}_T2_heard_as_nonspeech"] = sum((h == "" or any(w in h for w in NONSPEECH)) for h in hyps)
        out[f"{tag}_T2_clips"] = len(hyps)
        # By voice: the male voice (M2, ~175 Hz) against the female (F2, ~270 Hz).
        for voice in ("F2", "M2"):
            for cond in s:
                rows = [r for r in data["rows"] if r["cond"] == cond and r["clip"].startswith(voice)]
                out[f"{tag}_{cond}_{voice}_pct"] = round(100 * sum(r["words_correct"] for r in rows) / len(rows), 1)
    (HERE / "results" / "headline.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps({k: v for k, v in out.items() if k.startswith("small") and "_F2_" not in k and "_M2_" not in k}))


if __name__ == "__main__":
    main()
