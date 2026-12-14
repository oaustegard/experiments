"""Transcribe every version with faster-whisper and score it against the sentence text.

Whisper stands in for a naive listener: nobody told it the tones are speech. Two numbers per clip:
WER (jiwer, after lowercasing and stripping punctuation) and words correct, the share of the sentence's
words that appear in the transcript in order (1 - (substitutions + deletions) / N), which ignores
hallucinated extra words. Text is lowercased, accents folded, numbers under 100 spelled out and punctuation dropped.
An English-only model (*.en) scores only English clips; a multilingual one scores both languages, told the language.
Resumes: clips already in results/scores-<model>.json are not transcribed again, and every stored transcript is
rescored. `--rescore` only rescores; `--conds=A,B` limits which versions and `--lang=es` which language is
transcribed.
Writes results/scores-<model>.json with a summary per language and version.
"""
import json
import re
import sys
import time
from pathlib import Path

import unicodedata

import jiwer
import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy.signal import resample_poly

import corpus

HERE = Path(__file__).resolve().parents[1]
CONDS = ["orig", "T123", "T12", "T13", "T23", "T2", "T1", "T3", "T0", "T01", "LH", "LH23", "C2", "OP6",
         "T123q10", "LH23q10", "T123q50", "LH23q50"]


ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen " \
       "seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
ONES_ES = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis " \
          "diecisiete dieciocho diecinueve".split()
TENS_ES = "_ _ veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa".split()


def number_word(n, lang):
    if lang == "es":
        if n < 20:
            return ONES_ES[n]
        if n < 30:
            return "veinte" if n == 20 else "veinti" + ONES_ES[n % 10]
        return TENS_ES[n // 10] + ("" if n % 10 == 0 else " y " + ONES_ES[n % 10])
    if n < 20:
        return ONES[n]
    return TENS[n // 10] + ("" if n % 10 == 0 else " " + ONES[n % 10])


def norm(s, lang="en"):
    """Lowercase, fold accents, spell out numbers under 100 (Whisper writes "50" for "fifty"), drop punctuation."""
    s = unicodedata.normalize("NFKD", s.lower().replace("’", "'"))
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"\b\d+\b", lambda m: number_word(int(m.group()), lang) if int(m.group()) < 100 else m.group(), s)
    s = re.sub(r"[^a-z0-9' ]+", " ", s)
    return " ".join(s.split())


# Whisper's stock hallucinations on non-speech (subtitle credits, video sign-offs), learned from its training data.
# A transcript that is exactly one of these is scored as empty: its "de" and "la" are not words the listener heard.
STOCK = {"subtitulos realizados por la comunidad de amara org", "subtitulos por la comunidad de amara org",
         "suscribete", "i'll see you in the next video", "we'll be right back", "thanks for watching",
         "thank you for watching"}


def score_row(row):
    lang = corpus.lang(row["clip"])
    r, h = norm(row["ref"], lang), norm(row["hyp"], lang)
    if h in STOCK:
        h = ""
    m = jiwer.process_words(r, h if h else "<empty>")
    n = len(r.split())
    row["wer"] = m.wer
    row["words_correct"] = (n - m.substitutions - m.deletions) / n
    return row


def main(model_name, rescore_only=False, only=None, lang=None):
    model = None if rescore_only else WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=4)
    out_path = HERE / "results" / f"scores-{model_name}.json"
    prior = json.loads(out_path.read_text()) if out_path.exists() else {"rows": [], "seconds": 0}
    rows = prior["rows"]  # resume: score only clips not scored yet
    done = {(r["cond"], r["clip"]) for r in rows}
    t0 = time.time()
    english_only = model_name.endswith(".en")
    for cond in [] if rescore_only else (only or CONDS):
        for wav in sorted((HERE / "audio" / cond).glob("*.wav")):
            if (cond, wav.stem) in done or (english_only and corpus.lang(wav.stem) != "en") or \
                    (lang and corpus.lang(wav.stem) != lang):
                continue
            audio, sr = sf.read(wav, dtype="float32")
            audio16 = resample_poly(audio, 2, 3).astype(np.float32)  # 24 kHz -> 16 kHz; pass an array (PyAV gotcha)
            segs, _ = model.transcribe(audio16, language=corpus.lang(wav.stem), beam_size=5, temperature=0.0,
                                       condition_on_previous_text=False, vad_filter=False)
            hyp = " ".join(s.text.strip() for s in segs)
            ref = corpus.text(wav.stem)
            row = score_row({"cond": cond, "clip": wav.stem, "ref": ref, "hyp": hyp})
            rows.append(row)
            print(f"{cond:5s} {wav.stem}  wer {row['wer']:5.2f}  | {hyp}", flush=True)
            if len(rows) % 20 == 0:
                out_path.write_text(json.dumps({"model": model_name, "rows": rows, "partial": True,
                                                "seconds": round(prior.get("seconds", 0) + time.time() - t0, 1)},
                                               indent=1))
    rows = [score_row(r) for r in rows]  # rescore stored transcripts with the current norm()
    summary = {}
    for lg in ("en", "es"):
        for cond in CONDS:
            sel = [r for r in rows if r["cond"] == cond and corpus.lang(r["clip"]) == lg]
            if not sel:
                continue
            summary.setdefault(lg, {})[cond] = {
                "wer_mean": round(float(np.mean([r["wer"] for r in sel])), 3),
                "words_correct_mean": round(float(np.mean([r["words_correct"] for r in sel])), 3),
                "exact": sum(r["wer"] == 0 for r in sel), "n": len(sel),
                "words_correct_total": int(round(sum(r["words_correct"] * len(norm(r["ref"], lg).split())
                                                     for r in sel))),
                "words_total": sum(len(norm(r["ref"], lg).split()) for r in sel),
            }
    out = {"model": model_name, "seconds": round(prior.get("seconds", 0) + time.time() - t0, 1),
           "summary": summary, "rows": rows}
    out_path.write_text(json.dumps(out, indent=1))
    for lang, conds in summary.items():
        for cond, s in conds.items():
            print(f"{lang} {cond:7s} WER {s['wer_mean']:.2f}  words correct {s['words_correct_total']}/"
                  f"{s['words_total']}  exact {s['exact']}/{s['n']}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--conds=")), None)
    lang = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--lang=")), None)
    main(args[0] if args else "small.en", rescore_only="--rescore" in sys.argv, only=only, lang=lang)
