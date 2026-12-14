"""Bring in the Spanish clips: Sharvard corpus list 1 (sentences s001-s010), read by its female and male talkers.

The Sharvard corpus (Aubanel, García Lecumberri & Cooke 2014, CC BY 3.0, https://datashare.ed.ac.uk/handle/10283/574)
is a phonemically balanced Spanish counterpart of the Harvard sentences, recorded at 48 kHz. Download Female.zip and
Male.zip from that page into --zips, then run this: it resamples each sentence to 24 kHz mono, trims leading and
trailing silence (keeping 100 ms) and writes audio/orig/ESF-nn.wav and ESM-nn.wav.
"""
import argparse
import io
import zipfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

HERE = Path(__file__).resolve().parents[1]
SR = 24000


def trim(audio, sr, floor_db=-45.0, margin_s=0.1):
    frame = int(0.01 * sr)
    n = len(audio) // frame
    db = 20 * np.log10(np.sqrt((audio[: n * frame].reshape(n, frame) ** 2).mean(axis=1)) + 1e-9)
    loud = np.flatnonzero(db > db.max() + floor_db)
    start = max(0, loud[0] * frame - int(margin_s * sr))
    end = min(len(audio), (loud[-1] + 1) * frame + int(margin_s * sr))
    return audio[start:end]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zips", type=Path, required=True)
    args = ap.parse_args()
    out = HERE / "audio" / "orig"
    out.mkdir(parents=True, exist_ok=True)
    for prefix, name in (("ESF", "Female.zip"), ("ESM", "Male.zip")):
        with zipfile.ZipFile(args.zips / name) as z:
            for i in range(1, 11):
                audio, sr = sf.read(io.BytesIO(z.read(f"s{i:03d}.wav")), dtype="float64")
                if audio.ndim > 1:
                    audio = audio.mean(axis=1)
                assert sr == 48000, sr
                audio = trim(resample_poly(audio, 1, 2), SR)
                audio *= 0.9 / np.abs(audio).max()
                sf.write(out / f"{prefix}-{i:02d}.wav", audio.astype(np.float32), SR, subtype="PCM_16")
                print(f"{prefix}-{i:02d}: {len(audio) / SR:.2f} s")


if __name__ == "__main__":
    main()
