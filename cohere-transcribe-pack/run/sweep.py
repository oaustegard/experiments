"""Sweep quantization schemes over the eval sets with Cohere Transcribe 2 Nano.

For each scheme: load the fp32 model, quant.apply_scheme, transcribe every set with the
language given (greedy, transcript_mode verbatim, feature-extractor dither 0), score, and write
results/sweep/<prefix><scheme>.json. Resumable per scheme and set: a set already in the file with
the same n is skipped, and a scheme whose sets are all done does not load the model.

Scoring (as whisper-pack): LibriSpeech through the Whisper English normalizer, FLEURS through the
Whisper basic normalizer (diacritics kept); WER on words, CER on characters for zh, ja, ko.
Error counts are word (or character) edit distances, so utt_errors / utt_ref_words pool exactly.

usage: sweep.py --schemes 'f32;all=r63;enc=r31,dec=r63,tab=g32r7' [--sets A,B] [--n 20]
                [--prefix pilot-] [--batch 4] [--threads 4]
       sweep.py --schemes-file run/schemes.txt
Schemes are separated by ';' because a scheme contains commas; a schemes file has one per line.
"""
import argparse
import glob
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import torch
import transformers

transformers.logging.set_verbosity_error()
from huggingface_hub import hf_hub_download  # noqa: E402
from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor  # noqa: E402
from transformers.models.whisper.english_normalizer import BasicTextNormalizer, EnglishTextNormalizer  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from data import FLEURS, SETS  # noqa: E402
from quant import apply_scheme  # noqa: E402

MODEL_ID = "CohereLabs/cohere-transcribe-2.0-nano"
CER_LANGS = {"zh", "ja", "ko"}
MODEL_LANGS = set(FLEURS.values())
MAX_NEW_TOKENS = 256


def default_model():
    snaps = sorted(glob.glob(str(Path.home() / ".cache/huggingface/hub/models--CohereLabs--cohere-transcribe-2.0-nano/snapshots/*")))
    return snaps[-1] if snaps else MODEL_ID


def edit_distance(a, b):
    """Levenshtein distance between two token lists (substitutions + deletions + insertions)."""
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


class Normalizers:
    def __init__(self):
        spelling = json.load(open(hf_hub_download("openai/whisper-base", "normalizer.json")))
        self.english = EnglishTextNormalizer(spelling)
        self.basic = BasicTextNormalizer()

    def tokens(self, text, set_name, lang):
        """Normalized text as a token list: words, or single characters for CER languages."""
        f = self.english if set_name.startswith("ls-") else self.basic
        s = f(text)
        if lang in CER_LANGS:
            return list(s.replace(" ", ""))
        return s.split()


def score(norm, refs, hyps, set_name, lang):
    errs, nref = [], []
    for r, h in zip(refs, hyps):
        rt, ht = norm.tokens(r, set_name, lang), norm.tokens(h, set_name, lang)
        errs.append(edit_distance(rt, ht))
        nref.append(len(rt))
    return errs, nref


def transcribe(model, proc, audio, lang, batch, device="cpu"):
    """Greedy transcripts in input order; batches are formed from similar-length clips."""
    order = sorted(range(len(audio)), key=lambda i: len(audio[i]))
    hyps = [None] * len(audio)
    maxed = 0
    eos = model.generation_config.eos_token_id
    for i in range(0, len(order), batch):
        ii = order[i:i + batch]
        inp = proc.apply_transcription_request([np.asarray(audio[j], dtype=np.float32) for j in ii],
                                               language=lang, transcript_mode="verbatim")
        acx = inp.pop("audio_chunk_index")
        inp = inp.to(device)
        with torch.inference_mode():
            out = model.generate(**inp, num_beams=1, do_sample=False, max_new_tokens=MAX_NEW_TOKENS)
        maxed += int((~(out == eos).any(dim=1)).sum())
        out = out.cpu()
        for j, t in zip(ii, proc.decode(out, skip_special_tokens=True, audio_chunk_index=acx)):
            hyps[j] = t.strip()
    return hyps, maxed


