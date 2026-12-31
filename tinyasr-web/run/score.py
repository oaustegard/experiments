"""Score the transcripts of eval.mjs and set them beside whisper-pack's full-precision Whisper runs on the same clips.

usage: python3 score.py     reads ../results/hyps/<set>-b<beam>.jsonl and ../cache/<set>.json -> ../results/wer.json
Normalizers are the ones whisper-pack used (Whisper's English one for LibriSpeech and FLEURS en, its basic one otherwise); the script
stops if a clip's reference word count differs from the count stored there. ../cache/normalizer.json is the file of that name in the
Hugging Face repo openai/whisper-base. Intervals: paired bootstrap over clips.
"""
import json
import sys
from pathlib import Path

import jiwer
import numpy as np
from transformers.models.whisper.english_normalizer import BasicTextNormalizer, EnglishTextNormalizer

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from _lib.paths import experiment

HERE = Path(__file__).resolve().parents[1]
# transformers' normalizers with Whisper's own spelling table, as whisper-pack's tokenizer.normalize used
EN = EnglishTextNormalizer(json.loads((HERE / "cache/normalizer.json").read_text()))
BASIC = BasicTextNormalizer()
WHISPER = {"tiny": "tiny", "base": "base", "base.en": "base.en", "small": "small", "turbo": "large-v3-turbo"}


def words(s, lang):
    return " ".join((EN if lang == "en" else BASIC)(s).split())


def errors(ref, hyp):
    if not ref:
        return len(hyp.split())
    if not hyp:
        return len(ref.split())
    o = jiwer.process_words(ref, hyp)
    return o.substitutions + o.deletions + o.insertions


def interval(a, b, n, seed=0):
    """WER points a - b, with a 95% interval, resampling clips."""
    a, b, n = map(np.asarray, (a, b, n))
    i = np.random.default_rng(seed).integers(0, len(n), (10000, len(n)))
    d = (a[i].sum(1) - b[i].sum(1)) / n[i].sum(1) * 100
    return [round(float(x), 2) for x in ((a.sum() - b.sum()) / n.sum() * 100, *np.percentile(d, [2.5, 97.5]))]


def whisper():
    out = {}
    for name, f in WHISPER.items():
        for line in open(experiment("whisper-pack") / f"results/sweep-whisper-{f}.jsonl"):
            d = json.loads(line)
            if d["scheme"] == "f32":
                out[name, d["set"]] = {"ids": d["ids"], "err": d["utt_errors"], "n": d["utt_ref_words"]}
    return out


def main():
    W, res, raw = whisper(), {}, {}
    for f in sorted((HERE / "results/hyps").glob("*.jsonl")):
        name, beam = f.stem.rsplit("-b", 1)
        meta = json.loads((HERE / f"cache/{name}.json").read_text())
        hyps = [json.loads(line) for line in open(f)]
        clips, lang = meta["clips"], meta["language"]
        if [h["id"] for h in hyps] != [c["id"] for c in clips]:
            sys.exit(f"{f.name}: {len(hyps)} transcripts for {len(clips)} clips")
        refs = [words(c["text"], lang) for c in clips]
        err = [errors(r, words(h["hyp"], lang)) for r, h in zip(refs, hyps)]
        n = [len(r.split()) for r in refs]
        raw[name, beam] = err, n
        r = res.setdefault(name, {"language": lang, "clips": len(n), "ref_words": sum(n)})
        r[f"tinyasr_beam{beam}"] = round(sum(err) / sum(n) * 100, 2)
        if beam != "1":
            continue
        lid = [h["lid"] for h in hyps if h["lidMs"] > 5]
        r["lid_correct"], r["lid_clips"] = sum(x == lang for x in lid), len(lid)
        r["lid_others"] = sorted({x or "none" for x in lid if x != lang})
        for m in WHISPER:
            w = W.get((m, name))
            if not w:
                continue
            if w["ids"] != [c["id"] for c in clips] or w["n"] != n:
                sys.exit(f"{name}: whisper {m} was scored on other clips or with another normalizer")
            r[f"whisper_{m}"] = round(sum(w["err"]) / sum(n) * 100, 2)
            r[f"minus_{m}"] = interval(err, w["err"], n)
    for name, r in res.items():
        if (name, "4") in raw and (name, "1") in raw:
            r["beam4_minus_beam1"] = interval(raw[name, "4"][0], raw[name, "1"][0], raw[name, "1"][1])
            for m in WHISPER:
                if (m, name) in W:
                    r[f"beam4_minus_{m}"] = interval(raw[name, "4"][0], W[m, name]["err"], raw[name, "1"][1])
    if ("ls-clean", "1") in raw and ("ls-other", "1") in raw:   # LibriSpeech pooled, whisper-pack's "English"
        e, n = (sum((raw[s, "1"][k] for s in ("ls-clean", "ls-other")), []) for k in (0, 1))
        p = res["librispeech"] = {"clips": len(n), "tinyasr_beam1": round(sum(e) / sum(n) * 100, 2)}
        for m in WHISPER:
            w = sum((W[m, s]["err"] for s in ("ls-clean", "ls-other")), [])
            p[f"whisper_{m}"] = round(sum(w) / sum(n) * 100, 2)
            p[f"minus_{m}"] = interval(e, w, n)
        if ("ls-clean", "4") in raw and ("ls-other", "4") in raw:
            e4 = raw["ls-clean", "4"][0] + raw["ls-other", "4"][0]
            p["tinyasr_beam4"], p["beam4_minus_beam1"] = round(sum(e4) / sum(n) * 100, 2), interval(e4, e, n)
            for m in WHISPER:
                p[f"beam4_minus_{m}"] = interval(e4, sum((W[m, s]["err"] for s in ("ls-clean", "ls-other")), []), n)
    (HERE / "results/wer.json").write_text(json.dumps(res, indent=1) + "\n")
    for k, r in res.items():
        print(k, json.dumps(r))


main()
