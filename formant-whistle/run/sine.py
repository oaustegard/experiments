"""Turn each tiny-voca utterance into sine-wave replicas that follow its formant and pitch tracks.

Praat (parselmouth) tracks F1-F3 (Burg) and the voice pitch F0 every 5 ms. Each formant tone follows one formant's
frequency, and its amplitude follows the energy the original spectrum has near that formant, as in Remez et al.
(1981). Frames more than 35 dB below the utterance's loudest frame are silent. Every version is scaled to the
speech's RMS loudness.

Versions written to audio/<cond>/<voice>-<nn>.wav (24 kHz):
    T1, T2, T3       one tone on one formant (T2 is the test proposed in muninn.austegard.com discussion #427)
    T12, T13, T23    two formant tones
    T123             three formant tones (classic sine-wave speech)
    T0               one tone on the voice pitch F0 (carries intonation and rhythm only)
    T01              F0 tone + F1 tone
    LH               the voice's own harmonics (multiples of F0) below 1 kHz, each at the strength the speech has
                     there: many low-frequency sines, the region F1 lives in
    LH23             LH + the F2 and F3 tones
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
LOW_HZ = 1000.0
MAX_FORMANT = {"F2": 5500.0, "M2": 5000.0}  # Praat's usual ceilings for a female and a male voice
# version -> (formant tones by index, F0 tone, low harmonics)
CONDITIONS = {
    "T1": ((0,), False, False), "T2": ((1,), False, False), "T3": ((2,), False, False),
    "T12": ((0, 1), False, False), "T13": ((0, 2), False, False), "T23": ((1, 2), False, False),
    "T123": ((0, 1, 2), False, False),
    "T0": ((), True, False), "T01": ((0,), True, False),
    "LH": ((), False, True), "LH23": ((1, 2), False, True),
}


def peak_near(mag, f_axis, col, hz, half_width):
    band = (f_axis > hz - half_width) & (f_axis < hz + half_width)
    return mag[band, col].max() if band.any() else 0.0


def tracks(audio, voice):
    snd = parselmouth.Sound(audio, sampling_frequency=SR)
    fm = snd.to_formant_burg(time_step=STEP, max_number_of_formants=5, maximum_formant=MAX_FORMANT[voice],
                             window_length=0.025, pre_emphasis_from=50.0)
    times = np.array([fm.get_time_from_frame_number(i + 1) for i in range(fm.get_number_of_frames())])
    freqs = np.array([[fm.get_value_at_time(k, t) for k in (1, 2, 3)] for t in times])  # nan where undefined
    pitch = snd.to_pitch(time_step=STEP, pitch_floor=60.0, pitch_ceiling=500.0)
    f0 = np.array([pitch.get_value_at_time(t) for t in times])  # nan where unvoiced

    # Spectrum on the same 5 ms grid, for per-formant amplitude and the silence gate.
    nper = int(0.025 * SR)
    f_axis, t_axis, z = stft(audio, fs=SR, nperseg=nper, noverlap=nper - int(STEP * SR), boundary=None, padded=False)
    mag = np.abs(z)
    frame_db = 20 * np.log10(np.sqrt((mag ** 2).mean(axis=0)) + 1e-9)
    frame_db = np.interp(times, t_axis, frame_db)
    on = frame_db > frame_db.max() - GATE_DB
    cols = np.clip(np.searchsorted(t_axis, times), 0, mag.shape[1] - 1)

    amps = np.zeros_like(freqs)
    for k in range(3):
        f = freqs[:, k].copy()
        ok = ~np.isnan(f) & on
        # Fill short holes by interpolation, then smooth out single-frame jumps.
        if ok.sum() >= 2:
            f = np.interp(np.arange(len(f)), np.flatnonzero(ok), f[ok])
        f = median_filter(f, size=5, mode="nearest")
        freqs[:, k] = f
        # Amplitude: peak spectral magnitude within ±150 Hz of the formant.
        amps[:, k] = [peak_near(mag, f_axis, c, fi, 150) if on[i] else 0.0 for i, (c, fi) in enumerate(zip(cols, f))]
    amps = median_filter(amps, size=(3, 1), mode="nearest")

    # Pitch: voiced frames only; hold the frequency through gaps so the phase stays continuous.
    voiced = ~np.isnan(f0) & on
    f0_filled = np.interp(np.arange(len(f0)), np.flatnonzero(voiced), f0[voiced]) if voiced.sum() >= 2 else \
        np.full(len(f0), 150.0)
    n_harm = int(LOW_HZ // np.nanmin(f0_filled))
    harm = np.zeros((len(times), n_harm))  # amplitude of harmonic h+1 per frame, zero above LOW_HZ or unvoiced
    for i in np.flatnonzero(voiced):
        for h in range(n_harm):
            hz = (h + 1) * f0_filled[i]
            if hz < LOW_HZ:
                harm[i, h] = peak_near(mag, f_axis, cols[i], hz, f0_filled[i] / 3)
    harm = median_filter(harm, size=(3, 1), mode="nearest")
    return times, freqs, amps, on, f0_filled, harm, voiced


def sine(times, hz, amp, t):
    f = np.interp(t, times, hz)
    a = np.interp(t, times, amp, left=0.0, right=0.0)
    return a * np.sin(2 * np.pi * np.cumsum(f) / SR)


def render(tr, spec, n):
    times, freqs, amps, _, f0, harm, _ = tr
    tones, f0_tone, low = spec
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k in tones:
        out += sine(times, freqs[:, k], amps[:, k], t)
    if f0_tone:
        out += sine(times, f0, harm[:, 0], t)
    if low:
        phase = 2 * np.pi * np.cumsum(np.interp(t, times, f0)) / SR  # harmonics locked to one phase, as in a voice
        for h in range(harm.shape[1]):
            out += np.interp(t, times, harm[:, h], left=0.0, right=0.0) * np.sin((h + 1) * phase)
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
        tr = tracks(audio, voice)
        times, freqs, _, on, f0, harm, voiced = tr
        rms_orig = np.sqrt((audio ** 2).mean())
        for cond, spec in CONDITIONS.items():
            y = render(tr, spec, len(audio))
            y *= rms_orig / (np.sqrt((y ** 2).mean()) + 1e-12)  # same loudness (RMS) as the speech
            peak = np.abs(y).max()
            if peak > 0.99:
                y *= 0.99 / peak
            sf.write(HERE / "audio" / cond / wav.name, y.astype(np.float32), SR, subtype="PCM_16")
        (HERE / "results" / "tracks" / f"{wav.stem}.json").write_text(json.dumps({
            "step": STEP, "t0": round(float(times[0]), 4),
            "f": [[round(float(x)) if v else 0 for x in row] for row, v in zip(freqs, on)],
            "f0": [round(float(x)) if v else 0 for x, v in zip(f0, voiced)],
        }, separators=(",", ":")))
        f2 = freqs[on, 1]
        print(f"{wav.stem}: {on.mean():.0%} frames on, {voiced.mean():.0%} voiced, F0 median {np.median(f0[voiced]):.0f} Hz, "
              f"{harm.shape[1]} low harmonics, F2 median {np.median(f2):.0f} Hz")


if __name__ == "__main__":
    main()
