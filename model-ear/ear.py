"""A model ear: waveform in, percept estimates out.

Middle ear -> nonlinear cochlea (DRNL, Lopez-Poveda & Meddis 2001 human parameters) -> hair cells
-> two pitch routes (place: where on the cochlea; time: summary autocorrelation, Meddis & O'Mard 1997)
-> binaural stage (modified equalisation-cancellation, after Culling et al. 1998).
A sample value is a pressure in pascals, so an RMS of 1.0 is 94 dB SPL.
"""
import json, subprocess, tempfile
from pathlib import Path
import numpy as np
from scipy.signal import butter, lfilter, sosfilt

FS = 44100
HERE = Path(__file__).parent


def erb_space(lo, hi, n):
    e = lambda f: 21.4 * np.log10(1 + .00437 * f)
    return (10 ** (np.linspace(e(lo), e(hi), n) / 21.4) - 1) / .00437


def erb(cf):
    return 24.7 * (1 + .00437 * cf)


def play(**spec):
    """name=(recipe, opts) -> {name: (L, R, facts)}, through the page's own synth.js."""
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["node", str(HERE / "dump.js"), d, json.dumps(spec)], check=True)
        out = {}
        for k in spec:
            a = np.fromfile(f"{d}/{k}.f32", np.float32).reshape(-1, 2).astype(float)
            out[k] = (a[:, 0], a[:, 1], json.loads(Path(f"{d}/{k}.json").read_text()))
        return out


def gt(x, cf, bw, order):
    """Cascade of first-order gammatone sections."""
    p = np.exp((-2 * np.pi * bw + 2j * np.pi * cf) / FS)
    y = x.astype(complex)
    for _ in range(order):
        y = lfilter([1 - abs(p)], [1, -p], y)
    return 2 * y.real


def middle(x):
    b, a = butter(1, [900 / (FS / 2), 5000 / (FS / 2)], "band")
    return 1.4e-4 * lfilter(b, a, x)          # pascals -> stapes velocity, m/s


def cochlea(x, cfs, linear=False):
    """Basilar-membrane velocity per channel. DRNL: a linear and a compressive path, summed."""
    v, out = middle(x), []
    for cf in cfs:
        P = lambda p0, m: 10 ** (p0 + m * np.log10(cf))
        cl, bl, gl = P(-.06762, 1.01679), P(.03728, .78563), P(4.20405, -.47909)
        cn, bn, a, b = P(-.05252, 1.01650), P(-.03193, .77426), P(1.40298, .81916), P(1.61912, -.81867)
        lin = sosfilt(butter(2, cl / (FS / 2), output="sos"), gt(v * gl, cl, bl, 2))
        n = gt(v, cn, bn, 3)
        n = a * n if linear else np.sign(n) * np.minimum(a * abs(n), b * abs(n) ** .25)
        n = sosfilt(butter(2, cn / (FS / 2), output="sos"), gt(n, cn, bn, 3))
        out.append(lin + n)
    return np.array(out)


THR = 3e-5             # BM velocity (m/s) treated as hearing threshold
DS = 2


def haircell(bm):
    r = sosfilt(butter(2, 1200 / (FS / 2), output="sos"), np.maximum(bm, 0), axis=-1)
    return np.maximum(r[:, ::DS], 0)


def sacf(ihc, t, win=.06, lo=25):
    """Summary autocorrelation around time t. Lags (s) and curve normalised to lag 0."""
    fs = FS // DS; nl = int(fs / lo); n = int(win * fs); i = int(t * fs)
    seg = ihc[:, max(0, i - n // 2): i + n // 2 + nl]
    m = n + nl
    if seg.shape[1] < m: seg = np.pad(seg, ((0, 0), (0, m - seg.shape[1])))
    live = seg.mean(1) > THR / 3
    if not live.any(): return None, None
    s = seg[live]; s = s - s.mean(1, keepdims=True); m = s.shape[1]
    ac = np.fft.irfft(abs(np.fft.rfft(s, 2 * m)) ** 2)[:, :nl] / (m - np.arange(nl))
    z = ac[:, :1] + (THR / 10) ** 2
    g = np.sqrt(z)                              # half-way between equal votes and energy votes per channel
    return np.arange(nl) / fs, (ac / z * g).sum(0) / g.sum()


def pitch(ihc, t, hi=1600, **k):
    """(Hz, salience 0-1) from timing: earliest autocorrelation peak within 8% of the highest."""
    lag, c = sacf(ihc, t, **k)
    if lag is None: return np.nan, 0.
    p = np.where((c[1:-1] > c[:-2]) & (c[1:-1] >= c[2:]))[0] + 1
    p = p[p > int(FS / DS / hi)]
    if not len(p) or c[p].max() <= 0: return np.nan, 0.
    j = p[c[p] >= .92 * c[p].max()][0]
    d = .5 * (c[j - 1] - c[j + 1]) / (c[j - 1] - 2 * c[j] + c[j + 1])
    return FS / DS / (j + d), float(c[j])


def place(bm, t, d=.1):
    """Excitation pattern (dB re threshold) around t."""
    s = bm[:, int(max(0, t - d / 2) * FS): int((t + d / 2) * FS)]
    return 20 * np.log10(s.std(1) / THR + 1e-9)


def binaural(L, R, cfs, hop=.04, win=.12, maxd=8e-4):
    """Share of energy left in each channel after the best delay-and-subtract: what the two ears disagree about."""
    D = int(maxd * FS); n = int(win * FS); T = np.arange(0, len(L) - n, int(hop * FS)); out = np.zeros((len(cfs), len(T)))
    cs = lambda x: np.concatenate([[0], np.cumsum(x)])
    for c, cf in enumerate(cfs):
        l, r = gt(L, cf, 1.019 * erb(cf), 4), gt(R, cf, 1.019 * erb(cf), 4)
        e = cs(l * l + r * r); best = np.full(len(T), -np.inf); lim = min(D, int(.5 * FS / cf))
        for d in range(-lim, lim + 1, 2):
            x = cs(l * np.roll(r, d)); best = np.maximum(best, 2 * (x[T + n] - x[T]))
        out[c] = 1 - best / (e[T + n] - e[T] + 1e-30)
    return T / FS + win / 2, out


def central_pitch(cfs, col, partials, lo=180, hi=900):
    """Harmonic comb over the binaural residue pattern. (Hz, contrast)"""
    f = np.geomspace(lo, hi, 600); g = lambda x: np.interp(x, cfs, col)
    s = np.mean([g(h * f) - .5 * (g((h - .5) * f) + g((h + .5) * f)) for h in range(1, partials + 1)], 0)
    return f[s.argmax()], s.max()


def loudness(x, cfs=erb_space(40, 12000, 60)):
    """Sones-like total: per-ERB excitation above hearing threshold (Terhardt's curve), compressed, summed."""
    k = cfs / 1000; thr = 3.64 * k ** -.8 - 6.5 * np.exp(-.6 * (k - 3.3) ** 2) + 1e-3 * k ** 4
    e = np.array([gt(x, cf, 1.019 * erb(cf), 4).std() for cf in cfs])
    s = 10 ** ((20 * np.log10(e / 2e-5 + 1e-12) - thr) / 10)
    return np.maximum(0, (1 + s) ** .3 - 1).sum()
