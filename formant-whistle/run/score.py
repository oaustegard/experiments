"""Transcribe every condition with faster-whisper and score it against the sentence text.

Whisper stands in for a naive listener: nobody told it the tones are speech. Two numbers per clip:
WER (jiwer, after lowercasing and stripping punctuation) and words correct, the share of the sentence's
words that appear in the transcript in order (1 - (substitutions + deletions) / N), which ignores
hallucinated extra words. Writes results/scores-<model>.json and results/headline.json.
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
CONDS = ["orig", "T123", "T12", "T2", "T1", "T3"]
TEXTS = (HERE / "run" / "sentences.txt").read_text().strip().splitlines()


def norm(s):
    s = s.lower().replace("’", "'")
    s = re.sub(r"[^a-z0-9' ]+", " ", s)
    return " ".join(s.split())


def main(model_name):
    model = WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=4)
    rows = []
    t0 = time.time()
    for cond in CONDS:
        for wav in sorted((HERE / "audio" / cond).glob("*.wav")):
            audio, sr = sf.read(wav, dtype="float32")
            audio16 = resample_poly(audio, 2, 3).astype(np.float32)  # 24 kHz -> 16 kHz; pass an array (PyAV gotcha)
            segs, _ = model.transcribe(audio16, language="en", beam_size=5, temperature=0.0,
                                       condition_on_previous_text=False, vad_filter=False)
            hyp = " ".join(s.text.strip() for s in segs)
            ref = TEXTS[int(wav.stem.split("-")[1]) - 1]
            r, h = norm(ref), norm(hyp)
            m = jiwer.process_words(r, h if h else "<empty>")
            n = len(r.split())
            rows.append({"cond": cond, "clip": wav.stem, "ref": ref, "hyp": hyp, "wer": m.wer,
                         "words_correct": (n - m.substitutions - m.deletions) / n})
            print(f"{cond:5s} {wav.stem}  wer {m.wer:5.2f}  | {hyp}", flush=True)
    summary = {}
    for cond in CONDS:
        sel = [r for r in rows if r["cond"] == cond]
        summary[cond] = {
            "wer_mean": round(float(np.mean([r["wer"] for r in sel])), 3),
            "words_correct_mean": round(float(np.mean([r["words_correct"] for r in sel])), 3),
            "exact": sum(r["wer"] == 0 for r in sel), "n": len(sel),
            "words_correct_total": int(round(sum(r["words_correct"] * len(norm(r["ref"]).split()) for r in sel))),
            "words_total": sum(len(norm(r["ref"]).split()) for r in sel),
        }
    out = {"model": model_name, "seconds": round(time.time() - t0, 1), "summary": summary, "rows": rows}
    (HERE / "results" / f"scores-{model_name}.json").write_text(json.dumps(out, indent=1))
    for cond, s in summary.items():
        print(f"{cond:5s} WER {s['wer_mean']:.2f}  words correct {s['words_correct_total']}/{s['words_total']}"
              f"  exact {s['exact']}/{s['n']}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "small.en")
