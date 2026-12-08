"""Engine fixtures for test/check.html, from ref.py on a pack's own (quantized) weights, plus transformers'
word timestamps (return_word_timestamp_logits + align_word_timestamps) on the same weights.

    python3 test/fixtures_text.py && python3 test/fixtures.py [packs/nano-r63]
Writes test/fixtures/engine.json, enc-<clip>.bin, logits-<clip>.bin, pcm-long.bin.
"""
import glob, json, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "run"))
import ref, quant  # noqa: E402

pack = Path(sys.argv[1] if len(sys.argv) > 1 else HERE.parent / "packs" / "nano-r63")
OUT = HERE / "fixtures"
m = ref.load(pack)
import soundfile as sf, torch
from transformers import AutoProcessor, CohereAsrV2ForConditionalGeneration
proc = AutoProcessor.from_pretrained(ref.SNAPSHOT)
proc.feature_extractor.dither = 0.0
hf = CohereAsrV2ForConditionalGeneration.from_pretrained(ref.SNAPSHOT, dtype=torch.float32).eval()
quant.apply_scheme(hf, json.loads((pack / "manifest.json").read_text())["scheme"])
cases, pcms = [], {}
for f in sorted(glob.glob(ref.SNAPSHOT + "/tests/audio/*.wav")):
    name = Path(f).name.split("__")[0]
    pcm, _ = sf.read(f, dtype="float32")
    pcms[name] = pcm
    feat = ref.features(pcm)
    enc, ctc_in = m.encode(feat)
    enc.astype(np.float32).tofile(OUT / f"enc-{name}.bin")
    c = {"name": name, "frames": int(feat.shape[0]), "T": int(enc.shape[0]), "runs": []}
    for lang in (name[:2], None):
        ids, logits = m.decode(enc, m.prompt(lang))
        if lang:
            logits[0].astype(np.float32).tofile(OUT / f"logits-{name}.bin")
        inp = proc.apply_transcription_request(pcm, language=lang)
        with torch.no_grad():
            out = hf.generate(**inp, return_word_timestamp_logits=True)
        txt = proc.decode(out.sequences, skip_special_tokens=True)[0]
        hts = proc.align_word_timestamps([txt], out.alignment_logits, inp["attention_mask"], language=lang)[0]["chunks"]
        c["runs"].append({"language": lang or "auto", "ids": [i for i in ids if i != m.gen["eos"]], "text": m.text(ids),
                          "hf_same": m.prompt(lang) + ids == out.sequences[0].tolist(),
                          "words": [[h["text"], float(h["timestamp"][0]), float(h["timestamp"][1])] for h in hts]})
        print(name, lang, len(ids), c["runs"][-1]["hf_same"], flush=True)
    cases.append(c)
long = np.concatenate([pcms["en_us-1852"], pcms["de_de-1756"], pcms["en_us-1671"]]).astype(np.float32)
long.tofile(OUT / "pcm-long.bin")
r = m.transcribe(long, None)
eos = m.gen["eos"]
lj = {"seconds": len(long) / ref.SR, "chunks": [list(c) for c in r["chunks"]], "ids": [[i for i in x if i != eos] for x in r["ids"]],
      "text": r["text"], "words": [[w["text"], *w["timestamp"]] for w in r["words"]]}
print("long", lj["chunks"], lj["text"][:80])
(OUT / "engine.json").write_text(json.dumps({"pack": pack.name, "cases": cases, "long": lj}, ensure_ascii=False))
