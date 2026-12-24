"""How wild the ground on Flatøy is, from the laser survey at half a metre. Run with AREA=flatoy, after the other steps. Writes two pictures over CORE to data/flatoy.
relief.webp, 3200 x 3200. R, G: slope of the ground east and north, as 128 + 100 * sqrt(slope) with the sign of the slope, up to 1.6. B: bare rock, on knolls and steep places that nothing grows on.
rough.webp, 1600 x 1600. R: tended ground at 0, wild at 255: hummocks and undergrowth make it wild. G: the share of the ground that is under heather, bracken, bushes and saplings, .3 to 2.5 m high.
B: 255 where the ground is as surveyed; the page sets it to 0 where another year had other ground."""
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
from common import *
import fetch, trim
N = 6400
def survey(svc, name):
    """One of the two height models over CORE at half a metre, row 0 in the north."""
    p = WORK / f"rough_{name}.npy"
    if not p.exists():
        J = list(fetch.raster_jobs(svc, f"rough_{name}", CORE, .5, 1600))
        with ThreadPoolExecutor(6) as e: list(e.map(fetch.get_raster, J))
        a = np.full((N, N), np.nan, "f4")
        for _, x, y, w, h, res, f in J: t = np.load(f); r1 = N - round((y - CORE[1]) / res); c = round((x - CORE[0]) / res); a[r1 - t.shape[0]:r1, c:c + t.shape[1]] = t
        np.save(p, a)
    return np.load(p)
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s * 2)      # s in metres
half = lambda a, n: cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA)
ramp = lambda a, lo, hi: np.clip((a - lo) / (hi - lo), 0, 1)
def main():
    g = survey("Prosjekt_DTM", "dtm"); top = survey("Prosjekt_DOM", "dom"); land = np.isfinite(g) & (np.nan_to_num(g) > .35); g = np.where(np.isfinite(g), g, 0).astype("f4"); high = np.where(land, top - g, 0).astype("f4")
    z = blur(g, .4); ex = cv2.Sobel(z, cv2.CV_32F, 1, 0, ksize=3) / 4; no = -cv2.Sobel(z, cv2.CV_32F, 0, 1, ksize=3) / 4; steep = np.hypot(ex, no)      # half-metre pixels: sobel / 8 / .5
    bush = ((high > .3) & (high < 2.5) & land).astype("f4"); lone = blur(bush, 1.2); grown = blur((high > .35).astype("f4"), .8)
    fine = g - blur(g, 1.5); bumps = np.sqrt(np.maximum(blur(fine * fine, 3), 0)); knoll = blur(g, .6) - blur(g, 7)
    rock = np.maximum(ramp(knoll, .45, 1.3), ramp(steep, .75, 1.25)) * ramp(bumps, .035, .08) * (1 - ramp(grown, .25, .7)) * land
    q = trim.unpack(OUT / "height.bin.gz")[0]; walls = np.unpackbits(q["solid"])[:3200 * 3200].reshape(3200, 3200).astype("f4"); yard = ramp(cv2.resize(cv2.GaussianBlur(walls, (0, 0), 9), (N, N), interpolation=cv2.INTER_LINEAR), .02, .12)      # lawns and yards around houses
    wild = np.maximum(ramp(bumps, .045, .14), ramp(blur(bush, 3), .1, .35)) * land * (1 - .6 * yard)
    enc = lambda s: 128 + 100 * np.sign(s) * np.sqrt(np.minimum(np.abs(s), 1.6)); keep = blur(land.astype("f4"), 1)
    r = np.dstack([half(blur(rock.astype("f4"), .5), 3200) * 255, half(enc(no * keep), 3200), half(enc(ex * keep), 3200)]); q = np.dstack([np.full((1600, 1600), 255, "f4"), half(lone, 1600) * 255, half(blur(wild.astype("f4"), 1.5), 1600) * 255])
    for a, n, k in ((r, "relief", 72), (q, "rough", 80)): f = OUT / f"{n}.webp"; cv2.imwrite(str(f), np.clip(a, 0, 255).astype("u1"), [cv2.IMWRITE_WEBP_QUALITY, k]); print(f.name, f.stat().st_size // 1000, "kB")
    print("of the land: wild %.2f, rock %.3f, undergrowth %.2f" % tuple(float(a[land].mean()) for a in (wild, rock, bush)))
if __name__ == "__main__": main()
