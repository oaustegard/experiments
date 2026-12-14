"""Collect the numbers RESULTS.md cites into results/headline.json.

English, Whisper small.en: all 40 tiny-voca clips (Harvard lists 1 and 2, both voices), every version
(keys `small_*`). medium.en: list 1 (20 clips), the first six versions (`medium_*`).
Multilingual Whisper small: the 20 Spanish Sharvard recordings on every version (`ml_es_*`) and the 40 English
clips on a few versions as a control (`ml_en_*`), so the two languages are compared on the same model.
Bitrates from results/bitrate.json (`bps_<lang>_<version>_<q>`, `ratio_...`).
"""
import json
from pathlib import Path

import corpus

HERE = Path(__file__).resolve().parents[1]
NONSPEECH = ("beep", "whistl", "squeak", "boing", "chirp", "siren", "amara", "suscr", "next video", "right back")


def add_scores(out, tag, data, lang):
    s = data.get("summary", {}).get(lang, {})
    if not s:
        return
    first = s.get("orig") or next(iter(s.values()))
    out[f"{tag}_words_total"] = first["words_total"]
    out[f"{tag}_clips"] = first["n"]
    for cond, v in s.items():
        out[f"{tag}_{cond}_words_right"] = v["words_correct_total"]
        out[f"{tag}_{cond}_words_right_pct"] = round(100 * v["words_correct_total"] / v["words_total"], 1)
        out[f"{tag}_{cond}_exact"] = v["exact"]
    rows = [r for r in data["rows"] if corpus.lang(r["clip"]) == lang]
    hyps = [r["hyp"].strip().lower() for r in rows if r["cond"] == "T2"]
    if hyps:
        out[f"{tag}_T2_heard_as_nonspeech"] = sum((h == "" or any(w in h for w in NONSPEECH)) for h in hyps)
        out[f"{tag}_T2_clips"] = len(hyps)
    # By voice (mean of per-clip words right): female against male.
    for voice in sorted({corpus.voice(r["clip"]) for r in rows}):
        for cond in s:
            sel = [r for r in rows if r["cond"] == cond and corpus.voice(r["clip"]) == voice]
            if sel:
                out[f"{tag}_{cond}_{voice}_pct"] = round(100 * sum(r["words_correct"] for r in sel) / len(sel), 1)


def main():
    out = {}
    for tag, name, lang in (("small", "small.en", "en"), ("medium", "medium.en", "en"),
                            ("ml_es", "small", "es"), ("ml_en", "small", "en")):
        path = HERE / "results" / f"scores-{name}.json"
        if path.exists():
            data = json.loads(path.read_text())
            add_scores(out, tag, data, lang)
            if tag == "medium":  # small.en's runs were interrupted and resumed, so its stored time is incomplete
                out[f"{tag}_minutes"] = round(data["seconds"] / 60, 1)
    br = json.loads((HERE / "results" / "bitrate.json").read_text())
    out["pcm_bps"] = br["pcm_bps"]
    for lang, d in br["by_lang"].items():
        out[f"seconds_{lang}"] = d["seconds"]
        for v, q in d.items():
            if not isinstance(q, dict):
                continue
            for qname, x in q.items():
                out[f"bps_{lang}_{v}_{qname}"] = x["bps"]
                out[f"ratio_{lang}_{v}_{qname}"] = x["ratio"]
    (HERE / "results" / "headline.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps({k: v for k, v in out.items() if "_F2_" not in k and "_M2_" not in k and "_ES" not in k}))


if __name__ == "__main__":
    main()
