"""Turn each tiny-voca utterance into sine-wave replicas that follow its formant tracks.

Praat (parselmouth, Burg) tracks F1-F3 every 5 ms. Each tone follows one formant's frequency, and its amplitude
follows the energy the original spectrum has near that formant, as in Remez et al. (1981). Frames more than 35 dB
below the utterance's loudest frame are silent.

Conditions written to audio/<cond>/<voice>-<nn>.wav (24 kHz):
    T2      one tone on F2 alone (the test proposed in muninn.austegard.com discussion #427)
    T1      one tone on F1 alone (control)
    T3      one tone on F3 alone (control)
    T12     two tones, F1 + F2
    T123    three tones, F1 + F2 + F3 (classic sine-wave speech)
Tracks go to results/tracks/<voice>-<nn>.json for the listening page.
"""
import json
from pathlib import Path

import numpy as np
import parselmouth
import soundfile as sf
from scipy.ndimage import median_filter
from scipy.signal import stft

HERE = Path(__file__).resolve().parents[1]
SR = 24000
STEP = 0.005
GATE_DB = 35.0
MAX_FORMANT = {"F2": 5500.0, "M2": 5000.0}  # Praat's usual ceilings for a female and a male voice
CONDITIONS = {"T2": (1,), "T1": (0,), "T3": (2,), "T12": (0, 1), "T123": (0, 1, 2)}


def tracks(audio, voice):
    snd = parselmouth.Sound(audio, sampling_frequency=SR)
    fm = snd.to_formant_burg(time_step=STEP, max_number_of_formants=5, maximum_formant=MAX_FORMANT[voice],
                             window_length=0.025, pre_emphasis_from=50.0)
    times = np.array([fm.get_time_from_frame_number(i + 1) for i in range(fm.get_number_of_frames())])
    freqs = np.array([[fm.get_value_at_time(k, t) for k in (1, 2, 3)] for t in times])  # nan where undefined

    # Spectrum on the same 5 ms grid, for per-formant amplitude and the silence gate.
    nper = int(0.025 * SR)
    f_axis, t_axis, z = stft(audio, fs=SR, nperseg=nper, noverlap=nper - int(STEP * SR), boundary=None, padded=False)
    t_axis = t_axis  # centre times of frames
    mag = np.abs(z)
    frame_db = 20 * np.log10(np.sqrt((mag ** 2).mean(axis=0)) + 1e-9)
    frame_db = np.interp(times, t_axis, frame_db)
    voiced = frame_db > frame_db.max() - GATE_DB

    amps = np.zeros_like(freqs)
    for k in range(3):
        f = freqs[:, k].copy()
        ok = ~np.isnan(f) & voiced
        # Fill short holes by interpolation, then smooth out single-frame jumps.
        if ok.sum() >= 2:
            f = np.interp(np.arange(len(f)), np.flatnonzero(ok), f[ok])
        f = median_filter(f, size=5, mode="nearest")
        freqs[:, k] = f
        # Amplitude: peak spectral magnitude within ±150 Hz of the formant, sampled on the frame grid.
        cols = np.clip(np.searchsorted(t_axis, times), 0, mag.shape[1] - 1)
        for i, (c, fi) in enumerate(zip(cols, f)):
            band = (f_axis > fi - 150) & (f_axis < fi + 150)
            amps[i, k] = mag[band, c].max() if band.any() and voiced[i] else 0.0
    amps = median_filter(amps, size=(3, 1), mode="nearest")
    return times, freqs, amps, voiced


def render(times, freqs, amps, which, n):
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k in which:
        f = np.interp(t, times, freqs[:, k])
        a = np.interp(t, times, amps[:, k], left=0.0, right=0.0)
        out += a * np.sin(2 * np.pi * np.cumsum(f) / SR)
    return out


def main():
    src = HERE / "audio" / "orig"
    (HERE / "results" / "tracks").mkdir(parents=True, exist_ok=True)
    for cond in CONDITIONS:
        (HERE / "audio" / cond).mkdir(parents=True, exist_ok=True)
    for wav in sorted(src.glob("*.wav")):
        audio, sr = sf.read(wav, dtype="float64")
        assert sr == SR
        voice = wav.stem.split("-")[0]
        times, freqs, amps, voiced = tracks(audio, voice)
        rms_orig = np.sqrt((audio ** 2).mean())
        for cond, which in CONDITIONS.items():
            y = render(times, freqs, amps, which, len(audio))
            y *= rms_orig / (np.sqrt((y ** 2).mean()) + 1e-12)  # same loudness (RMS) as the speech
            peak = np.abs(y).max()
            if peak > 0.99:
                y *= 0.99 / peak
            sf.write(HERE / "audio" / cond / wav.name, y.astype(np.float32), SR, subtype="PCM_16")
        (HERE / "results" / "tracks" / f"{wav.stem}.json").write_text(json.dumps({
            "step": STEP, "t0": round(float(times[0]), 4),
            "f": [[round(float(x)) if v else 0 for x in row] for row, v in zip(freqs, voiced)],
        }, separators=(",", ":")))
        f2 = freqs[voiced, 1]
        print(f"{wav.stem}: {voiced.mean():.0%} frames on, F2 median {np.median(f2):.0f} Hz "
              f"(p10 {np.percentile(f2, 10):.0f}, p90 {np.percentile(f2, 90):.0f})")


if __name__ == "__main__":
    main()
