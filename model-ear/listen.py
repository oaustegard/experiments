"""Freeze what the model ear hears in each test, before any human vote. Writes ears.json for the page."""
import base64, json, sys
import numpy as np
from ear import FS, binaural, central_pitch, cochlea, erb_space, haircell, pitch, place, play

C = erb_space(80, 6000, 48)

def pic(a, sec, lo, hi, vmin, vmax, scale="erb"):
    q = np.clip((a - vmin) / (vmax - vmin), 0, 1) * 255
    return dict(w=a.shape[1], h=a.shape[0], sec=round(float(sec), 3), lo=float(lo), hi=float(hi), scale=scale, b64=base64.b64encode(q.astype(np.uint8).tobytes()).decode())

def cgram(x, frames=180, cfs=C, vmax=46.):
    bm = cochlea(x, cfs); n = len(x) // frames
    e = 20 * np.log10(bm[:, :n * frames].reshape(len(cfs), frames, n).std(2) / 3e-5 + 1e-9)
    return bm, pic(e, len(x) / FS, cfs[0], cfs[-1], 4., vmax)

r1 = lambda v: round(float(v), 1)
def between(name, dirs, partials):
    c, out = erb_space(150, 3000, 56), {}
    for v, opt in dirs.items():
        L, R, f = play(a=(name, opt))["a"]; T, B = binaural(L, R, c)
        heard = [[r1(n["t"] + .12), r1(central_pitch(c, B[:, abs(T - n["t"] - .12).argmin()], partials)[0]), r1(n["f"])] for n in f["notes"]]
        seq = [h[1] for h in heard]
        base = max(central_pitch(c, B[:, i], partials)[1] for i in np.where(T < f["notes"][0]["t"] - .08)[0])
        sal = max(pitch(haircell(cochlea(x, C[::2])), n["t"] + .15)[1] for x in (L, R) for n in f["notes"])
        contrast = min(central_pitch(c, B[:, abs(T - n["t"] - .12).argmin()], partials)[1] for n in f["notes"])
        out[v] = dict(img=pic(B, len(L) / FS, c[0], c[-1], .02, .8), heard=heard, order="up" if np.all(np.diff(seq) > 0) else "down" if np.all(np.diff(seq) < 0) else "mixed",
                      contrast=r1(contrast * 100), before=r1(base * 100), one_ear_salience=round(float(sal), 2))
        if v == "hero":
            for k, x in (("left", L), ("right", R)): out[v][k] = cgram(x, 150, erb_space(150, 3000, 30), 42.)[1]
        # the picture's time axis runs from the first to the last analysis window
        out[v]["img"]["t0"], out[v]["img"]["t1"] = float(T[0]), float(T[-1])
    return out

def huggins(): return between("huggins", {"up": {"dir": 1}, "down": {"dir": -1}}, 1)
def pluck(): return between("pluckBetween", {"up": {"dir": 1}, "down": {"dir": -1}}, 5)
def hero(): return between("pluckBetween", {"hero": {"deg": [0, 7, 3, 10, 7, 12]}}, 5)

def stairs():
    x, _, f = play(a=("staircase", {}))["a"]; bm, img = cgram(x); h = haircell(bm); T, P = [], []
    for s in f["steps"]:
        t = s["t"] + s["d"] / 2; e = 10 ** (place(bm, t, .25) / 10); T.append([r1(t * 1), r1(pitch(h, t)[0])]); P.append([r1(t), r1(np.exp((e * np.log(C)).sum() / e.sum()))])
    return dict(img=img, timing=T, place=P, steps=[[s["t"], s["d"], r1(s["f0"])] for s in f["steps"]])

def dying():
    out = {}
    for k, o in (("small", {}), ("full", {"small": False})):
        x, _, f = play(a=("dying", o))["a"]; bm, img = cgram(x); h = haircell(bm)
        out[k] = dict(img=img, timing=[[round(float(t), 2), r1(pitch(h, t)[0])] for t in np.arange(.1, len(x) / FS - .15, .1)])
    z = [t for t, p in out["small"]["timing"] if p > 200]; out["flip"] = min(z) if z else None
    return out

def ghost():
    out = {}; g = np.linspace(1000, 2200, 61); n = int(.12 * FS); w = np.hanning(n)
    for k, o in (("both", {}), ("split", {"split": True})):
        L, _, f = play(a=("ghost", o))["a"]; bm = cochlea(L, g); hop = int(.04 * FS); T = np.arange(0, len(L) - n, hop); A = np.zeros((2, len(g), len(T)))
        for i, q in enumerate(g):
            car = np.exp(-2j * np.pi * q * np.arange(n) / FS) * w
            for m, sig in enumerate((L, bm[i])): A[m, i] = [abs((sig[t:t + n] * car).sum()) for t in T]
        A = 20 * np.log10(A / A.max((1, 2), keepdims=True) + 1e-9); t0, t1 = (T[0] + n / 2) / FS, (T[-1] + n / 2) / FS
        ridge = []
        for j, t in enumerate(T):
            s = (t + n / 2) / FS; u = min(1, max(0, (s - .5) / 3)); fd = 1600 * (2 - (1.25 - .17 * u)); ridge.append([round(s, 2), r1(fd), r1(np.interp(fd, g, A[1, :, j])), r1(np.interp(fd, g, A[0, :, j]))])
        out[k] = dict(air=pic(A[0], len(L) / FS, 1000, 2200, -55, 0, "lin"), ear=pic(A[1], len(L) / FS, 1000, 2200, -55, 0, "lin"), ridge=ridge[::6])
        for q in ("air", "ear"): out[k][q].update(t0=t0, t1=t1)
    return out

def holes():
    out = {}
    for k, o in (("filled", {}), ("empty", {"fill": False})):
        x = play(a=("holes", o))["a"][0]; m = []
        for i in range(1, 7):
            t = .25 + .5 * i + .09; fq = lambda s: 1000 * 2 ** (.45 * np.sin(np.pi * s)); b = lambda s: float(place(cochlea(x, np.array([fq(s)]), linear=True), s, .06)[0])
            m.append([r1(b(t - .16)), r1(b(t))])
        out[k] = dict(img=cgram(x)[1], before_inside=m)
    return out

def zwicker():
    out = {}
    for k, o in (("notch", {}), ("plain", {"notch": False})):
        x = play(a=("zwicker", o))["a"][0]; bm, img = cgram(x, 180, erb_space(200, 9000, 48)); out[k] = dict(img=img, silence_db=r1(max(-99, place(bm, 5.5, 1).max())))
    return out

def echo():
    x, _, f = play(a=("echo", {}))["a"]; bm, img = cgram(x, 420); h = haircell(bm); rate = lambda t: f["r0"] * (f["r1"] / f["r0"]) ** (t / f["sec"])
    return dict(img=img, timing=[[round(float(t), 2), r1(rate(t)), r1(pitch(h, t, win=.1, lo=20)[0])] for t in np.arange(7.5, 14, .5)])

if __name__ == "__main__":
    print(json.dumps({k: globals()[k]() for k in sys.argv[1:]}))
