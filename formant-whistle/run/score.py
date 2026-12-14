"""Transcribe every condition with faster-whisper and score it against the sentence text.

Whisper stands in for a naive listener: nobody told it the tones are speech. Two numbers per clip:
WER (jiwer, after lowercasing and stripping punctuation) and words correct, the share of the sentence's
words that appear in the transcript in order (1 - (substitutions + deletions) / N), which ignores
hallucinated extra words. Resumes: clips already in results/scores-<model>.json are not transcribed again, and every stored transcript is
rescored. `--rescore` only rescores. Writes results/scores-<model>.json.
"""
import json
import re
import sys
import time
from pathlib import Path

import jiwer
import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy.signal import resample_poly

HERE = Path(__file__).resolve().parents[1]
CONDS = ["orig", "T123", "T12", "T13", "T23", "T2", "T1", "T3", "T0", "T01", "LH", "LH23"]
TEXTS = (HERE / "run" / "sentences.txt").read_text().strip().splitlines()


ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen " \
       "seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def number_word(m):
    n = int(m.group())
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("" if n % 10 == 0 else " " + ONES[n % 10])
    return m.group()


def norm(s):
    """Lowercase, spell out numbers under 100 (Whisper writes "50" for "fifty"), drop punctuation."""
    s = s.lower().replace("’", "'")
    s = re.sub(r"\b\d+\b", number_word, s)
    s = re.sub(r"[^a-z0-9' ]+", " ", s)
    return " ".join(s.split())


def score_row(row):
    r, h = norm(row["ref"]), norm(row["hyp"])
    m = jiwer.process_words(r, h if h else "<empty>")
    n = len(r.split())
    row["wer"] = m.wer
    row["words_correct"] = (n - m.substitutions - m.deletions) / n
    return row


def main(model_name, rescore_only=False):
    model = None if rescore_only else WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=4)
    out_path = HERE / "results" / f"scores-{model_name}.json"
    prior = json.loads(out_path.read_text()) if out_path.exists() else {"rows": [], "seconds": 0}
    rows = prior["rows"]  # resume: score only clips not scored yet
    done = {(r["cond"], r["clip"]) for r in rows}
    t0 = time.time()
    for cond in [] if rescore_only else CONDS:
        for wav in sorted((HERE / "audio" / cond).glob("*.wav")):
            if (cond, wav.stem) in done:
                continue
            audio, sr = sf.read(wav, dtype="float32")
            audio16 = resample_poly(audio, 2, 3).astype(np.float32)  # 24 kHz -> 16 kHz; pass an array (PyAV gotcha)
            segs, _ = model.transcribe(audio16, language="en", beam_size=5, temperature=0.0,
                                       condition_on_previous_text=False, vad_filter=False)
            hyp = " ".join(s.text.strip() for s in segs)
            ref = TEXTS[int(wav.stem.split("-")[1]) - 1]
            row = score_row({"cond": cond, "clip": wav.stem, "ref": ref, "hyp": hyp})
            rows.append(row)
            print(f"{cond:5s} {wav.stem}  wer {row['wer']:5.2f}  | {hyp}", flush=True)
            if len(rows) % 20 == 0:
                out_path.write_text(json.dumps({"model": model_name, "rows": rows, "partial": True}, indent=1))
    rows = [score_row(r) for r in rows]  # rescore stored transcripts with the current norm()
    summary = {}
    for cond in CONDS:
        sel = [r for r in rows if r["cond"] == cond]
        if not sel:
            continue
        summary[cond] = {
            "wer_mean": round(float(np.mean([r["wer"] for r in sel])), 3),
            "words_correct_mean": round(float(np.mean([r["words_correct"] for r in sel])), 3),
            "exact": sum(r["wer"] == 0 for r in sel), "n": len(sel),
            "words_correct_total": int(round(sum(r["words_correct"] * len(norm(r["ref"]).split()) for r in sel))),
            "words_total": sum(len(norm(r["ref"]).split()) for r in sel),
        }
    out = {"model": model_name, "seconds": round(prior.get("seconds", 0) + time.time() - t0, 1),
           "summary": summary, "rows": rows}
    out_path.write_text(json.dumps(out, indent=1))
    for cond, s in summary.items():
        print(f"{cond:5s} WER {s['wer_mean']:.2f}  words correct {s['words_correct_total']}/{s['words_total']}"
              f"  exact {s['exact']}/{s['n']}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    main(args[0] if args else "small.en", rescore_only="--rescore" in sys.argv)
