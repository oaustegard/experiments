"""Reference versions: the speech through two real low-bit-rate speech codecs, decoded back to 24 kHz.

    C2    Codec2 at 1200 bit/s (8 kHz input), the open-source vocoder used for digital voice over radio
    OP6   Opus at 6 kbit/s, voip mode

Writes audio/<cond>/<clip>.wav and results/codec_bits.json (bits per second measured from the encoded files,
container overhead included).
"""
import json
import subprocess
from pathlib import Path

import soundfile as sf

HERE = Path(__file__).resolve().parents[1]
CODECS = {
    "C2": (".c2", ["-ar", "8000", "-ac", "1", "-c:a", "libcodec2", "-mode", "1200"]),
    "OP6": (".ogg", ["-ac", "1", "-c:a", "libopus", "-b:a", "6k", "-application", "voip"]),
}


def ff(*args):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args], check=True)


def main():
    tmp = HERE / "audio" / "_enc"
    tmp.mkdir(parents=True, exist_ok=True)
    bits = {}
    for cond, (ext, enc) in CODECS.items():
        out = HERE / "audio" / cond
        out.mkdir(parents=True, exist_ok=True)
        for wav in sorted((HERE / "audio" / "orig").glob("*.wav")):
            coded = tmp / f"{wav.stem}{ext}"
            ff("-i", str(wav), *enc, str(coded))
            ff("-i", str(coded), "-ar", "24000", "-ac", "1", str(out / wav.name))
            info = sf.info(str(wav))
            bits.setdefault(cond, {})[wav.stem] = {"bytes": coded.stat().st_size, "seconds": info.duration}
    (HERE / "results" / "codec_bits.json").write_text(json.dumps(bits, indent=1))
    for cond, clips in bits.items():
        b = sum(v["bytes"] for v in clips.values()) * 8
        s = sum(v["seconds"] for v in clips.values())
        print(f"{cond}: {b / s:.0f} bit/s over {len(clips)} clips")


if __name__ == "__main__":
    main()
