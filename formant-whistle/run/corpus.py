"""The clips: ids, voices, languages and sentence texts.

English clips are tiny-voca renders, `F2-nn` (female voice) and `M2-nn` (male), nn = line of sentences.txt
(Harvard lists 1 and 2). Spanish clips are recordings from the Sharvard corpus, `ESF-nn` (female talker) and
`ESM-nn` (male), nn = line of sentences-es.txt (Sharvard list 1).
"""
from pathlib import Path

RUN = Path(__file__).resolve().parent
TEXTS = {
    "en": (RUN / "sentences.txt").read_text(encoding="utf-8").strip().splitlines(),
    "es": (RUN / "sentences-es.txt").read_text(encoding="utf-8").strip().splitlines(),
}
FEMALE = {"F2", "ESF"}


def voice(clip):
    return clip.split("-")[0]


def lang(clip):
    return "es" if clip.startswith("ES") else "en"


def text(clip):
    return TEXTS[lang(clip)][int(clip.split("-")[1]) - 1]


def female(clip):
    return voice(clip) in FEMALE
