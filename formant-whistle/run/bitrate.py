"""How many bits per second each version needs, and the compression ratio against the speech.

A version is fully described by its tracks, so its size is the size of those tracks, coded:
    formant tone   frequency and amplitude per 5 ms frame while the speech is on
    pitch tone     F0 and the first harmonic's amplitude per voiced frame
    low harmonics  F0 plus one amplitude per harmonic below 1 kHz per voiced frame
plus one on/off flag per frame for the formant tones and one voiced flag for the pitch-based parts.

Frequencies are quantized on a log scale (QC cents) and amplitudes in QA dB steps, then coded as the change from
the previous frame. The size is the entropy of those changes, measured over all clips of a language (what an
arithmetic coder with a fixed table would approach). Flags are coded by their conditional entropy given the
previous frame. Two step sizes: q10 (10 cents, 1 dB, near the smallest differences a listener hears) and q50
(50 cents, 3 dB). The quantized versions of T123 and LH23 are rendered to audio/<cond>q10, q50 so Whisper can
check they lose nothing.

The baseline is the speech as 16-bit PCM at 24 kHz, 384 kbit/s. Writes results/bitrate.json.
"""
import json
from collections import Counter
from pathlib import Path

import numpy as np
import soundfile as sf

import corpus
import sine

HERE = Path(__file__).resolve().parents[1]
PCM_BPS = 24000 * 16
QSETS = {"q10": (10.0, 1.0), "q50": (50.0, 3.0)}
VERSIONS = {  # streams: formant tones by index, pitch tone, low harmonics
    "T1": ((0,), False, False), "T2": ((1,), False, False), "T3": ((2,), False, False),
    "T12": ((0, 1), False, False), "T13": ((0, 2), False, False), "T23": ((1, 2), False, False),
    "T123": ((0, 1, 2), False, False), "T0": ((), True, False), "T01": ((0,), True, False),
    "LH": ((), False, True), "LH23": ((1, 2), False, True),
}
RENDER = ("T123", "LH23")


def qf(hz, qc):
    return np.round(1200 * np.log2(np.maximum(hz, 1.0) / 100.0) / qc).astype(int)


def qa(amp, step):
    return np.round(20 * np.log10(np.maximum(amp, 1e-9)) / step).astype(int)


def deltas(values):
    return np.diff(values).tolist() if len(values) > 1 else []


def entropy(counter):
    n = sum(counter.values())
    return -sum(c / n * np.log2(c / n) for c in counter.values()) if n else 0.0


def flag_bits(flags_list):
    """Conditional entropy of a binary flag given the previous frame, times frames."""
    pairs = Counter()
    for flags in flags_list:
        pairs.update(zip(flags[:-1].tolist(), flags[1:].tolist()))
    h = 0.0
    for prev in (False, True):
        sub = Counter({k: v for k, v in pairs.items() if k[0] == prev})
        n = sum(sub.values())
        if n:
            h += n / sum(pairs.values()) * entropy(Counter({k[1]: v for k, v in sub.items()}))
    return h


def dequantize(tr, qc, step):
    """Tracks with every frequency and amplitude rounded as the coder would, for rendering."""
    times, freqs, amps, on, f0, harm, voiced = tr
    fq = lambda hz: 100.0 * 2 ** (qf(hz, qc) * qc / 1200)
    aq = lambda a: np.where(a > 0, 10 ** (qa(a, step) * step / 20), 0.0)
    return times, fq(freqs), aq(amps), on, fq(f0), aq(harm), voiced


