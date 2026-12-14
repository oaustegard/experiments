"""Speak the Harvard sentences (IEEE 1969, lists 1 and 2) in tiny-voca's stock F2 and M2 voices.

Runs inside the jail (dizione is third-party code): reads the model and voices from tiny-voca-voices/web,
the phonemizer data from --phonemizer, writes 24 kHz WAVs to --out.
"""
import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

ap = argparse.ArgumentParser()
ap.add_argument("--tv", type=Path, required=True, help="tiny-voca-voices directory")
ap.add_argument("--phonemizer", type=Path, required=True)
ap.add_argument("--out", type=Path, required=True)
args = ap.parse_args()

os.environ["DIZIONE_DATA"] = str(args.phonemizer)
sys.path.insert(0, str(args.tv))
from speak import TinyVoca, SAMPLE_RATE  # noqa: E402

cache = args.phonemizer.parent
tts = TinyVoca(cache=cache, model=args.tv / "web" / "tiny-voca-7cb6639de307.bin", threads=4)
texts = (Path(__file__).resolve().parent / "sentences.txt").read_text().strip().splitlines()
args.out.mkdir(parents=True, exist_ok=True)
for voice_name in ("F2", "M2"):
    voice = json.loads((args.tv / "web" / "voices" / f"{voice_name}.voice.json").read_text())
    for i, text in enumerate(texts, 1):
        if (args.out / f"{voice_name}-{i:02d}.wav").exists():
            continue  # keep earlier renders: the noise source is random, so a re-render differs
        audio = tts.speak(text, voice).astype(np.float32)
        sf.write(args.out / f"{voice_name}-{i:02d}.wav", audio, SAMPLE_RATE, subtype="PCM_16")
        print(voice_name, i, f"{len(audio) / SAMPLE_RATE:.2f}s", flush=True)
