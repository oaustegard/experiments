"""Rebuild the audio-mel input in numpy and check the result: python3 check.py result.json

A third implementation of the same front end, independent of both the WGSL kernels and
whisper-pack's mel.js: numpy's rfft and a Slaney filterbank built here. It verifies the 64 sampled
values and the checksum the job returns, and prints numpy's own time for the chunk, so the result
carries three readings of the same arithmetic rather than two.
"""
import json
import sys
import time

import numpy as np

SR = 16000


def mel_filters(n_fft, n_mels, sr=SR):
    """Slaney scale, Slaney norm, [n_mels, n_fft // 2 + 1] — librosa's defaults and Whisper's."""
    fsp, min_log_hz = 200 / 3, 1000.0
    min_log_mel, step = min_log_hz / fsp, np.log(6.4) / 27

    def hz2mel(f):
        return min_log_mel + np.log(f / min_log_hz) / step if f >= min_log_hz else f / fsp

    def mel2hz(m):
        return min_log_hz * np.exp(step * (m - min_log_mel)) if m >= min_log_mel else m * fsp

    lo, hi = hz2mel(0.0), hz2mel(sr / 2)
    pts = np.array([mel2hz(lo + (hi - lo) * i / (n_mels + 1)) for i in range(n_mels + 2)])
    freqs = np.arange(n_fft // 2 + 1) * sr / n_fft
    fb = np.zeros((n_mels, n_fft // 2 + 1))
    for m in range(n_mels):
        f0, f1, f2 = pts[m], pts[m + 1], pts[m + 2]
        v = np.minimum((freqs - f0) / (f1 - f0), (f2 - freqs) / (f2 - f1))
        fb[m] = np.maximum(0.0, v) * (2 / (f2 - f0))
    return fb


def log_mel(pcm, n_fft, hop, n_mels, frames, scale=True):
    pad = n_fft // 2
    x = np.pad(pcm.astype(np.float64), pad, mode="reflect")
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n_fft) / n_fft)        # periodic Hann
    idx = np.arange(frames)[:, None] * hop + np.arange(n_fft)[None, :]
    power = np.abs(np.fft.rfft(x[idx] * win, axis=1)) ** 2                 # [frames, n_fft // 2 + 1]
    out = np.log10(np.maximum(mel_filters(n_fft, n_mels) @ power.T, 1e-10))  # [n_mels, frames]
    if scale:
        out = (np.maximum(out, out.max() - 8) + 4) / 4
    return out


def rebuild(samples):
    """The job's counter hash and two tones, in float64, exactly as job.js writes them."""
    i = np.arange(samples, dtype=np.uint32)
    with np.errstate(over="ignore"):
        h = i * np.uint32(0x9E3779B1)
        h ^= h >> np.uint32(16)
        h = h * np.uint32(0x85EBCA6B)
        h ^= h >> np.uint32(13)
    t = np.arange(samples, dtype=np.float64) / SR
    pcm = (0.3 * np.sin(2 * np.pi * 220 * t) * np.exp(-((t % 1.7) ** 2))
           + 0.2 * np.sin(2 * np.pi * (300 + 450 * (t % 2)) * t)
           + 0.05 * (h.astype(np.float64) / 4294967296 - 0.5))
    return pcm.astype(np.float32)                                          # the job's buffer is f32


def main():
    r = json.load(open(sys.argv[1]))
    o = r.get("outputs") or r.get("result") or r
    c = o["cfg"]
    tol = float(sys.argv[2]) if len(sys.argv) > 2 else 1e-4
    pcm = rebuild(c["samples"])
    times = []
    for _ in range(3):
        t0 = time.perf_counter()
        mel = log_mel(pcm, c["nFft"], c["hop"], c["nMels"], c["frames"])
        times.append(time.perf_counter() - t0)
    flat = mel.astype(np.float32).ravel()                                  # mel-major, as the job returns
    got = np.array(o["samples"], dtype=np.float64)
    want = flat[np.array(o["sampleIdx"])].astype(np.float64)
    scale = max(abs(flat).max(), 1e-30)
    print(json.dumps({
        "values": int(flat.size),
        "values_match": int(flat.size) == o["values"],
        "samples_rel": float(np.abs(got - want).max() / scale),
        "samples_ok": bool(np.abs(got - want).max() / scale <= tol),
        "checksum_rel": float(abs(float(flat.sum()) - o["checksum"]) / max(abs(float(flat.sum())), 1e-30)),
        "device_rel_vs_mel_js": o.get("relVsCpu"),
        "gpu_median_ms": o.get("gpuMedianMs"),
        "gpu_stage_median_ms": o.get("stageMedianMs"),
        "e2e_median_ms": o.get("e2eMedianMs"),
        "mel_js_median_ms": o.get("cpuMedianMs"),
        "numpy_ms": round(sorted(times)[1] * 1000, 1),
        "speedup_vs_mel_js": o.get("speedup"),
        "realtime_factor": o.get("realtime"),
        "device": (o.get("device") or {}).get("description") or (o.get("device") or {}).get("vendor"),
    }, indent=1))


if __name__ == "__main__":
    main()