def main():
    clips = sorted((HERE / "audio" / "orig").glob("*.wav"))
    tracks = {}
    for wav in clips:
        audio, _ = sf.read(wav, dtype="float64")
        tracks[wav.stem] = (sine.tracks(audio, corpus.female(wav.stem)), len(audio) / sine.SR, audio)
    out = {"pcm_bps": PCM_BPS, "frame_s": sine.STEP, "qsets": QSETS, "by_lang": {}}
    for lang in ("en", "es"):
        ids = [c for c in tracks if corpus.lang(c) == lang]
        if not ids:
            continue
        seconds = sum(tracks[c][1] for c in ids)
        res = {"clips": len(ids), "seconds": round(seconds, 2)}
        for qname, (qc, step) in QSETS.items():
            # Pool the change symbols of each stream over the language's clips.
            sym = {k: Counter() for k in ["f0", "f1", "f2", "a0", "a1", "a2", "p", "pa"]}
            harm_sym, n_sym = Counter(), Counter()
            on_flags, voiced_flags = [], []
            for c in ids:
                times, freqs, amps, on, f0, harm, voiced = tracks[c][0]
                on_flags.append(on)
                voiced_flags.append(voiced)
                for k in range(3):
                    m = amps[:, k] > 0
                    sym[f"f{k}"].update(deltas(qf(freqs[m, k], qc)))
                    sym[f"a{k}"].update(deltas(qa(amps[m, k], step)))
                    n_sym[f"tone{k}"] += int(m.sum())
                sym["p"].update(deltas(qf(f0[voiced], qc)))
                n_sym["voiced"] += int(voiced.sum())
                m0 = harm[:, 0] > 0
                sym["pa"].update(deltas(qa(harm[m0, 0], step)))
                n_sym["h0"] += int(m0.sum())
                for h in range(harm.shape[1]):
                    m = harm[:, h] > 0
                    harm_sym.update(deltas(qa(harm[m, h], step)))
                    n_sym["harm"] += int(m.sum())
            frames = sum(len(f) for f in on_flags)
            bits = {
                "tone": [n_sym[f"tone{k}"] * (entropy(sym[f"f{k}"]) + entropy(sym[f"a{k}"])) for k in range(3)],
                "on_flag": frames * flag_bits(on_flags),
                "voiced_flag": frames * flag_bits(voiced_flags),
                "pitch": n_sym["voiced"] * entropy(sym["p"]),
                "pitch_amp": n_sym["h0"] * entropy(sym["pa"]),
                "harmonics": n_sym["harm"] * entropy(harm_sym),
            }
            for v, (tones, f0tone, low) in VERSIONS.items():
                b = sum(bits["tone"][k] for k in tones) + (bits["on_flag"] if tones else 0)
                if f0tone or low:
                    b += bits["voiced_flag"] + bits["pitch"]
                b += bits["pitch_amp"] if f0tone else 0
                b += bits["harmonics"] if low else 0
                bps = b / seconds
                res.setdefault(v, {})[qname] = {"bps": round(bps), "ratio": round(PCM_BPS / bps, 1)}
        out["by_lang"][lang] = res
    # Render the quantized T123 and LH23 for the intelligibility check.
    for qname, (qc, step) in QSETS.items():
        for v in RENDER:
            d = HERE / "audio" / f"{v}{qname}"
            d.mkdir(parents=True, exist_ok=True)
            for c, (tr, _, audio) in tracks.items():
                y = sine.render(dequantize(tr, qc, step), sine.CONDITIONS[v], len(audio))
                y *= np.sqrt((audio ** 2).mean()) / (np.sqrt((y ** 2).mean()) + 1e-12)
                peak = np.abs(y).max()
                if peak > 0.99:
                    y *= 0.99 / peak
                sf.write(d / f"{c}.wav", y.astype(np.float32), sine.SR, subtype="PCM_16")
    codec = json.loads((HERE / "results" / "codec_bits.json").read_text())
    for lang, res in out["by_lang"].items():
        for cond, per in codec.items():
            sel = [v for c, v in per.items() if corpus.lang(c) == lang]
            bps = sum(v["bytes"] for v in sel) * 8 / sum(v["seconds"] for v in sel)
            res[cond] = {"measured": {"bps": round(bps), "ratio": round(PCM_BPS / bps, 1)}}
    (HERE / "results" / "bitrate.json").write_text(json.dumps(out, indent=1))
    for lang, res in out["by_lang"].items():
        for v in list(VERSIONS) + list(codec):
            print(lang, v.ljust(5), {k: f"{x['bps']} bit/s ({x['ratio']}:1)" for k, x in res[v].items()})


if __name__ == "__main__":
    main()