def safe(scheme):
    return re.sub(r"[^A-Za-z0-9_.=,+-]", "_", scheme)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--schemes", default="f32", help="';'-separated schemes")
    ap.add_argument("--schemes-file", default=None, help="one scheme per line; blank lines and # comments skipped")
    ap.add_argument("--sets", default=",".join(SETS))
    ap.add_argument("--n", type=int, default=None, help="first n utterances of each set (pilot)")
    ap.add_argument("--batch", type=int, default=4)
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--threads", type=int, default=None)
    ap.add_argument("--prefix", default="", help="output file prefix, e.g. pilot-")
    ap.add_argument("--model", default=default_model())
    ap.add_argument("--cache-dir", default=str(HERE.parent / "cache"))
    ap.add_argument("--out-dir", default=str(HERE.parent / "results" / "sweep"))
    a = ap.parse_args()
    if a.threads:
        torch.set_num_threads(a.threads)
    cache, out_dir = Path(a.cache_dir), Path(a.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    sets = a.sets.split(",")
    norm = Normalizers()
    proc = None
    schemes = a.schemes.split(";")
    if a.schemes_file:
        schemes = [ln.split("#")[0].strip() for ln in Path(a.schemes_file).read_text().splitlines()]
    for scheme in (x.strip() for x in schemes):
        if not scheme:
            continue
        path = out_dir / f"{a.prefix}{safe(scheme)}.json"
        rec = json.loads(path.read_text()) if path.exists() else None
        if rec and rec["scheme"] != scheme:
            raise SystemExit(f"{path} holds scheme {rec['scheme']!r}, not {scheme!r}")
        rec = rec or {"scheme": scheme, "model": a.model, "decoding": {
            "greedy": True, "transcript_mode": "verbatim", "dither": 0.0, "language_given": True,
            "max_new_tokens": MAX_NEW_TOKENS, "dtype": "float32", "batch": a.batch}, "sets": {}}
        todo = []
        for s in sets:
            d = np.load(cache / f"{s}.npz", allow_pickle=True)
            n = len(d["id"]) if a.n is None else min(a.n, len(d["id"]))
            if s in rec["sets"] and rec["sets"][s]["n"] == n:
                continue
            todo.append((s, d, n))
        if not todo:
            print(f"{scheme}: all {len(sets)} sets done", flush=True)
            continue
        if proc is None:
            proc = AutoProcessor.from_pretrained(a.model)
            proc.feature_extractor.dither = 0.0
        t0 = time.time()
        model = AutoModelForSpeechSeq2Seq.from_pretrained(a.model, dtype=torch.float32)
        rec["quant"] = apply_scheme(model, scheme)
        model.eval().to(a.device)
        print(f"{scheme}: loaded and quantized in {time.time() - t0:.0f}s, raw {rec['quant']['raw'] / 1e6:.1f} MB, "
              f"entropy {rec['quant']['entropy'] / 1e6:.1f} MB", flush=True)
        for s, d, n in todo:
            audio, text, ids = list(d["audio"][:n]), [str(t) for t in d["text"][:n]], [str(i) for i in d["id"][:n]]
            lang = str(d["language"])
            lang = FLEURS.get(lang, lang)
            assert lang in MODEL_LANGS, lang
            t0 = time.time()
            hyps, maxed = transcribe(model, proc, audio, lang, a.batch, a.device)
            secs = time.time() - t0
            errs, nref = score(norm, text, hyps, s, lang)
            rate = sum(errs) / max(1, sum(nref))
            rec["sets"][s] = {
                "n": n, "language": lang, "metric": "cer" if lang in CER_LANGS else "wer",
                "wer": rate, "errors": sum(errs), "ref_words": sum(nref), "seconds": secs,
                "audio_seconds": round(sum(len(x) for x in audio) / 16000, 2), "hit_max_tokens": maxed,
                "device": a.device, "threads": torch.get_num_threads(),
                "ids": ids, "utt_errors": errs, "utt_ref_words": nref, "refs": text, "hyps": hyps}
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(rec, ensure_ascii=False))
            tmp.replace(path)
            print(f"{scheme} {s} n={n} {rec['sets'][s]['metric']}={rate * 100:.2f}% {secs:.0f}s "
                  f"({secs / n:.2f}s/utt) maxed={maxed}", flush=True)
        del model


if __name__ == "__main__":
    main()
