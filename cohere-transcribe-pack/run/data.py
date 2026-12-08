"""Build fixed evaluation sets -> ../cache/<set>.npz, MANIFEST.json, ../results/eval-sets.json.

Sets (all sampled with RandomState(0).choice over the full split, then sorted, as whisper-pack):
  ls-clean, ls-other      LibriSpeech test-clean / test-other, 300 utterances each (the same ids
                          as whisper-pack's, checked against its eval-sets.json when present)
  fleurs-<code>           FLEURS test, 50 utterances for each of the model's 14 languages

usage: python3 data.py [--only SET[,SET...]] [--force]
Existing npz files are kept unless --force.
"""
import argparse
import hashlib
import io
import json
import shutil
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import soundfile as sf
from huggingface_hub import hf_hub_download

HERE = Path(__file__).resolve().parent
CACHE = HERE.parent / "cache"
RESULTS = HERE.parent / "results"
SR = 16000
# FLEURS config -> the model's language code
FLEURS = {"ar_eg": "ar", "de_de": "de", "el_gr": "el", "en_us": "en", "es_419": "es", "fr_fr": "fr",
          "it_it": "it", "ja_jp": "ja", "ko_kr": "ko", "nl_nl": "nl", "pl_pl": "pl", "pt_br": "pt",
          "vi_vn": "vi", "cmn_hans_cn": "zh"}
N_LS, N_FLEURS = 300, 50
SETS = ["ls-clean", "ls-other"] + [f"fleurs-{c}" for c in FLEURS]


def decode(b):
    a, sr = sf.read(io.BytesIO(b), dtype="float32", always_2d=False)
    if a.ndim > 1:
        a = a.mean(1)
    if sr != SR:
        import librosa
        a = librosa.resample(a, orig_sr=sr, target_sr=SR)
    return np.ascontiguousarray(a, dtype=np.float32)


def sample(table, n, idcol, textcol):
    idx = np.random.RandomState(0).choice(table.num_rows, size=min(n, table.num_rows), replace=False)
    idx = np.sort(idx)
    rows = table.take(idx).to_pylist()
    audio = np.empty(len(rows), dtype=object)
    for i, r in enumerate(rows):
        audio[i] = decode(r["audio"]["bytes"])
    return audio, [r[textcol] for r in rows], [str(r[idcol]) for r in rows]


def build(name):
    if name.startswith("ls-"):
        cfg = {"ls-clean": "clean", "ls-other": "other"}[name]
        p = hf_hub_download("openslr/librispeech_asr", f"{cfg}/test/0000.parquet", repo_type="dataset")
        a, txt, ids = sample(pq.read_table(p), N_LS, "id", "text")
        return a, txt, ids, "en"
    code = name.split("-", 1)[1]
    p = hf_hub_download("google/fleurs", f"{code}/test/0000.parquet", repo_type="dataset",
                        revision="refs/convert/parquet")
    a, txt, ids = sample(pq.read_table(p), N_FLEURS, "id", "raw_transcription")
    return a, txt, ids, FLEURS[code]


def manifest_entry(npz):
    d = np.load(npz, allow_pickle=True)
    ids = [str(i) for i in d["id"]]
    return {"count": len(ids), "audio_seconds": round(float(sum(len(x) for x in d["audio"])) / SR, 2),
            "language": str(d["language"]),
            "ids_sha256": hashlib.sha256("\n".join(sorted(ids)).encode()).hexdigest()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default=None)
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    CACHE.mkdir(exist_ok=True)
    RESULTS.mkdir(exist_ok=True)
    names = a.only.split(",") if a.only else SETS
    for name in names:
        f = CACHE / f"{name}.npz"
        if f.exists() and not a.force:
            print(name, "cached", flush=True)
            continue
        audio, txt, ids, lang = build(name)
        np.savez(f, audio=audio, text=np.array(txt, dtype=object), id=np.array(ids, dtype=object),
                 language=np.array(lang))
        print(name, manifest_entry(f), flush=True)
    man = {n: manifest_entry(CACHE / f"{n}.npz") for n in SETS if (CACHE / f"{n}.npz").exists()}
    (CACHE / "MANIFEST.json").write_text(json.dumps(man, indent=2))
    shutil.copy(CACHE / "MANIFEST.json", RESULTS / "eval-sets.json")
    wp = HERE.parent.parent / "whisper-pack" / "results" / "eval-sets.json"
    if wp.exists():
        ref = json.loads(wp.read_text())
        for n in ("ls-clean", "ls-other"):
            if n in man and n in ref:
                same = man[n]["ids_sha256"] == ref[n]["ids_sha256"]
                print(f"{n}: ids {'match' if same else 'DIFFER from'} whisper-pack's eval-sets.json")
    print(json.dumps(man, indent=2))


if __name__ == "__main__":
    main()
