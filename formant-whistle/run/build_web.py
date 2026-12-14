"""Build the listening page's assets: MP3s of every version (64 kb/s mono) and web/data.json
(sentences, formant tracks and Whisper's transcripts for each clip)."""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
CONDS = ["orig", "T123", "T12", "T13", "T23", "T2", "T1", "T3", "T0", "T01", "LH", "LH23"]


def main():
    texts = (HERE / "run" / "sentences.txt").read_text().strip().splitlines()
    for cond in CONDS:
        out = HERE / "web" / "audio" / cond
        out.mkdir(parents=True, exist_ok=True)
        for wav in sorted((HERE / "audio" / cond).glob("*.wav")):
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-b:a", "64k",
                            str(out / f"{wav.stem}.mp3")], check=True)
    scores = json.loads((HERE / "results" / "scores-small.en.json").read_text())
    whisper = {}
    for r in scores["rows"]:
        whisper.setdefault(r["clip"], {})[r["cond"]] = r["hyp"]
    clips = []
    for path in sorted((HERE / "results" / "tracks").glob("*.json")):
        t = json.loads(path.read_text())
        clips.append({"id": path.stem, "voice": path.stem.split("-")[0], "text": texts[int(path.stem[-2:]) - 1],
                      "step": t["step"], "t0": t["t0"], "f": t["f"], "f0": t["f0"], "whisper": whisper.get(path.stem, {})})
    (HERE / "web" / "data.json").write_text(json.dumps({"clips": clips, "whisper_summary": scores["summary"]},
                                                       separators=(",", ":")))
    print(f"{len(clips)} clips")


if __name__ == "__main__":
    main()
