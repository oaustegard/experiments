"""Test recordings from the evaluation clips -> ../cache/wav/: three to six clips per language, half a second between them.
Needs the clips that ../run/data.py fetches."""
import json
import wave
from pathlib import Path

import numpy as np

C = Path(__file__).resolve().parents[1] / "cache"
(C / "wav").mkdir(exist_ok=True)
for name, n in (("ls-clean", 6), ("fleurs-nb_no", 5), ("fleurs-de_de", 3)):
    clips = json.loads((C / f"{name}.json").read_text())["clips"]
    a, off, parts = np.fromfile(C / f"{name}.f32", "<f4"), 0, []
    for c in clips[:n]:
        parts += [a[off:off + c["samples"]], np.zeros(8000, "<f4")]
        off += c["samples"]
    x = np.concatenate(parts)
    with wave.open(str(C / "wav" / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
        w.writeframes((x / max(1, np.abs(x).max()) * 30000).astype("<i2").tobytes())
    print(name, f"{len(x) / 16000:.1f} s |", " / ".join(c["text"] for c in clips[:n]))
