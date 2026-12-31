"""Evaluation audio -> ../cache/<set>.f32 (all clips end to end, 16 kHz) and <set>.json (id, text, samples).

The clips are the ones whisper-pack scored (same sampler, same seed), so its Whisper results compare directly:
300 each of LibriSpeech test-clean and test-other, 100 each of FLEURS es, de, fr and nb. FLEURS en, da and sv are
added the same way. usage: python3 data.py [set ...]
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from _lib.paths import experiment

sys.path.insert(0, str(experiment("whisper-pack") / "run"))
import data as wp

CACHE = Path(__file__).resolve().parents[1] / "cache"
wp.FLEURS.update({"en_us": "en", "da_dk": "da", "sv_se": "sv"})
SETS = ["ls-clean", "ls-other"] + [f"fleurs-{c}" for c in ("en_us", "nb_no", "da_dk", "sv_se", "es_419", "de_de", "fr_fr")]


def main():
    CACHE.mkdir(exist_ok=True)
    known = json.loads((experiment("whisper-pack") / "results/eval-sets.json").read_text())
    for name in sys.argv[1:] or SETS:
        audio, text, ids, lang = wp.build(name)
        sha = hashlib.sha256("\n".join(sorted(ids)).encode()).hexdigest()
        if name in known and known[name]["ids_sha256"] != sha:
            sys.exit(f"{name}: these are not the clips whisper-pack scored")
        np.concatenate(list(audio)).astype("<f4").tofile(CACHE / f"{name}.f32")
        rows = [{"id": i, "text": t, "samples": len(a)} for i, t, a in zip(ids, text, audio)]
        (CACHE / f"{name}.json").write_text(json.dumps({"language": lang, "ids_sha256": sha, "clips": rows}, ensure_ascii=False))
        print(name, len(rows), f"{sum(map(len, audio)) / 16000 / 60:.1f} min", "same clips as whisper-pack" if name in known else "", flush=True)


main()
