"""Fixtures for the model-free checks (test/check_text.mjs): mel features, tokenizer decode / normalize /
tokenize, CTC alignment targets and forced alignment, all from transformers, tokenizers and torchaudio.

    python3 test/fixtures_text.py      # writes test/fixtures/text.json, mel-*.bin, pcm-*.bin
"""
import glob
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from torchaudio.functional import forced_align
from transformers import AutoProcessor

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "run"))
import ref  # noqa: E402

OUT = HERE / "fixtures"
OUT.mkdir(exist_ok=True)
proc = AutoProcessor.from_pretrained(ref.SNAPSHOT)
proc.feature_extractor.dither = 0.0
tok, atok = proc.tokenizer, proc.alignment_tokenizer
samples = json.loads((Path(ref.SNAPSHOT) / "tests" / "samples.json").read_text())["samples"]

EXTRA = [
    ("en", "Hello,  world! It costs $3.14 (about 2.5%) — isn't that “cheap”? e.g. No. 5… U.S.A."),
    ("de", "Die Straße ist groß. Fußgänger ÜBER Öl; „Zitat“ – ja: 1.000,50 €."),
    ("el", "Ο ΟΔΥΣΣΕΑΣ είπε: «Καλημέρα, κόσμε!» Τί ώρα είναι; ᾳ ῃ ῳ"),
    ("fr", "L’œuvre d’art coûte 12,5 € ; c’est très cher… n’est-ce pas ?"),
    ("ar", "السعر ٣٫١٤ دولار، أليس كذلك؟ نعم."),
    ("vi", "Tôi đang học tiếng Việt, rất khó nhưng thú vị."),
    ("ko", "안녕하세요. 저는 학생입니다! 3.5점?"),
    ("ja", "これはテストです。ＡＢＣ１２３、ｶﾀｶﾅ も ok。3.14 と 2.0。"),
    ("zh", "这是一个测试，价格是3.5元。Hello world！"),
    ("en", "ﬁnal ﬂight ½ cup ① ２ｎｄ İstanbul\tTab\nnewline nbsp x​y 😀 ok"),
    ("pl", "Zażółć gęślą jaźń — „Łódź”."),
    ("es", "¿Cómo estás? ¡Muy bien! El 50 % de 1.234.567,89."),
    ("en", ""), ("en", "..."), ("en", "a"),
]

texts = []
for s in samples:
    for mode in ("verbatim", "clean"):
        texts.append((s["language"], s["outputs"][mode]["transcript"]))
    texts.append((s["language"], s["reference"]))
texts += EXTRA
seen, cases = set(), []
for lang, text in texts:
    for L in (lang, None):
        if (L, text) in seen:
            continue
        seen.add((L, text))
        words, labels, repeats = proc._alignment_targets(text, L)
        mine = ref.alignment_targets(tok.backend_tokenizer, atok.backend_tokenizer, text, L)
        assert [(w, l) for w, l in words] == mine, (text, words, mine)
        ids = tok.encode(text, add_special_tokens=False)
        cases.append({
            "language": L, "text": text, "ids": ids,
            "decoded": tok.decode([13764, 7, 4, 5, 221, 21] + ids + [3], skip_special_tokens=True),
            "normalized": tok.backend_tokenizer.normalizer.normalize_str(text),
            "anormalized": atok.backend_tokenizer.normalizer.normalize_str(text),
            "pieces": tok.tokenize(text),
            "cjk": L in ("ja", "zh") or (L is None and ref.is_cjk_script(text)),
            "words": [[w, l] for w, l in words],
        })

# forced alignment: random emissions against torchaudio, tight and loose, with repeats
rng = np.random.default_rng(0)
fa = []
for case in range(60):
    C = int(rng.integers(3, 12))
    L = int(rng.integers(1, 14))
    labels = [int(x) for x in rng.integers(0, C - 1, L)]
    if case % 3 == 0 and L > 2:
        labels[1] = labels[0]
        labels[-1] = labels[-2]
    R = sum(a == b for a, b in zip(labels, labels[1:]))
    T = L + R + int(rng.integers(0, 3) if case % 2 else rng.integers(0, 30))
    lp = torch.from_numpy(rng.normal(size=(T, C)).astype(np.float32) * (1 + case % 4)).log_softmax(-1)
    if case % 5 == 0:
        lp = (lp * 4).round() / 4   # ties
    path, _ = forced_align(lp[None], torch.tensor([labels]), blank=C - 1)
    mine = ref.forced_align(lp.numpy(), labels, C - 1)
    assert path[0].tolist() == mine, (case, path[0].tolist(), mine)
    fa.append({"T": T, "C": C, "labels": labels, "lp": [round(float(x), 6) for x in lp.flatten()], "path": path[0].tolist()})

clips = []
for f in sorted(glob.glob(ref.SNAPSHOT + "/tests/audio/*.wav")):
    pcm, sr = sf.read(f, dtype="float32")
    name = Path(f).name.split("__")[0]
    feats = proc.feature_extractor(pcm, sampling_rate=16000, return_tensors="pt")
    L = int(feats["attention_mask"].sum())
    x = feats["input_features"][0, :L].numpy().astype(np.float32)
    mine = ref.features(pcm)
    pcm.tofile(OUT / f"pcm-{name}.bin")
    x.tofile(OUT / f"mel-{name}.bin")
    clips.append({"name": name, "samples": len(pcm), "frames": L, "ref_max_diff": float(np.abs(mine - x).max())})
    print(name, len(pcm), L, "ref.py features vs HF max |diff|", clips[-1]["ref_max_diff"])
# a long clip for the chunk split: all clips end to end (> 35 s), split points against the feature extractor
long = np.concatenate([np.fromfile(OUT / f"pcm-{c['name']}.bin", np.float32) for c in clips] * 2)
fe = proc.feature_extractor
hf_chunks = [len(c) for c in fe._split_audio_chunks_energy(torch.from_numpy(long))]
mine = ref.split_chunks(long)
assert [e - s for s, e in mine] == hf_chunks, (mine, hf_chunks)
(OUT / "text.json").write_text(json.dumps({"cases": cases, "forced_align": fa, "clips": clips,
                                           "split": {"clips": [c["name"] for c in clips] * 2, "chunks": mine}}, ensure_ascii=False))
print(f"{len(cases)} text cases, {len(fa)} forced-alignment cases, {len(clips)} clips; split {mine}")
