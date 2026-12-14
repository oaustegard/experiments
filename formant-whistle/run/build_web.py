"""Build the listening page's assets: MP3s of every version (64 kb/s mono) and web/data.json
(per clip: language, voice, sentence, tracks and Whisper's transcripts; Whisper's summary per language; the bit
rate of every version).

Whisper transcripts on the page come from small.en for English clips and multilingual small for Spanish clips.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import corpus  # noqa: E402

HERE = Path(__file__).resolve().parents[1]
CONDS = ["orig", "LH23", "T123", "T12", "LH", "T13", "T01", "T23", "T1", "T2", "T3", "T0", "C2", "OP6"]
WHISPER = {"en": "small.en", "es": "small"}


def main():
    for cond in CONDS:
        out = HERE / "web" / "audio" / cond
        out.mkdir(parents=True, exist_ok=True)
        for wav in sorted((HERE / "audio" / cond).glob("*.wav")):
            mp3 = out / f"{wav.stem}.mp3"
            if mp3.exists() and mp3.stat().st_mtime > wav.stat().st_mtime:
                continue
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-b:a", "64k", str(mp3)],
                           check=True)
    whisper, summary = {}, {}
    for lang, model in WHISPER.items():
        path = HERE / "results" / f"scores-{model}.json"
        if not path.exists():
            continue
        scores = json.loads(path.read_text())
        summary[lang] = scores.get("summary", {}).get(lang, {})
        for r in scores["rows"]:
            if corpus.lang(r["clip"]) == lang:
                whisper.setdefault(r["clip"], {})[r["cond"]] = r["hyp"]
    clips = []
    for path in sorted((HERE / "results" / "tracks").glob("*.json")):
        t = json.loads(path.read_text())
        c = path.stem
        clips.append({"id": c, "lang": corpus.lang(c), "female": corpus.female(c), "text": corpus.text(c),
                      "step": t["step"], "t0": t["t0"], "f": t["f"], "f0": t["f0"], "whisper": whisper.get(c, {})})
    bitrate = json.loads((HERE / "results" / "bitrate.json").read_text())
    (HERE / "web" / "data.json").write_text(json.dumps(
        {"clips": clips, "whisper_summary": summary, "bitrate": bitrate["by_lang"], "pcm_bps": bitrate["pcm_bps"]},
        separators=(",", ":"), ensure_ascii=False))
    print(f"{len(clips)} clips")


if __name__ == "__main__":
    main()
