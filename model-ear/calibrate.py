"""Hearing test for the model ear: known human results it must reproduce before its guesses count."""
import numpy as np
from ear import FS, cochlea, erb_space, haircell, loudness, pitch

def tone(f, spl, sec=.4, ph=0.):
    t = np.arange(int(sec * FS)) / FS
    return np.sqrt(2) * 2e-5 * 10 ** (spl / 20) * np.sin(2 * np.pi * f * t + ph)

cfs = erb_space(80, 5000, 48)
print("== pitch by timing: stimulus -> model Hz (salience) | human")
for name, parts, human in [("440", [440], "440"), ("300,400,500,600", [300, 400, 500, 600], "100"), ("200,300,400", [200, 300, 400], "100"),
                           ("220,320,420", [220, 320, 420], "~106"), ("1800,2000,2200", [1800, 2000, 2200], "200"), ("1840,2040,2240", [1840, 2040, 2240], "~204"),
                           ("370,521,803,1237 (no common f0)", [370, 521, 803, 1237], "weak")]:
    p, s = pitch(haircell(cochlea(sum(tone(f, 60, ph=i * 1.3) for i, f in enumerate(parts)), cfs)), .15)
    print(f"  {name:32s} {p:7.1f} ({s:.2f}) | {human}")
nz = np.random.default_rng(0).standard_normal(int(.6 * FS)) * .02
for ms in (5, 8):
    d = int(ms / 1000 * FS); y = nz.copy(); y[d:] += nz[:-d]
    p, s = pitch(haircell(cochlea(y, cfs)), .3); print(f"  {f'noise + itself {ms} ms later':32s} {p:7.1f} ({s:.2f}) | {1000 / ms:.0f}")
p, s = pitch(haircell(cochlea(nz, cfs)), .3); print(f"  {'plain noise':32s} {p:7.1f} ({s:.2f}) | none")

print("== cubic difference tone 2f1-f2, dB re primaries, matched to an external tone | human (Goldstein 1967): -14..-17 at 1.10, >20 dB lower by 1.30")
def comp(y, f):
    t = np.arange(len(y)) / FS; w = np.hanning(len(y)); return 2 * abs((y * w * np.exp(-2j * np.pi * f * t)).sum()) / w.sum()
Q = (1.1, 1.15, 1.2, 1.3)
for lev in (55, 65):
    row = []
    for q in Q:
        f1 = 1600; f2 = f1 * q; fd = 2 * f1 - f2; c = np.array([fd])
        tgt = comp(cochlea(tone(f1, lev) + tone(f2, lev), c)[0][8000:], fd)
        lv = np.arange(-20, 81, 4.); r = np.array([comp(cochlea(tone(fd, l), c)[0][8000:], fd) for l in lv]); row.append(np.interp(np.log(tgt), np.log(r), lv) - lev)
    print(f"  {lev} dB primaries:", "  ".join(f"{q}: {v:6.1f}" for q, v in zip(Q, row)))

print("== Phantom Bass, 24 Nov: bass and harmonics matched by RMS. Oskar heard the harmonics as louder.")
for f0 in (49, 65.4, 82.4):
    a = tone(f0, 70); h = sum(tone(f0 * k, 70 - 10 * np.log10(4), ph=k) for k in (3, 4, 5, 6)); la, lh = loudness(a), loudness(h)
    print(f"  {f0:5.1f} Hz: bass {la:5.2f}, harmonics {lh:5.2f} -> x{lh / la:.2f}")
print(f"  sanity: 1 kHz 60->70 dB grows x{loudness(tone(1000, 70)) / loudness(tone(1000, 60)):.2f} | human x2")
